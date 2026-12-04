import assert from 'node:assert/strict'
import test from 'node:test'
import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {seal,unseal} from '../shared/seal.mjs'
import {encode64,premiumFeatures,signLicense,verifyLicense} from '../shared/license.mjs'
import {aiDefaults,providers,providerRequest,providerResult,validateAI} from '../extension/src/providers.ts'

const first='2026-12-04T10:00:00Z'
const now=Date.parse(first)
const base={version:1,id:crypto.randomUUID(),plan:'monthly',issuedAt:now,expiresAt:now+86_400_000,features:['notes']}
const keys=()=>crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
test('P-256 licenses verify offline, preserve feature subsets and expire on the boundary',async()=>{
  const pair=await keys(),key=await crypto.subtle.exportKey('jwk',pair.publicKey)
  const envelope=await signLicense(base,pair.privateKey)
  assert.deepEqual(await verifyLicense(envelope,key,{now}),{status:'active',license:base})
  assert.equal((await verifyLicense(envelope,key,{now:base.expiresAt})).status,'expired')
  assert.equal((await verifyLicense(envelope,key,{now:now-300_001})).status,'clock')
  assert.equal((await verifyLicense(envelope,null,{now})).status,'unconfigured')
})
test('tampered, wrong-key, unsigned and bound-to-other-device licenses are rejected',async()=>{
  const pair=await keys(),other=await keys()
  const key=await crypto.subtle.exportKey('jwk',pair.publicKey)
  const expanded={...base,device:crypto.randomUUID()}
  const correct=await signLicense(expanded,pair.privateKey)
  assert.equal((await verifyLicense(correct,key,{now,device:expanded.device})).status,'active')
  assert.equal((await verifyLicense(correct,key,{now,device:crypto.randomUUID()})).status,'device')
  const escalated={...correct,payload:encode64(new TextEncoder().encode(JSON.stringify({...expanded,features:[...premiumFeatures]})))}
  for(const license of [escalated,{premium:true},{...correct,signature:'A'.repeat(86)}]){
    assert.equal((await verifyLicense(license,key,{now})).status,'invalid')
  }
  assert.equal((await verifyLicense(correct,await crypto.subtle.exportKey('jwk',other.publicKey),{now})).status,'invalid')
  await assert.rejects(signLicense({...base,plan:'lifetime'},pair.privateKey),/malformed/)
})
test('encrypted fields use unique random salts, authenticated encryption and separate purposes',async()=>{
  const password='a test passphrase with adequate length'
  const data={notes:['Hello from the browser'],count:1}
  const encrypted=await seal(data,password,'user backup')
  const second=await seal(data,password,'user backup')
  assert.notEqual(encrypted.salt,second.salt)
  assert.notEqual(encrypted.iv,second.iv)
  assert(!JSON.stringify(encrypted).includes('Hello'))
  assert.deepEqual(await unseal(encrypted,password,'user backup'),data)
  await assert.rejects(unseal(encrypted,password+'!', 'user backup'),/decrypt/)
  await assert.rejects(unseal(encrypted,password,'AI credential'),/decrypt/)
  await assert.rejects(unseal({...encrypted,iv:'not-valid'},password,'user backup'),/Invalid encryption/)
})
test('all seven AI adapters produce bounded requests and parse provider usage',()=>{
  const expected={
    gemini:{key:'x-goog-api-key',part:':generateContent',answer:{candidates:[{content:{parts:[{text:'Hello'}]}}]}},
    openai:{key:'Authorization',part:'/chat/completions',answer:{choices:[{message:{content:'Hello'}}]}},
    groq:{key:'Authorization',part:'/chat/completions',answer:{choices:[{message:{content:'Hello'}}]}},
    openrouter:{key:'Authorization',part:'/chat/completions',answer:{choices:[{message:{content:'Hello'}}]}},
    custom:{key:'Authorization',part:'/chat/completions',answer:{choices:[{message:{content:'Hello'}}]}},
    anthropic:{key:'x-api-key',part:'/messages',answer:{content:[{type:'text',text:'Hello'}]}},
    ollama:{key:null,part:'/api/chat',answer:{message:{content:'Hello'},prompt_eval_count:10,eval_count:3}},
  }
  for(const [provider,contract] of Object.entries(expected)){
    const selected={...aiDefaults,provider,base:provider==='custom'?'https://example.invalid/v1':providers[provider].base,model:'model-test'}
    const request=providerRequest(selected,'fixture-key','translate','Study text','Hindi')
    assert.match(request.url,new RegExp(contract.part.replaceAll('/','\\/')+'$'))
    assert(!request.url.includes('fixture-key'))
    assert(JSON.stringify(request.body).includes('Study text'))
    assert(JSON.stringify(request.body).includes('Hindi'))
    if(contract.key)assert.match(request.headers[contract.key],/fixture-key/)
    else assert(!request.headers.Authorization)
    assert.equal(providerResult(provider,contract.answer,'Study text').text,'Hello')
  }
  assert.throws(()=>validateAI({...aiDefaults,provider:'custom',base:'http://example.invalid/v1'}),/HTTPS/)
  assert.throws(()=>validateAI({...aiDefaults,provider:'custom',base:'https://user:secret@example.invalid/v1'}),/HTTPS/)
  assert.throws(()=>validateAI({...aiDefaults,provider:'ollama',base:'http://192.0.2.10:11434'}),/loopback/)
  assert.throws(()=>providerResult('openai',{},'a'),/no readable text/)
})
test('offline admin issues, renews, records refunds and restores an encrypted ledger',async()=>{
  const root=await mkdtemp('/tmp/webfreedom-admin-test-')
  const cli=(directory,...args)=>execFileSync(process.execPath,['offline-admin/license-admin.mjs',...args],{encoding:'utf8',
    env:{...process.env,WF_ADMIN_DIR:directory,WF_ADMIN_PASSPHRASE:'long fixture passphrase only for tests'},
  })
  try{
    const directory=join(root,'issuer')
    const configPath=join(root,'publisher.json')
    const firstPath=join(root,'first.json')
    cli(directory,'init')
    cli(directory,'price','--plan','monthly','--amount','12900','--checkout','https://buy.stripe.com/test_checkout')
    cli(directory,'publish-config','--out',configPath)
    const config=JSON.parse(await readFile(configPath,'utf8'))
    assert.equal(config.pricing.monthly.amount,12900)
    assert(!Object.hasOwn(config.publicKey,'d'))
    cli(directory,'issue','--plan','monthly','--amount','12900','--reference','test-order-1','--out',firstPath)
    const signed=JSON.parse(await readFile(firstPath,'utf8'))
    const first=await verifyLicense(signed,config.publicKey)
    assert.equal(first.status,'active')
    cli(directory,'renew','--id',first.license.id,'--amount','12900','--reference','test-order-2')
    assert.throws(()=>cli(directory,'issue','--plan','yearly','--amount','100','--reference','test-order-2'),/already recorded/)
    cli(directory,'refund','--id',first.license.id,'--amount','5000','--reference','test-refund')
    cli(directory,'cancel','--id',first.license.id,'--reference','test-cancel')
    const lifetimePath=join(root,'lifetime.json')
    cli(directory,'issue','--plan','lifetime','--amount','149900','--reference','test-lifetime','--out',lifetimePath)
    const lifetime=await verifyLicense(JSON.parse(await readFile(lifetimePath,'utf8')),config.publicKey)
    assert.equal(lifetime.license.expiresAt,null)
    assert.equal((await verifyLicense(signed,config.publicKey)).status,'active')
    const csv=join(root,'transactions.csv')
    cli(directory,'csv','--out',csv)
    assert.match(await readFile(csv,'utf8'),/refund.*5000/)
    const records=join(root,'records.json')
    cli(directory,'export-records','--out',records)
    cli(directory,'import-records','--file',records)
    const backup=join(root,'backup.json')
    cli(directory,'backup','--out',backup)
    assert(!(await readFile(backup,'utf8')).includes('test-order-1'))
    const target=join(root,'restored')
    cli(target,'restore','--file',backup)
    const restored=JSON.parse(cli(target,'list'))
    assert.equal(restored.issued,3)
    assert.equal(restored.refundedPaise,5000)
    assert.equal(restored.licenses.find(row=>row.id===first.license.id).cancelled,true)
  }finally{await rm(root,{recursive:true,force:true})}
})

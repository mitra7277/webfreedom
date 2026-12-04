import assert from 'node:assert/strict'
import {once} from 'node:events'
import test from 'node:test'
import Stripe from 'stripe'
import {makeApp} from '../server/app.mjs'
import {DAY,entitlement,fullConfig,identityHash,studentEligible,stripeSubscription} from '../server/domain.mjs'
import {generate} from '../server/providers.mjs'
import {memoryFirestore} from './memory.mjs'

const env={IDENTITY_HASH_KEY:'a deliberately test-only fixed salt of 40 characters',STRIPE_WEBHOOK_SECRET:'whsec_test_fixture'}
const verified={uid:'demo-user',email:'student@college.example',email_verified:true,auth_time:Math.floor(Date.now()/1000)}
const sponsor={...verified,uid:'sponsor',email:'other@college.example'}
const headers=identity=>({Authorization:'Bearer '+identity.uid.padEnd(24,'_')})
async function setup(t,{generateText,seed={},stripe:stripeOverride}={}){
  const identities=[verified,sponsor,{...verified,uid:'new-user',email_verified:false},{...verified,uid:'admin-user',email:'admin@example.com',role:'admin'}]
  const auth={verifyIdToken:async access=>{
    const user=identities.find(value=>access===value.uid.padEnd(24,'_'))
    if(!user) throw new Error('bad token')
    return user
  }}
  const db=memoryFirestore(seed)
  const client=new Stripe('sk_test_123_fixture')
  const stripe=stripeOverride??client
  const server=makeApp({db,auth,stripe,env,generateText}).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const request=(route,{method='GET',body,identity=verified,more={}}={})=>fetch('http://127.0.0.1:'+server.address().port+'/api'+route,{
    method,headers:{...(identity?headers(identity):{}),...(body?{'Content-Type':'application/json'}:{}),...more},body:body?JSON.stringify(body):undefined,
  })
  return {db,request,client}
}

test('expiry, suspension, lifetime and team licenses are evaluated server-side',()=>{
  const now=1000
  assert.equal(entitlement({subscription:{status:'active',plan:'yearly',until:now+1}},null,now).premium,true)
  assert.equal(entitlement({subscription:{status:'active',plan:'yearly',until:now}},null,now).premium,false)
  assert.equal(entitlement({lifetime:true},null,now).cloud,false)
  assert.equal(entitlement({lifetime:true,suspended:true},null,now).premium,false)
  const team={subscription:{plan:'team',status:'active',until:now+1},teamMembers:['x@y.com']}
  assert.equal(entitlement({email:'x@y.com'},team,now).plan,'team')
  assert.equal(entitlement({email:'z@y.com'},team,now).plan,'free')
  assert.equal(stripeSubscription({id:'sub',status:'active',metadata:{plan:'yearly'},items:{data:[{current_period_end:60,price:{metadata:{wf_plan:'monthly'}}}]}}).until,60_000)
})
test('student domains are exact and email verification is required',()=>{
  const config=fullConfig({studentDomains:['college.example']})
  assert.equal(studentEligible(verified,config),true)
  assert.equal(studentEligible({...verified,email_verified:false},config),false)
  assert.equal(studentEligible({...verified,email:'x@college.example.bad.test'},config),false)
  assert.equal(identityHash('S.tudent+test@googlemail.com',env.IDENTITY_HASH_KEY),identityHash('student@gmail.com',env.IDENTITY_HASH_KEY))
})
test('verified Firebase tokens, once-per-identity trial, admin role enforcement',async t=>{
  const {request}=await setup(t)
  assert.equal((await request('/me',{identity:null})).status,401)
  assert.equal((await request('/me',{identity:{uid:'new-user'}})).status,403)
  assert.equal((await request('/admin/config')).status,403)
  assert.equal((await request('/admin/config',{identity:{uid:'admin-user'}})).status,200)
  const results=await Promise.all([request('/trial',{method:'POST',body:{}}),request('/trial',{method:'POST',body:{}})])
  assert.deepEqual(results.map(response=>response.status).sort(),[200,409])
  const data=await (await request('/me')).json()
  assert.equal(data.plan,'trial')
  assert.equal(data.trialUsed,true)
  assert(data.until>Date.now()+6*DAY)
})
test('AI uses verified quotas, Pro checks and provider-failure recovery',async t=>{
  let calls=0
  const {request}=await setup(t,{generateText:async()=>{
    calls++
    if(calls===1)throw new Error('fixture timeout')
    return 'Provider response'
  }})
  const ai=task=>request('/ai',{method:'POST',body:{task,text:'Read this text.'}})
  assert.equal((await ai('study')).status,403)
  assert.equal((await ai('summarize')).status,502)
  assert.equal((await (await request('/me')).json()).remaining,3)
  for(let i=0;i<3;i++)assert.deepEqual(await (await ai('summarize')).json(),{text:'Provider response'})
  assert.equal((await ai('summarize')).status,429)
})
test('Gemini and OpenAI-compatible adapters make authenticated requests and parse responses',async()=>{
  const input={task:'summarize',text:'A paper about tea.'}
  const gemini=await generate(input,{GEMINI_API_KEY:'fixture'},async(url,init)=>{
    assert.match(url,/generativelanguage.googleapis.com/)
    assert.equal(init.headers['x-goog-api-key'],'fixture')
    assert.equal(JSON.parse(init.body).contents[0].parts[0].text,input.text)
    return Response.json({candidates:[{content:{parts:[{text:'Gemini response'}]}}]})
  })
  assert.equal(gemini,'Gemini response')
  const openai=await generate(input,{AI_PROVIDER:'openai',OPENAI_API_KEY:'fixture'},async(url,init)=>{
    assert.equal(url,'https://api.openai.com/v1/chat/completions')
    assert.equal(init.headers.Authorization,'Bearer fixture')
    return Response.json({choices:[{message:{content:'OpenAI response'}}]})
  })
  assert.equal(openai,'OpenAI response')
})
test('Stripe signature, idempotent entitlement, and qualified referral reward',async t=>{
  const {db,request,client}=await setup(t)
  const sponsorData=await (await request('/me',{identity:sponsor})).json()
  assert.equal((await request('/referral',{method:'POST',body:{code:sponsorData.referralCode}})).status,200)
  assert.equal((await request('/referral',{method:'POST',body:{code:sponsorData.referralCode}})).status,409)
  const event={id:'evt_mock_123',created:Math.floor(Date.now()/1000),type:'checkout.session.completed',data:{object:{
    id:'cs_mock_123',mode:'payment',payment_status:'paid',amount_total:149900,metadata:{uid:verified.uid,plan:'lifetime'},
  }}}
  const signature=client.webhooks.generateTestHeaderString({payload:JSON.stringify(event),secret:env.STRIPE_WEBHOOK_SECRET})
  const send=value=>request('/webhooks/stripe',{method:'POST',body:event,more:{'Stripe-Signature':value},identity:null})
  assert.equal((await send('bad')).status,400)
  assert.equal((await send(signature)).status,200)
  assert.equal((await send(signature)).status,200)
  assert.equal(db.values.get('users/'+verified.uid).lifetime,true)
  assert.equal(db.values.get('users/'+verified.uid).referredReward,true)
  assert.equal(db.values.get('payments/cs_mock_123').amount,149900)
  assert.equal((await (await request('/me',{identity:sponsor})).json()).plan,'trial')
  assert.equal([...db.values.keys()].filter(key=>key.startsWith('payments/')).length,1)
})
test('cloud sync rejects clipboard entries and merges newer records with tombstones',async t=>{
  const {request}=await setup(t)
  const items=[{id:'id1',title:'note',text:'persistent',kind:'note',created:1,updated:2}]
  const sync=items=>request('/sync',{method:'POST',body:{items}})
  assert.equal((await sync(items)).status,403)
  await request('/trial',{method:'POST',body:{}})
  assert.equal((await sync([{...items[0],kind:'clipboard'}])).status,400)
  assert.deepEqual((await(await sync(items)).json()).items,items)
  await sync([{...items[0],deleted:true,updated:4,text:''}])
  assert.equal((await(await sync(items)).json()).items[0].deleted,true)
})

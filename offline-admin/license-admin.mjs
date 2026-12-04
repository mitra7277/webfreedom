import {createPrivateKey,createPublicKey,generateKeyPairSync} from 'node:crypto'
import {constants} from 'node:fs'
import {mkdir,open,readFile,realpath,rename,rm,stat,writeFile} from 'node:fs/promises'
import {dirname,join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {parsePayload,planIds,premiumFeatures,signLicense,validPublicKey,verifyLicense} from '../shared/license.mjs'
import {seal,unseal} from '../shared/seal.mjs'

const help=`
WebFreedom Pro · Offline license administration
Set WF_ADMIN_DIR to an operator-only directory outside your source checkout.
Use WF_ADMIN_PASSPHRASE for the encrypted private key and encrypted backups.

init                            Generate signing keys and an empty ledger
publish-config --out FILE       Export public key, prices and checkout links
price --plan PLAN --amount N [--checkout HTTPS_URL]
issue --plan PLAN --reference REFERENCE --amount N [--days N] [--device UUID] [--features LIST] [--out FILE]
renew --id UUID --reference REFERENCE --amount N [--days N] [--out FILE]
list                            List locally recorded orders and revenue
refund --id UUID --amount N --reference REFERENCE
cancel --id UUID --reference REFERENCE
export-license --id UUID --out FILE
csv --out FILE                  Export transaction history in paise
export-records --out FILE       Export ledger without the signing key
import-records --file FILE      Verify and merge exported records
backup --out FILE               Encrypt ledger and keys to an administrative backup
restore --file FILE             Restore into an empty operator directory

Plans: monthly, yearly, lifetime. Amounts are integer INR paise.
Record purchases and refunds only after verifying them in your merchant dashboard.
`
const [command,...args]=process.argv.slice(2)
const defaults={monthly:{amount:9900},yearly:{amount:79900},lifetime:{amount:149900}}
const DAY=86_400_000
const MAX_ADMIN=16_000_000
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i

function required(value,label){if(!value)throw new Error(label+' is required.');return value}
function passphrase(){
  const value=process.env.WF_ADMIN_PASSPHRASE
  if(!value||value.length<12||value.length>1024)throw new Error('Set WF_ADMIN_PASSPHRASE to a passphrase of 12–1024 characters.')
  return value
}
function amount(value,allowZero=true){
  if(!/^\d{1,9}$/.test(String(value??''))||(!allowZero&&Number(value)===0))throw new Error('Enter an integer amount in paise.')
  return Number(value)
}
function plan(value){if(!planIds.includes(value))throw new Error('Choose monthly, yearly or lifetime.');return value}
function reference(value){
  if(typeof value!=='string'||!value.trim()||value.length>180||/[\r\n]/.test(value))throw new Error('Enter a payment reference of 1–180 characters.')
  return value.trim()
}
function checkout(value){
  if(value===undefined||value==='')return undefined
  const url=new URL(value)
  if(url.protocol!=='https:'||url.username||url.password||url.href.length>500)throw new Error('Checkout must be an HTTPS URL with no embedded credentials.')
  return url.href
}
async function json(file,max=MAX_ADMIN){
  if((await stat(file)).size>max)throw new Error('The selected file is too large.')
  return JSON.parse(await readFile(file,'utf8'))
}
async function exclusiveFile(file,data){await writeFile(resolve(file),data,{mode:0o600,flag:'wx'})}
async function atomic(file,value){
  const tmp=file+'.'+crypto.randomUUID()+'.tmp'
  try{await writeFile(tmp,JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'});await rename(tmp,file)}
  finally{await rm(tmp,{force:true})}
}
function csvCell(value){
  const text=String(value??'')
  return '"'+(/^[=+\-@\t\r]/.test(text)?"'":'')+text.replaceAll('"','""')+'"'
}
function validatePricing(pricing){
  if(!pricing||typeof pricing!=='object')throw new Error('Invalid pricing.')
  return Object.fromEntries(planIds.map(id=>{
    const row=pricing[id]
    if(!row||!Number.isSafeInteger(row.amount))throw new Error('Invalid plan amount.')
    const url=checkout(row.checkout)
    return [id,{amount:amount(row.amount),...(url?{checkout:url}:{})}]
  }))
}
async function validateRecords(data,publicKey){
  if(!data||data.version!==1||!Array.isArray(data.orders)||data.orders.length>20_000)throw new Error('Invalid transaction file.')
  const orders=[]
  const seen=new Set()
  const used=new Set()
  for(const row of data.orders){
    const payload=parsePayload(row?.payload)
    const atIssue=await verifyLicense(row.envelope,publicKey,{device:payload.device,now:payload.issuedAt})
    if(atIssue.status!=='active'||JSON.stringify(atIssue.license)!==JSON.stringify(payload)||seen.has(payload.id))throw new Error('An imported license is invalid or duplicated.')
    const paid=record(row.paid)
    if(paid.amount<0||used.has(paid.reference))throw new Error('An imported payment reference is duplicated.')
    used.add(paid.reference);seen.add(payload.id)
    if(!Array.isArray(row.refunds)||row.refunds.length>100||typeof row.cancelled!=='boolean')throw new Error('Invalid refund or cancellation data.')
    const refunds=row.refunds.map(entry=>{
      const item=record(entry)
      if(!item.amount||used.has(item.reference))throw new Error('An imported refund is invalid or duplicated.')
      used.add(item.reference);return item
    })
    if(refunds.reduce((sum,item)=>sum+item.amount,0)>paid.amount)throw new Error('Refunds exceed the recorded payment.')
    const cancelledAt=row.cancelled?record(row.cancelledAt):undefined
    if(cancelledAt&&cancelledAt.amount!==0)throw new Error('Invalid cancellation record.')
    orders.push({payload,envelope:row.envelope,paid,refunds,cancelled:row.cancelled,cancelledAt})
  }
  return {version:1,pricing:validatePricing(data.pricing),orders}
}
function record(value){
  if(!value||!Number.isSafeInteger(value.when)||value.when<0||!Number.isSafeInteger(value.amount))throw new Error('Invalid payment record.')
  return {when:value.when,reference:reference(value.reference),amount:amount(value.amount)}
}
const jsonText=value=>JSON.stringify(value,null,2)+'\n'
async function run(){
  if(!command||command==='help'||command==='--help'){console.log(help);return}
  const fields=['plan','amount','checkout','reference','days','device','features','out','id','file']
  const {values}=parseArgs({args,options:Object.fromEntries(fields.map(field=>[field,{type:'string'}])),strict:true})
  const dir=resolve(required(process.env.WF_ADMIN_DIR,'WF_ADMIN_DIR'))
  await mkdir(dir,{recursive:true,mode:0o700})
  const actual=await realpath(dir)
  for(let at=actual;;at=dirname(at)){
    const tracked=await stat(join(at,'.git')).catch(()=>null)
    const checkedOut=tracked?.isFile()||!!(tracked?.isDirectory()&&await stat(join(at,'.git','HEAD')).catch(()=>null))
    if(checkedOut)throw new Error('Use an administrative directory outside Git checkouts.')
    if(at===dirname(at))break
  }
  const paths={private:join(actual,'signing-private.pem'),public:join(actual,'verification-public.json'),ledger:join(actual,'ledger.json')}
  const lock=join(actual,'.working')
  const file=await open(lock,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY,0o600).catch(()=>{throw new Error('Administration is busy. Clear a stale .working file only after checking for other running sessions.')})
  const empty=async()=>!(await Promise.all(Object.values(paths).map(path=>stat(path).catch(()=>null)))).some(Boolean)
  const authenticate=(pem,key)=>{
    const privateKey=createPrivateKey({key:pem,passphrase:passphrase()})
    const derived=createPublicKey(privateKey).export({format:'jwk'})
    if(!validPublicKey(key)||derived.x!==key.x||derived.y!==key.y)throw new Error('Private and public keys do not match.')
    return privateKey
  }
  try{
    if(command==='init'){
      if(!await empty())throw new Error('Keys or records already exist in this directory.')
      const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
      const publicKey=pair.publicKey.export({format:'jwk'})
      const pem=pair.privateKey.export({type:'pkcs8',format:'pem',cipher:'aes-256-cbc',passphrase:passphrase()})
      await exclusiveFile(paths.private,pem)
      await exclusiveFile(paths.public,jsonText(publicKey))
      await exclusiveFile(paths.ledger,jsonText({version:1,pricing:defaults,orders:[]}))
      console.log('Created encrypted signing key, verification key and empty ledger in '+actual)
      return
    }
    if(command==='restore'){
      if(!await empty())throw new Error('Restore only into an empty administrative directory.')
      const sealed=await json(required(values.file,'--file'),32_000_000)
      const data=await unseal(sealed,passphrase(),'operator backup',MAX_ADMIN)
      if(!data||typeof data.pem!=='string'||data.pem.length>4000)throw new Error('Invalid operator backup.')
      authenticate(data.pem,data.publicKey)
      const ledger=await validateRecords(data.ledger,data.publicKey)
      await exclusiveFile(paths.private,data.pem)
      await exclusiveFile(paths.public,jsonText(data.publicKey))
      await exclusiveFile(paths.ledger,jsonText(ledger))
      console.log('Restored '+ledger.orders.length+' verified license record(s).')
      return
    }
    const [publicKey,ledger]=await Promise.all([json(paths.public,1024),json(paths.ledger)])
    if(!validPublicKey(publicKey))throw new Error('Invalid publisher verification key.')
    const out=async value=>exclusiveFile(required(values.out,'--out'),typeof value==='string'?value:jsonText(value))
    const save=async()=>atomic(paths.ledger,ledger)
    const order=()=>required(ledger.orders.find(row=>row.payload.id===values.id),'Existing --id')
    const freshReference=value=>{
      const id=reference(value)
      if(ledger.orders.some(row=>row.paid.reference===id||row.refunds.some(refund=>refund.reference===id)))throw new Error('This payment reference is already recorded.')
      return id
    }
    if(command==='publish-config'){await out({publicKey,pricing:validatePricing(ledger.pricing)});return}
    if(command==='list'){
      const paid=ledger.orders.reduce((sum,row)=>sum+row.paid.amount,0)
      const refunds=ledger.orders.reduce((sum,row)=>sum+row.refunds.reduce((total,item)=>total+item.amount,0),0)
      console.log(jsonText({issued:ledger.orders.length,grossPaise:paid,refundedPaise:refunds,netPaise:paid-refunds,
        licenses:ledger.orders.map(({payload,paid,cancelled})=>({...payload,reference:paid.reference,cancelled}))}))
      return
    }
    if(command==='export-records'){await out(ledger);return}
    if(command==='export-license'){await out(order().envelope);return}
    if(command==='csv'){
      const rows=ledger.orders.flatMap(row=>[
        [row.payload.id,row.payload.plan,'payment',row.paid.amount,row.paid.reference,row.paid.when],
        ...row.refunds.map(entry=>[row.payload.id,row.payload.plan,'refund',entry.amount,entry.reference,entry.when]),
        ...(row.cancelledAt?[[row.payload.id,row.payload.plan,'cancellation',0,row.cancelledAt.reference,row.cancelledAt.when]]:[]),
      ])
      await out([['license_id','plan','type','amount_inr_paise','reference','date_utc'],...rows.map(row=>[...row.slice(0,5),new Date(row[5]).toISOString()])].map(row=>row.map(csvCell).join(',')).join('\n')+'\n')
      return
    }
    if(command==='backup'){
      const pem=await readFile(paths.private,'utf8')
      authenticate(pem,publicKey)
      await out(await seal({pem,publicKey,ledger},passphrase(),'operator backup'))
      return
    }
    if(command==='import-records'){
      const incoming=await validateRecords(await json(required(values.file,'--file')),publicKey)
      const orders=new Map((await validateRecords(ledger,publicKey)).orders.map(row=>[row.payload.id,row]))
      for(const row of incoming.orders){
        const existing=orders.get(row.payload.id)
        if(existing&&JSON.stringify(existing)!==JSON.stringify(row))throw new Error('Conflicting administrative record: '+row.payload.id)
        orders.set(row.payload.id,row)
      }
      ledger.orders=(await validateRecords({...ledger,orders:[...orders.values()]},publicKey)).orders
      await save()
      return
    }
    if(command==='price'){
      const id=plan(values.plan),url=checkout(values.checkout===undefined?ledger.pricing[id].checkout:values.checkout)
      ledger.pricing[id]={amount:amount(values.amount),...(url?{checkout:url}:{})}
      await save()
      return
    }
    if(command==='refund'||command==='cancel'){
      const row=order()
      const now=Date.now()
      if(command==='refund'){
        const value=amount(values.amount,false)
        if(row.refunds.reduce((sum,entry)=>sum+entry.amount,0)+value>row.paid.amount)throw new Error('Refund exceeds recorded balance.')
        row.refunds.push({amount:value,reference:freshReference(values.reference),when:now})
      }else{
        if(row.cancelled)throw new Error('This license was already marked cancelled.')
        row.cancelled=true;row.cancelledAt={amount:0,reference:reference(values.reference),when:now}
      }
      await save();console.log('Recorded locally. Issued licenses remain valid offline until expiry.');return
    }
    if(command==='issue'||command==='renew'){
      const previous=command==='renew'?order():null
      if(previous?.cancelled||previous?.payload.plan==='lifetime')throw new Error('This license is cancelled or lifetime.')
      const id=plan(previous?.payload.plan??values.plan)
      const days=Number(values.days??(id==='yearly'?365:30))
      if(!Number.isInteger(days)||days<1||days>3650)throw new Error('Choose 1–3650 days.')
      const paid={amount:amount(values.amount),reference:freshReference(values.reference),when:Date.now()}
      const device=values.device??previous?.payload.device
      if(device&&!uuid.test(device))throw new Error('Enter the installation code shown in License Management.')
      const requested=values.features?.split(',').map(value=>value.trim()).filter(Boolean)
      const features=requested??previous?.payload.features??[...premiumFeatures]
      const payload=parsePayload({version:1,id:crypto.randomUUID(),plan:id,issuedAt:paid.when,expiresAt:id==='lifetime'?null:Math.max(paid.when,previous?.payload.expiresAt??0)+days*DAY,features,...(device?{device}:{})})
      const pem=await readFile(paths.private,'utf8')
      const key=authenticate(pem,publicKey)
      const browserKey=await crypto.subtle.importKey('pkcs8',key.export({type:'pkcs8',format:'der'}),{name:'ECDSA',namedCurve:'P-256'},false,['sign'])
      const envelope=await signLicense(payload,browserKey)
      ledger.orders.push({payload,envelope,paid,refunds:[],cancelled:false})
      await save()
      console.log('Issued license '+payload.id)
      if(values.out)await out(envelope)
      return
    }
    throw new Error('Unknown command. Run with help.')
  } finally{await file.close();await rm(lock,{force:true})}
}
await run().catch(error=>{console.error(error.message);process.exitCode=1})

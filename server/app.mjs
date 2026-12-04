import express from 'express'
import helmet from 'helmet'
import {resolve} from 'node:path'
import {z} from 'zod'
import {aiInput,configSchema,DAY,defaultConfig,entitlement,fullConfig,identityHash,itemSchema,planCatalog,referralCode,studentEligible} from './domain.mjs'
import {generate} from './providers.mjs'
import {paymentEvent} from './payments.mjs'

class HttpError extends Error {
  constructor(status,message) {super(message);this.status=status}
}
function requireValue(value,status,message) {if(!value) throw new HttpError(status,message)}
const parse = (schema,value) => {
  const result=schema.safeParse(value)
  if(!result.success) throw new HttpError(400,result.error.issues[0]?.message||'Invalid input.')
  return result.data
}
const emailSchema=z.email().max(254).transform(value=>value.toLowerCase())
const uidSchema=z.string().regex(/^[\w-]{1,128}$/)
const MAX_SYNC_BYTES=750_000

export function makeApp({db,auth,stripe,env=process.env,generateText=generate}={}) {
  const app=express()
  app.disable('x-powered-by')
  if(env.TRUST_PROXY) app.set('trust proxy',Number(env.TRUST_PROXY))
  const firebaseConfig={apiKey:env.VITE_FIREBASE_API_KEY,authDomain:env.VITE_FIREBASE_AUTH_DOMAIN,projectId:env.VITE_FIREBASE_PROJECT_ID,appId:env.VITE_FIREBASE_APP_ID}
  const extensionOrigins=new Set((env.EXTENSION_ORIGINS || '').split(',').map(x=>x.trim()).filter(Boolean))
  app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'},contentSecurityPolicy:{directives:{
    defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'"],fontSrc:["'self'"],imgSrc:["'self'","data:"],
    connectSrc:["'self'",'https://identitytoolkit.googleapis.com','https://securetoken.googleapis.com','https://www.googleapis.com'],
    frameSrc:["'none'"],upgradeInsecureRequests:null,
  }}}))
  app.use('/api',(req,res,next)=>{
    res.set('Cache-Control','no-store')
    const origin=req.get('Origin')
    res.vary('Origin')
    if(origin && extensionOrigins.has(origin)) {
      res.set('Access-Control-Allow-Origin',origin)
      res.set('Access-Control-Allow-Headers','Authorization, Content-Type')
      res.set('Access-Control-Allow-Methods','GET, POST, PATCH, DELETE, OPTIONS')
    }
    if(req.method==='OPTIONS') return res.sendStatus(204)
    next()
  })
  const authReady=()=>requireValue(db&&auth&&env.IDENTITY_HASH_KEY?.length>=32,503,'Account services are being configured.')
  const getConfig=async()=>fullConfig(db ? (await db.collection('settings').doc('public').get()).data() : defaultConfig)
  let configCache
  let cacheExpiry=0
  async function config() {
    if(!configCache || Date.now()>cacheExpiry) {configCache=await getConfig();cacheExpiry=Date.now()+15_000}
    return configCache
  }
  const userRef=uid=>db.collection('users').doc(uid)
  async function token(req) {
    authReady()
    const bearer=req.get('Authorization')?.match(/^Bearer (.{16,8192})$/)?.[1]
    requireValue(bearer,401,'Sign in to continue.')
    let identity
    try {identity=await auth.verifyIdToken(bearer,true)} catch {throw new HttpError(401,'The account session expired or was revoked.')}
    requireValue(identity.email_verified && identity.email,403,'Verify your email to continue.')
    return identity
  }
  async function profile(identity) {
    const ref=userRef(identity.uid)
    let snapshot=await ref.get()
    if(!snapshot.exists) {
      const referrerCode=referralCode(identity.uid)
      await db.runTransaction(async tx=>{
        const current=await tx.get(ref)
        if(current.exists)return
        tx.create(ref,{email:identity.email.toLowerCase(),identity:identityHash(identity.email,env.IDENTITY_HASH_KEY),created:Date.now(),
          referralCode:referrerCode,credits:0,lastActive:Date.now(),suspended:false})
        tx.create(db.collection('referralCodes').doc(referrerCode),{uid:identity.uid})
      })
      snapshot=await ref.get()
    }
    const data=snapshot.data()
    requireValue(!data?.suspended&&!data?.deleted,403,'This account is suspended or deleted.')
    if(Date.now()-(data.lastActive??0)>DAY) await ref.update({lastActive:Date.now()})
    return data
  }
  const guarded=handler=>async(req,res)=>{
    const identity=await token(req)
    const data=await profile(identity)
    return handler(req,res,identity,data)
  }
  async function ownerOf(data) {return data.teamOwner ? (await userRef(data.teamOwner).get()).data() : undefined}
  const licensed=async data=>entitlement(data,await ownerOf(data))
  const admin=(roles,handler)=>async(req,res)=>{
    const identity=await token(req)
    const role=identity.admin===true?'admin':identity.role
    requireValue(role==='admin'||roles.includes(role),403,'Administrator permission is required.')
    return handler(req,res,identity,role)
  }
  async function audit(identity,action,target='') {
    await db.collection('audit').add({actor:identity.uid,action,target,when:Date.now()})
  }
  const counters=new Map()
  function rate(key,max,windowMs) {
    const now=Date.now()
    if(counters.size>=10_000) for(const [id,record] of counters) if(record.until<now) counters.delete(id)
    if(counters.size>=20_000 && !counters.has(key)) throw new HttpError(429,'The service is busy. Try again shortly.')
    const record=counters.get(key)??{count:0,until:0}
    if(now>record.until){record.count=0;record.until=now+windowMs}
    record.count++
    counters.set(key,record)
    requireValue(record.count<=max,429,'Too many requests. Try again shortly.')
  }
  app.get('/health',(_req,res)=>res.json({ok:true,accountConfigured:!!(db&&auth&&env.IDENTITY_HASH_KEY?.length>=32),billingConfigured:!!stripe}))
  app.post('/api/webhooks/stripe',express.raw({type:'application/json',limit:'512kb'}),async(req,res)=>{
    requireValue(stripe&&db&&env.STRIPE_WEBHOOK_SECRET,503,'Billing is unavailable.')
    let event
    try {event=stripe.webhooks.constructEvent(req.body,req.get('Stripe-Signature'),env.STRIPE_WEBHOOK_SECRET)}
    catch {throw new HttpError(400,'Invalid webhook signature.')}
    await paymentEvent(event,{stripe,db,config:await config()})
    res.json({ok:true})
  })
  app.use('/api',express.json({limit:'850kb'}))
  app.get('/api/config',async(req,res)=>{
    rate('config:'+req.ip,100,60_000)
    const data=await config()
    res.json({plans:planCatalog(data),features:data.features,blocklist:data.blocklist,announcement:data.announcement,
      changelog:data.changelog,studentPercent:data.studentPercent,referralDays:data.referralDays})
  })
  app.get('/api/admin/firebase',(_req,res)=>res.json(firebaseConfig))
  app.get('/api/me',guarded(async(_req,res,identity,data)=>{
    const grant=await licensed(data)
    const day=new Date().toISOString().slice(0,10)
    const [usage,billing,settings]=await Promise.all([
      db.collection('usage').doc(identity.uid+'_'+day).get(),
      db.collection('payments').where('uid','==',identity.uid).orderBy('when','desc').limit(25).get(),config(),
    ])
    res.json({...grant,remaining:Math.max(0,grant.allowance-(usage.data()?.requests??0)),trialUsed:!!data.trialUsed,
      referralCode:data.referralCode,student:studentEligible(identity,settings),credits:data.credits??0,
      team:grant.plan==='team'&&data.subscription?.plan==='team'?{owner:identity.uid,seats:4,members:data.teamMembers??[]}:undefined,
      billing:billing.docs.map(doc=>({id:doc.id,type:doc.data().plan+(doc.data().refunded?' (refunded)':''),amount:doc.data().amount,when:doc.data().when}))})
  }))
  app.post('/api/trial',guarded(async(_req,res,identity,data)=>{
    const settings=await config()
    requireValue(settings.features.trials,403,'Trials are currently paused.')
    const hash=identityHash(identity.email,env.IDENTITY_HASH_KEY)
    const guard=db.collection('trialClaims').doc(hash)
    const user=userRef(identity.uid)
    await db.runTransaction(async tx=>{
      const [claim,current]=await Promise.all([tx.get(guard),tx.get(user)])
      requireValue(!claim.exists&&!current.data().trialUsed&&!data.suspended,409,'This account has already used its trial.')
      tx.create(guard,{created:Date.now()})
      tx.update(user,{trialUsed:true,trialUntil:Date.now()+settings.trialDays*DAY})
    })
    res.json({ok:true})
  }))
  app.post('/api/referral',guarded(async(req,res,identity,data)=>{
    const settings=await config()
    requireValue(settings.features.referrals,403,'Referrals are currently paused.')
    const {code}=parse(z.object({code:z.string().regex(/^[a-f\d]{16}$/i).toLowerCase()}),req.body)
    const sponsorCode=(await db.collection('referralCodes').doc(code).get()).data()
    requireValue(sponsorCode&&sponsorCode.uid!==identity.uid,400,'Use a valid code from another account.')
    const claim=db.collection('referralClaims').doc(data.identity)
    const user=userRef(identity.uid)
    await db.runTransaction(async tx=>{
      const [sponsor,current,prior]=await Promise.all([tx.get(userRef(sponsorCode.uid)),tx.get(user),tx.get(claim)])
      const a=sponsor.data(), b=current.data()
      requireValue(a&&!a.suspended&&!a.deleted&&a.identity!==b.identity&&a.referrer!==identity.uid,400,'This referral is unavailable.')
      requireValue(!prior.exists&&!b.referrer&&!b.customerId&&Date.now()-b.created<30*DAY,409,'Referral codes are available to new accounts before checkout.')
      tx.create(claim,{created:Date.now()})
      tx.update(user,{referrer:sponsorCode.uid})
    })
    res.json({ok:true})
  }))
  app.post('/api/ai',guarded(async(req,res,identity,data)=>{
    const input=parse(aiInput,req.body)
    const settings=await config()
    requireValue(settings.features.ai,403,'AI requests are currently paused.')
    const user=userRef(identity.uid)
    const day=new Date().toISOString().slice(0,10)
    const usage=db.collection('usage').doc(identity.uid+'_'+day)
    const minute=Math.floor(Date.now()/60000)
    const entry=await db.runTransaction(async tx=>{
      const current=(await tx.get(user)).data()
      const team=current.teamOwner ? (await tx.get(userRef(current.teamOwner))).data() : null
      const grant=entitlement(current,team)
      requireValue(!current.suspended&&!current.deleted,403,'This account is suspended or deleted.')
      requireValue(grant.premium||!['compare','study','code','translate','cards','tags'].includes(input.task),403,'This AI tool requires Pro.')
      const log=(await tx.get(usage)).data()??{}
      const inMinute=log.minute===minute?(log.inMinute??0):0
      requireValue(inMinute<6,429,'Too many AI requests this minute.')
      const used=log.requests??0
      const credit=used>=grant.allowance
      requireValue(!credit||(current.credits??0)>0,429,'Your daily AI allowance is used up.')
      if(credit) tx.update(user,{credits:current.credits-1})
      tx.set(usage,{day,uid:identity.uid,minute,inMinute:inMinute+1,requests:used+1,creditRequests:(log.creditRequests??0)+(credit?1:0),updated:Date.now()})
      return {credit}
    })
    try {res.json({text:await generateText(input,env)})}
    catch(error) {
      await db.runTransaction(async tx=>{
        const [current,log]=await Promise.all([tx.get(user),tx.get(usage)])
        if(!current.exists || !log.exists)return
        tx.update(usage,{requests:Math.max(0,log.data().requests-1),creditRequests:Math.max(0,(log.data().creditRequests??0)-(entry.credit?1:0))})
        if(entry.credit)tx.update(user,{credits:(current.data().credits??0)+1})
      })
      console.error('AI provider error:',error?.message)
      throw new HttpError(502,'The AI provider did not respond. No AI credit was consumed.')
    }
  }))
  async function ensureCustomer(identity,data) {
    if(data.customerId)return data.customerId
    const customer=await stripe.customers.create({email:identity.email,metadata:{uid:identity.uid}},{idempotencyKey:'wf-customer-'+identity.uid})
    await userRef(identity.uid).update({customerId:customer.id})
    return customer.id
  }
  const productName = plan=>'WebFreedom Pro · '+plan.name
  async function priceFor(plan) {
    const fixed=env['STRIPE_PRICE_'+plan.id.toUpperCase()]
    if(fixed){
      const price=await stripe.prices.retrieve(fixed)
      requireValue(price.active&&price.currency==='inr'&&price.unit_amount===plan.amount&&price.type===(plan.mode==='subscription'?'recurring':'one_time')
        && (plan.mode!=='subscription'||price.recurring?.interval===(plan.id==='yearly'?'year':'month')),503,'The configured Stripe price does not match the plan.')
      return price.id
    }
    const key='wf-'+plan.id+'-'+plan.amount
    const existing=await stripe.prices.list({lookup_keys:[key],active:true,limit:1})
    if(existing.data[0])return existing.data[0].id
    const product=await stripe.products.create({name:productName(plan),metadata:{wf_plan:plan.id}},{idempotencyKey:'product-'+key})
    const price=await stripe.prices.create({currency:'inr',unit_amount:plan.amount,product:product.id,
      lookup_key:key,metadata:{wf_plan:plan.id},...(plan.mode==='subscription'?{recurring:{interval:plan.id==='yearly'?'year':'month'}}:{})},{idempotencyKey:'price-'+key})
    return price.id
  }
  function returnUrl(path) {
    requireValue(env.PUBLIC_BASE_URL,503,'Configure the public billing return URL.')
    const url=new URL(path,env.PUBLIC_BASE_URL)
    requireValue(url.protocol==='https:' || url.hostname==='localhost',503,'Billing return URL requires HTTPS.')
    return url.href
  }
  app.post('/api/checkout',guarded(async(req,res,identity,data)=>{
    rate('checkout:'+identity.uid,8,60_000)
    const settings=await config()
    requireValue(stripe&&settings.features.checkout,503,'Checkout is currently unavailable.')
    const {plan:id,student}=parse(z.object({plan:z.string().max(20),student:z.boolean().optional()}),req.body)
    const plan=planCatalog(settings).find(x=>x.id===id)
    requireValue(plan,400,'Unknown plan.')
    const successUrl=returnUrl('/billing/complete')
    const cancelUrl=returnUrl('/billing/cancel')
    requireValue(!(id==='lifetime'&&data.lifetime),409,'This account already has a Lifetime license.')
    const customer=await ensureCustomer(identity,data)
    if(plan.mode==='subscription'){
      const active=(await stripe.subscriptions.list({customer,status:'all',limit:30})).data.find(subscription=>['active','trialing','past_due','unpaid','incomplete','paused'].includes(subscription.status))
      if(active){
        const item=active.items.data[0]
        requireValue(item&&active.status==='active',409,'Manage your current subscription before buying another.')
        const nextPrice=await priceFor(plan)
        requireValue(nextPrice!==item.price.id,409,'This subscription plan is already active.')
        const portal=await stripe.billingPortal.sessions.create({customer,return_url:cancelUrl,
          flow_data:{type:'subscription_update_confirm',subscription_update_confirm:{subscription:active.id,items:[{id:item.id,price:nextPrice,quantity:1}]}}})
        return res.json({url:portal.url})
      }
    }
    let discount
    if(student&&plan.mode==='subscription'){
      requireValue(settings.studentPercent>0&&studentEligible(identity,settings),403,'This verified email is not eligible for student pricing.')
      const couponId='wf-student-'+settings.studentPercent
      try { await stripe.coupons.retrieve(couponId) }
      catch(error) {if(error.code!=='resource_missing')throw error;await stripe.coupons.create({id:couponId,percent_off:settings.studentPercent,duration:'once'},{idempotencyKey:couponId})}
      discount=[{coupon:couponId}]
    }
    const key=plan.mode==='subscription'?'subscription':id
    const reservation=db.collection('checkoutLocks').doc(identity.uid+'_'+key)
    const checkoutAttempt=await db.runTransaction(async tx=>{
      const previous=(await tx.get(reservation)).data()
      if(previous?.expires>Date.now()){
        requireValue(previous.id===id && previous.amount===plan.amount && previous.student===!!discount,409,'A checkout is already open for this account. Complete or expire it before changing plans.')
        return previous
      }
      const lock={id,amount:plan.amount,student:!!discount,created:Date.now(),expires:Date.now()+32*60_000}
      tx.set(reservation,lock)
      return lock
    })
    const metadata={uid:identity.uid,plan:id,...(plan.credits?{credits:String(plan.credits)}:{})}
    try {
      const session=await stripe.checkout.sessions.create({mode:plan.mode,customer,line_items:[{price:await priceFor(plan),quantity:1}],
        client_reference_id:identity.uid,metadata,expires_at:Math.floor(checkoutAttempt.expires/1000),success_url:successUrl,cancel_url:cancelUrl,
        ...(discount?{discounts:discount}:{}),...(plan.mode==='subscription'?{subscription_data:{metadata}}:{payment_intent_data:{metadata}})},
        {idempotencyKey:'wf-checkout-'+identity.uid+'-'+key+'-'+checkoutAttempt.created})
      requireValue(session.url&&session.status==='open',409,'This checkout was already completed. Refresh your account.')
      res.json({url:session.url})
    } catch(error) {
      // Stripe may have created a session before a connection failure. Keep its reservation for a safe retry.
      throw error
    }
  }))
  app.post('/api/billing/portal',guarded(async(_req,res,identity,data)=>{
    requireValue(stripe&&data.customerId,409,'There is no billing account yet.')
    const portal=await stripe.billingPortal.sessions.create({customer:data.customerId,return_url:returnUrl('/billing/complete')})
    res.json({url:portal.url})
  }))
  app.post('/api/team',guarded(async(req,res,identity,data)=>{
    const grant=await licensed(data)
    requireValue(grant.plan==='team'&&data.subscription?.plan==='team',403,'A team owner account is required.')
    const {email,remove}=parse(z.object({email:emailSchema,remove:z.boolean()}),req.body)
    requireValue(email!==data.email,400,'The owner already has a seat.')
    let member
    try{member=await auth.getUserByEmail(email)}catch(error){if(error.code==='auth/user-not-found')throw new HttpError(404,'The member needs a verified WebFreedom account.');throw error}
    requireValue(member.emailVerified,400,'The member’s email must be verified.')
    const owner=userRef(identity.uid), memberRef=userRef(member.uid)
    await db.runTransaction(async tx=>{
      const [own,other]=await Promise.all([tx.get(owner),tx.get(memberRef)])
      requireValue(other.exists&&!other.data().suspended&&!other.data().deleted,404,'The member must sign in to WebFreedom first.')
      requireValue(entitlement(own.data()).plan==='team',403,'This team subscription expired.')
      const members=own.data().teamMembers??[]
      if(remove){
        tx.update(owner,{teamMembers:members.filter(value=>value!==email)})
        if(other.data().teamOwner===identity.uid)tx.update(memberRef,{teamOwner:null})
      } else {
        requireValue(!other.data().teamOwner||other.data().teamOwner===identity.uid,409,'This account already has a team.')
        requireValue(members.includes(email)||members.length<3,409,'All member seats are in use.')
        tx.update(owner,{teamMembers:[...new Set([...members,email])]})
        tx.update(memberRef,{teamOwner:identity.uid})
      }
    })
    res.json({ok:true})
  }))
  app.post('/api/sync',guarded(async(req,res,identity,data)=>{
    const grant=await licensed(data)
    requireValue(grant.cloud&&(await config()).features.sync,403,'Cloud sync requires an active cloud plan.')
    const {items}=parse(z.object({items:z.array(itemSchema).max(3000)}),req.body)
    const ref=db.collection('libraries').doc(identity.uid)
    const saved=await db.runTransaction(async tx=>{
      const current=await tx.get(ref)
      const rows=new Map((current.data()?.items??[]).map(row=>[row.id,row]))
      for(const row of items) {
        const previous=rows.get(row.id)
        if(!previous||row.updated>previous.updated||(row.updated===previous.updated&&row.deleted))rows.set(row.id,row)
      }
      const merged=[...rows.values()]
      requireValue(merged.length<=3000&&Buffer.byteLength(JSON.stringify(merged))<=MAX_SYNC_BYTES,413,'The cloud library exceeds its 750 KB or 3,000 entry limit.')
      tx.set(ref,{items:merged,updated:Date.now()})
      return merged
    })
    res.json({items:saved})
  }))
  app.post('/api/feedback',guarded(async(req,res,identity)=>{
    rate('feedback:'+identity.uid,8,DAY)
    const payload=parse(z.object({type:z.enum(['feedback','bug']),message:z.string().trim().min(5).max(3000)}),req.body)
    await db.collection('feedback').add({...payload,uid:identity.uid,when:Date.now(),status:'new'})
    res.status(201).json({ok:true})
  }))
  app.get('/api/account/export',guarded(async(_req,res,identity,data)=>{
    const [library,billing]=await Promise.all([db.collection('libraries').doc(identity.uid).get(),
      db.collection('payments').where('uid','==',identity.uid).orderBy('when','desc').limit(500).get()])
    const {identity:hash,customerId,referrer,...profile}=data
    res.json({profile,items:library.data()?.items??[],billing:billing.docs.map(doc=>({id:doc.id,...doc.data()}))})
  }))
  app.delete('/api/account',guarded(async(_req,res,identity,data)=>{
    requireValue(Date.now()/1000-identity.auth_time<300,403,'Sign out and sign in again to confirm account deletion.')
    if(data.subscription?.id && !['canceled','incomplete_expired'].includes(data.subscription.status)){
      requireValue(stripe,503,'Billing must be available to cancel your subscription.')
      const subscription=await stripe.subscriptions.retrieve(data.subscription.id)
      if(!['canceled','incomplete_expired'].includes(subscription.status))await stripe.subscriptions.cancel(subscription.id)
    }
    if(data.teamOwner) {
      const ref=userRef(data.teamOwner)
      await db.runTransaction(async tx=>{const owner=(await tx.get(ref)).data();if(owner)tx.update(ref,{teamMembers:(owner.teamMembers??[]).filter(member=>member!==data.email)})})
    }
    const batch=db.batch()
    batch.delete(db.collection('libraries').doc(identity.uid))
    batch.delete(db.collection('referralCodes').doc(data.referralCode))
    batch.set(userRef(identity.uid),{deleted:true,deletedAt:Date.now()})
    await batch.commit()
    await auth.deleteUser(identity.uid).catch(error=>{if(error.code!=='auth/user-not-found')throw error})
    res.json({ok:true})
  }))

  app.get('/api/admin/config',admin(['support','billing'],async(_req,res)=>res.json(await getConfig())))
  app.patch('/api/admin/config',admin([],async(req,res,identity)=>{
    const patch=parse(configSchema,req.body)
    const settings=await getConfig()
    if(patch.features)patch.features={...settings.features,...patch.features}
    if(patch.plans)patch.plans=[...settings.plans.filter(plan=>!patch.plans.some(update=>update.id===plan.id)),...patch.plans]
    await db.collection('settings').doc('public').set(patch,{merge:true})
    cacheExpiry=0
    await audit(identity,'config.update',Object.keys(patch).join(','))
    res.json(await getConfig())
  }))
  app.get('/api/admin/metrics',admin(['billing'],async(_req,res)=>{
    const now=Date.now()
    const [users,payments,usage]=await Promise.all([
      db.collection('users').where('lastActive','>=',now-30*DAY).limit(5001).get(),
      db.collection('payments').where('when','>=',now-30*DAY).limit(5001).get(),
      db.collection('usage').where('day','>=',new Date(now-30*DAY).toISOString().slice(0,10)).limit(5001).get(),
    ])
    let registered=0,pageToken
    do {const page=await auth.listUsers(1000,pageToken);registered+=page.users.length;pageToken=page.pageToken} while(pageToken)
    const active=users.docs.slice(0,5000).map(doc=>doc.data()).filter(data=>!data.deleted&&!data.suspended)
    const owners=new Map(users.docs.map(doc=>[doc.id,doc.data()]))
    const premium=active.filter(data=>entitlement(data,owners.get(data.teamOwner),now).premium).length
    res.json({registered,activeFree:active.length-premium,activePremium:premium,periodDays:30,
      revenue:payments.docs.slice(0,5000).filter(doc=>!doc.data().refunded).reduce((sum,doc)=>sum+doc.data().amount,0),
      aiRequests:usage.docs.slice(0,5000).reduce((sum,doc)=>sum+doc.data().requests,0),limited:[users,payments,usage].some(query=>query.size>5000)})
  }))
  app.get('/api/admin/users',admin([],async(req,res)=>{
    const uid=typeof req.query.uid==='string'?parse(uidSchema,req.query.uid):null
    if(uid){const doc=await userRef(uid).get();return res.json(doc.exists?[{uid,...doc.data()}]:[])}
    const users=await db.collection('users').where('lastActive','>',0).orderBy('lastActive','desc').limit(100).get()
    res.json(users.docs.map(doc=>({uid:doc.id,...doc.data()})))
  }))
  app.post('/api/admin/users/:uid',admin([],async(req,res,identity)=>{
    const uid=parse(uidSchema,req.params.uid)
    const {action,days}=parse(z.object({action:z.enum(['suspend','restore','grant','revoke','cancel-subscription']),days:z.number().int().min(1).max(365).optional()}),req.body)
    requireValue(uid!==identity.uid,409,'You cannot modify your own admin account here.')
    const ref=userRef(uid)
    const data=(await ref.get()).data()
    requireValue(data&&!data.deleted,404,'Unknown account.')
    if(action==='suspend'||action==='restore'){
      const suspended=action==='suspend'
      if(suspended){await ref.update({suspended:true});await auth.revokeRefreshTokens(uid);await auth.updateUser(uid,{disabled:true})}
      else {await auth.updateUser(uid,{disabled:false});await ref.update({suspended:false})}
    }
    if(action==='grant'||action==='revoke')await ref.update({grantUntil:action==='grant'?Date.now()+(days??7)*DAY:0})
    if(action==='cancel-subscription'){
      requireValue(stripe&&data.subscription?.id,409,'No subscription is available.')
      await stripe.subscriptions.update(data.subscription.id,{cancel_at_period_end:true})
    }
    await audit(identity,'user.'+action,uid)
    res.json({ok:true})
  }))
  app.get('/api/admin/payments',admin(['billing'],async(_req,res)=>{
    const rows=await db.collection('payments').orderBy('when','desc').limit(100).get()
    res.json(rows.docs.map(doc=>({id:doc.id,...doc.data()})))
  }))
  app.get('/api/admin/feedback',admin(['support'],async(_req,res)=>{
    const rows=await db.collection('feedback').orderBy('when','desc').limit(100).get()
    res.json(rows.docs.map(doc=>({id:doc.id,...doc.data()})))
  }))
  app.post('/api/admin/feedback/:id',admin(['support'],async(req,res,identity)=>{
    const id=parse(uidSchema,req.params.id)
    const {status}=parse(z.object({status:z.enum(['new','reviewing','closed'])}),req.body)
    await db.collection('feedback').doc(id).update({status})
    await audit(identity,'feedback.'+status,id)
    res.json({ok:true})
  }))
  app.use('/admin',express.static(resolve('dist/admin'),{index:'index.html',fallthrough:false}))
  app.get('/billing/:result',(req,res)=>{
    const success=req.params.result==='complete'
    res.type('html').send('<!doctype html><html lang="en"><title>WebFreedom Pro Billing</title><main><h1>'+ (success?'Billing session finished':'Checkout closed')+'</h1><p>Return to the WebFreedom Pro side panel and refresh your account. Verified payments may take a moment to appear.</p></main></html>')
  })
  app.use('/api',(_req,res)=>res.status(404).json({error:'Unknown API route.'}))
  app.use((error,_req,res,_next)=>{
    const status=error instanceof HttpError?error.status:error.status===413?413:error.status===400?400:error.status===404?404:500
    if(status===500)console.error('Request failed:',error.code??error.name)
    const message=error instanceof HttpError?error.message:status===413?'Request is too large.':status===400?'Invalid request.':status===404?'Page not found.':'The service could not complete your request.'
    res.status(status).json({error:message})
  })
  return app
}

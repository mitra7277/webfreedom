import {createHash,createHmac} from 'node:crypto'
import {z} from 'zod'

export const DAY = 86_400_000
export const plans = [
  {id:'monthly',name:'Pro Monthly',amount:9900,mode:'subscription',description:'All Pro tools, cloud sync and monthly AI requests.'},
  {id:'yearly',name:'Pro Yearly',amount:79900,mode:'subscription',description:'All Pro tools with annual billing.'},
  {id:'lifetime',name:'Lifetime',amount:149900,mode:'payment',description:'Eligible local Pro tools for life. Cloud AI has a separate quota.'},
  {id:'team',name:'Team / Family',amount:24900,mode:'subscription',seats:4,description:'Four Pro seats with individual accounts.'},
  {id:'credits',name:'AI Credit Pack',amount:4900,mode:'payment',credits:50,description:'50 AI requests after your plan allowance.'},
]
export const configSchema = z.object({
  plans:z.array(z.object({id:z.enum(['monthly','yearly','lifetime','credits','team']),amount:z.number().int().min(100).max(100_000_000)})).max(5).optional(),
  features:z.strictObject({ai:z.boolean().optional(),sync:z.boolean().optional(),trials:z.boolean().optional(),referrals:z.boolean().optional(),checkout:z.boolean().optional()}).optional(),
  blocklist:z.array(z.string().toLowerCase().regex(/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/).max(253)).max(1000).optional(),
  studentDomains:z.array(z.string().toLowerCase().regex(/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/).max(253)).max(400).optional(),
  studentPercent:z.number().int().min(0).max(90).optional(),
  referralDays:z.number().int().min(0).max(30).optional(), trialDays:z.number().int().min(1).max(7).optional(),
  creditPackSize:z.number().int().min(1).max(500).optional(),
  announcement:z.string().max(1000).optional(),changelog:z.string().max(4000).optional(),
}).refine(x=>new Set(x.plans?.map(row=>row.id)).size===(x.plans?.length??0),'Plan updates must be unique.')
export const defaultConfig = {features:{ai:true,sync:true,trials:true,referrals:true,checkout:true},blocklist:[],studentDomains:[],studentPercent:0,referralDays:7,trialDays:7,creditPackSize:50,announcement:'',changelog:'',plans:[]}
export function fullConfig(config = {}) {
  return {...defaultConfig,...config,features:{...defaultConfig.features,...config.features}}
}
export function planCatalog(config) {
  return plans.map(plan=>({...plan,amount:config.plans.find(row=>row.id===plan.id)?.amount??plan.amount,...(plan.id==='credits'?{credits:config.creditPackSize}:{})}))
}
export const referralCode = uid => createHash('sha256').update(uid).digest('hex').slice(0,16)
export const identityHash = (email,key) => createHmac('sha256',key).update(normalEmail(email)).digest('hex')
function normalEmail(email) {
  const [user,domain] = email.trim().toLowerCase().split('@')
  return domain==='gmail.com' || domain==='googlemail.com' ? user.split('+')[0].replaceAll('.','')+'@gmail.com' : user+'@'+domain
}
export function studentEligible(identity,config) {
  return !!identity.email_verified && !!identity.email && config.studentDomains.includes(identity.email.toLowerCase().split('@').at(-1))
}
const activeStatuses = new Set(['active','trialing','past_due'])
export function entitlement(profile,owner,now=Date.now()) {
  if (profile.suspended) return {premium:false,cloud:false,plan:'free',until:0,allowance:0}
  const own = profile.subscription
  const team = owner?.subscription
  const ownActive = activeStatuses.has(own?.status) && own.until > now
  const teamActive = !owner?.suspended && team?.plan === 'team' && activeStatuses.has(team.status)
    && team.until > now && owner?.teamMembers?.includes(profile.email)
  const bonus = Math.max(profile.trialUntil??0,profile.referralUntil??0,profile.grantUntil??0)
  const plan = ownActive ? own.plan : teamActive ? 'team' : bonus > now ? 'trial' : profile.lifetime ? 'lifetime' : 'free'
  const until = ownActive ? own.until : teamActive ? team.until : bonus > now ? bonus : 0
  return {plan,until,premium:plan!=='free',cloud:['monthly','yearly','team','trial'].includes(plan),
    allowance:plan==='free'?3:plan==='lifetime'?5:30}
}
export const aiTasks = {
  chat:'Respond to the user’s productivity request.',
  summarize:'Summarize the supplied text with its key ideas, uncertainties, and next steps if supported by the text.',
  explain:'Explain the supplied text clearly. Define unfamiliar terms.',
  compare:'Compare document A and B, with agreements, differences, and supported conclusions.',
  study:'Tutor the user through a practice question with reasoning. Refuse live, graded, or proctored assessments.',
  code:'Help with software development. Answer clearly, and explain relevant code.',
  translate:'Translate the supplied text into the specified target language. Preserve the original meaning and formatting.',
  cards:'Return a JSON array of at most 12 objects with fields "question" and "answer". Return only JSON.',
  tags:'Return at most six short descriptive tags, separated by commas, and no other text.',
}
export const aiInput = z.object({task:z.enum(Object.keys(aiTasks)),text:z.string().trim().min(1).max(60000),target:z.string().trim().max(60).optional()})
export const itemSchema = z.object({
  id:z.string().min(1).max(128),kind:z.enum(['note','clip','highlight','bookmark','session','card','snippet','focus']),
  title:z.string().max(300),text:z.string().max(75000),created:z.number().int().nonnegative(),updated:z.number().int().nonnegative(),
  deleted:z.boolean().optional(),url:z.url({protocol:/^https?$/}).max(4096).optional(),tags:z.array(z.string().max(100)).max(12).optional(),
  answer:z.string().max(5000).optional(),due:z.number().int().nonnegative().optional(),interval:z.number().int().nonnegative().max(90).optional(),
})
export function stripeSubscription(subscription) {
  const first = subscription.items.data[0]
  return {id:subscription.id,plan:first?.price?.metadata?.wf_plan || subscription.metadata?.plan,
    status:subscription.status,until:(first?.current_period_end ?? subscription.current_period_end ?? 0)*1000}
}

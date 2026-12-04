import {initializeApp} from 'firebase/app'
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut,type Auth,type User} from 'firebase/auth'
import {useEffect,useState,type FormEvent} from 'react'
import {createRoot} from 'react-dom/client'
import {Activity,CreditCard,Flag,LockKeyhole,MessageSquare,Settings,Users,Zap} from 'lucide-react'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/plus-jakarta-sans/latin-800.css'
import './style.css'

type Metrics = {registered:number;activeFree:number;activePremium:number;revenue:number;aiRequests:number;limited:boolean}
type Profile = {uid:string;email:string;subscription?:{plan:string;status:string;until:number};suspended:boolean;deleted?:boolean;credits:number;lifetime?:boolean;grantUntil?:number}
type Payment = {id:string;uid:string;plan:string;amount:number;when:number;refunded:boolean}
type Feedback = {id:string;type:string;message:string;status:string;when:number}
type Config = {features:Record<string,boolean>;announcement:string;changelog:string;blocklist:string[];studentDomains:string[];
  studentPercent:number;referralDays:number;trialDays:number;creditPackSize:number;plans:Array<{id:string;amount:number}>}
const nav=[
  ['Overview',Activity,['admin','billing']],['Accounts',Users,['admin']],['Payments',CreditCard,['admin','billing']],
  ['Feedback',MessageSquare,['admin','support']],['Configuration',Settings,['admin']],
] as const
const prices:Record<string,number>={monthly:9900,yearly:79900,lifetime:149900,team:24900,credits:4900}
const money=(value:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(value/100)
const date=(value?:number)=>value?new Date(value).toLocaleDateString('en-IN'):'—'
const lines=(value:string)=>[...new Set(value.toLowerCase().split(/[\s,]+/).filter(Boolean))]
function App() {
  const [auth,setAuth]=useState<Auth|null>(null)
  const [user,setUser]=useState<User|null>(null)
  const [role,setRole]=useState('')
  const [view,setView]=useState('Overview')
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')
  const [status,setStatus]=useState('')
  const [busy,setBusy]=useState(false)
  const [metrics,setMetrics]=useState<Metrics|null>(null)
  const [profiles,setProfiles]=useState<Profile[]>([])
  const [payments,setPayments]=useState<Payment[]>([])
  const [feedback,setFeedback]=useState<Feedback[]>([])
  const [config,setConfig]=useState<Config|null>(null)
  const [uid,setUid]=useState('')
  const [grantDays,setGrantDays]=useState(7)
  const [action,setAction]=useState<Record<string,string>>({})
  useEffect(()=>{
    let stop:(()=>void)|undefined
    let disposed=false
    void fetch('/api/admin/firebase').then(r=>r.json()).then(config=>{
      if(!config.apiKey)throw new Error('Configure Firebase to enable administrative sign-in.')
      if(disposed)return
      const instance=getAuth(initializeApp(config))
      setAuth(instance)
      stop=onAuthStateChanged(instance,async current=>{
        setUser(current)
        if(!current){setRole('');return}
        try{
          const token=await current.getIdTokenResult(true)
          const role=token.claims.admin===true?'admin':String(token.claims.role??'')
          setRole(role)
          setView(nav.find(item=>(item[2] as readonly string[]).includes(role))?.[0]??'Overview')
        }catch{setError('Unable to verify the administrative session.')}
      })
    }).catch(err=>setError(err.message))
    return()=>{disposed=true;stop?.()}
  },[])
  async function api<T>(route:string,method='GET',body?:unknown):Promise<T>{
    if(!user)throw new Error('Sign in with an administrator account.')
    const response=await fetch('/api/admin'+route,{method,headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
    const data=await response.json()
    if(!response.ok)throw new Error(data.error||'The request failed.')
    return data
  }
  const work=(fn:()=>Promise<unknown>)=>{
    setBusy(true);setError('');setStatus('')
    void fn().catch(e=>setError(e instanceof Error?e.message:'Something went wrong.')).finally(()=>setBusy(false))
  }
  function load(){
    if(!['admin','billing','support'].includes(role))return
    work(async()=>{
      if(view==='Overview')setMetrics(await api('/metrics'))
      if(view==='Accounts')setProfiles(await api('/users'+(uid?'?uid='+encodeURIComponent(uid):'')))
      if(view==='Payments')setPayments(await api('/payments'))
      if(view==='Feedback')setFeedback(await api('/feedback'))
      if(view==='Configuration')setConfig(await api('/config'))
    })
  }
  useEffect(load,[view,role,user])
  const login=(event:FormEvent)=>{
    event.preventDefault()
    if(auth)work(async()=>{await signInWithEmailAndPassword(auth,email,password);setPassword('')})
  }
  if(!user||!['admin','billing','support'].includes(role))return <main className="login"><div className="login-box">
    <div className="mark"><Zap size={24}/></div><h1>WebFreedom Pro</h1><p>Administration</p>
    {!user ? <form onSubmit={login}><label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username"/></label><label>Password<input required type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/></label><button className="primary" disabled={busy||!auth}><LockKeyhole size={17}/> Sign in</button></form> : <><p role="alert">This account has no administrative role.</p><button onClick={()=>auth&&work(()=>signOut(auth))}>Sign out</button></>}
    {error&&<p className="notice error" role="alert">{error}</p>}
  </div></main>
  return <div className="layout">
    <aside><div className="identity"><div className="mark"><Zap size={22}/></div><div><strong>WebFreedom Pro</strong><small>Administration</small></div></div>
      <nav aria-label="Administration">{nav.filter(([, ,roles])=>(roles as readonly string[]).includes(role)).map(([name,Icon])=><button key={name} aria-current={view===name?'page':undefined} onClick={()=>{setView(name);setError('');setStatus('')}}><Icon size={18}/> {name}</button>)}</nav>
      <div className="account"><small>{user.email}</small><button onClick={()=>auth&&work(()=>signOut(auth))}>Sign out</button></div>
    </aside>
    <main className="workspace"><header><div><span className="eyebrow">{role}</span><h1>{view}</h1></div><button disabled={busy} onClick={load}>Refresh</button></header>
      {error&&<p className="notice error" role="alert">{error}</p>}{status&&<p className="notice" role="status">{status}</p>}{busy&&<p role="status" className="notice">Loading…</p>}
      {view==='Overview'&&metrics&&<><p className="description">Activity and billing for the last 30 days.</p>{metrics.limited&&<p className="notice">Some metrics reached the dashboard’s 5,000-record query limit.</p>}<div className="cards">{[['Registered users',metrics.registered],['Active free users',metrics.activeFree],['Active premium users',metrics.activePremium],['Verified revenue',money(metrics.revenue)],['AI requests',metrics.aiRequests]].map(([label,value])=><article key={label}><span>{label}</span><strong>{value}</strong></article>)}</div></>}
      {view==='Accounts'&&<><form className="toolbar" onSubmit={e=>{e.preventDefault();load()}}><input aria-label="Search user ID" placeholder="Find by Firebase UID" value={uid} onChange={e=>setUid(e.target.value)}/><button>Search</button><label>Grant days <input type="number" min={1} max={365} value={grantDays} onChange={e=>setGrantDays(Number(e.target.value))}/></label></form>
        <div className="table-wrap"><table><thead><tr><th>Account</th><th>License</th><th>Status</th><th>Action</th></tr></thead><tbody>{profiles.map(profile=><tr key={profile.uid}><td>{profile.email||'Deleted account'}<small>{profile.uid}</small></td><td>{profile.subscription?.plan??(profile.lifetime?'Lifetime':'Free')}<small>{profile.subscription?.status??''} {date(profile.subscription?.until)} · {profile.credits??0} credits</small></td><td>{profile.deleted?'Deleted':profile.suspended?'Suspended':'Active'}</td><td><div className="row"><select aria-label={'Action for '+profile.uid} value={action[profile.uid]??''} onChange={e=>setAction({...action,[profile.uid]:e.target.value})}><option value="">Choose action</option>{(profile.suspended?['restore']:['suspend','grant','revoke','cancel-subscription']).map(value=><option key={value}>{value}</option>)}</select><button disabled={!action[profile.uid]||busy||profile.deleted} onClick={()=>{
          const selected=action[profile.uid]
          if(!window.confirm(`Apply ${selected} to ${profile.email}?`))return
          work(async()=>{await api('/users/'+profile.uid,'POST',{action:selected,days:grantDays});setProfiles(await api('/users'+(uid?'?uid='+encodeURIComponent(uid):'')));setStatus('Account updated.')})
        }}>Apply</button></div></td></tr>)}</tbody></table>{!profiles.length&&<p className="description">No accounts to show.</p>}</div></>}
      {view==='Payments'&&<div className="table-wrap"><table><thead><tr><th>Payment</th><th>Account</th><th>Plan</th><th>Amount</th><th>Date</th><th>Status</th></tr></thead><tbody>{payments.map(row=><tr key={row.id}><td><code>{row.id}</code></td><td>{row.uid}</td><td>{row.plan}</td><td>{money(row.amount)}</td><td>{date(row.when)}</td><td>{row.refunded?'Refunded':'Paid'}</td></tr>)}</tbody></table>{!payments.length&&<p className="description">No verified payments yet.</p>}</div>}
      {view==='Feedback'&&<div className="feedback-list">{!feedback.length&&<p className="description">No feedback yet.</p>}{feedback.map(row=><article key={row.id}><header><strong>{row.type==='bug'?'Bug report':'Feedback'}</strong><span>{date(row.when)}</span></header><p>{row.message}</p><label>Status <select value={row.status} onChange={e=>{const status=e.target.value;work(async()=>{await api('/feedback/'+row.id,'POST',{status});setFeedback(await api('/feedback'));setStatus('Feedback updated.')})}}>{['new','reviewing','closed'].map(s=><option key={s}>{s}</option>)}</select></label></article>)}</div>}
      {view==='Configuration'&&config&&<form className="config" onSubmit={e=>{e.preventDefault();work(async()=>{setConfig(await api('/config','PATCH',config));setStatus('Configuration saved.')})}}>
        <section><h2><Flag size={18}/> Feature flags</h2><div className="row">{Object.entries(config.features).map(([key,value])=><label className="check" key={key}><input type="checkbox" checked={value} onChange={e=>setConfig({...config,features:{...config.features,[key]:e.target.checked}})}/>{key}</label>)}</div></section>
        <section><h2>Pricing and promotions</h2><div className="fields">{Object.entries(prices).map(([id,amount])=><label key={id}>{id} (paise)<input type="number" min={100} required value={config.plans.find(row=>row.id===id)?.amount??amount} onChange={e=>setConfig({...config,plans:[...config.plans.filter(row=>row.id!==id),{id,amount:Number(e.target.value)}]})}/></label>)}
          <label>Trial days<input type="number" min={1} max={7} value={config.trialDays} onChange={e=>setConfig({...config,trialDays:Number(e.target.value)})}/></label>
          <label>Referral days<input type="number" min={0} max={30} value={config.referralDays} onChange={e=>setConfig({...config,referralDays:Number(e.target.value)})}/></label>
          <label>Student discount (%)<input type="number" min={0} max={90} value={config.studentPercent} onChange={e=>setConfig({...config,studentPercent:Number(e.target.value)})}/></label>
          <label>Credits per pack<input type="number" min={1} max={500} value={config.creditPackSize} onChange={e=>setConfig({...config,creditPackSize:Number(e.target.value)})}/></label></div>
          <label>Verified student email domains<textarea defaultValue={config.studentDomains.join('\n')} onChange={e=>setConfig({...config,studentDomains:lines(e.target.value)})}/></label>
        </section>
        <section><h2>Announcements and exclusions</h2>
          <label>Announcement<textarea value={config.announcement} maxLength={1000} onChange={e=>setConfig({...config,announcement:e.target.value})}/></label>
          <label>Changelog<textarea value={config.changelog} maxLength={4000} onChange={e=>setConfig({...config,changelog:e.target.value})}/></label>
          <label>Additional assessment domains<textarea defaultValue={config.blocklist.join('\n')} onChange={e=>setConfig({...config,blocklist:lines(e.target.value)})}/></label>
        </section><button className="primary" disabled={busy}>Save configuration</button></form>}
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<App/>)

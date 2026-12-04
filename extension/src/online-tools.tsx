import {translator} from './i18n'
import {useEffect,useState,type FormEvent} from 'react'
import {ArrowUpRight, Check, ScanLine, Sparkles} from 'lucide-react'
import {apiBase,download,firebaseKey,post,type Identity,type Plan,type ToolProps} from './client'
import {clearLibrary,entries,merge} from './data'
import {blocked,webUrl} from './model'
import {Copy,Pro,Result,Section,Toggle} from './ui'

type Extra = {onIdentity:(value:Identity|null)=>void;onEnt:()=>Promise<void>;afterRestore:()=>Promise<void>;
  lang:'en'|'hi';sync:boolean;setSync:(value:boolean)=>Promise<unknown>;translation?:boolean}
type Props=ToolProps&Extra
const aiOptions = [['chat','Ask anything'],['summarize','Summarize'],['explain','Explain selection'],['compare','Compare pages'],['study','Practice tutor'],['code','Coding assistant']] as const

export function Assistant(p:Props) {
  const t=translator(p.lang)
  const [mode,setMode]=useState('chat')
  const [text,setText]=useState('')
  const [other,setOther]=useState('')
  const [out,setOut]=useState('')
  const [target,setTarget]=useState('Hindi')
  const [consent,setConsent]=useState(false)
  const [file,setFile]=useState<File|null>(null)
  const [fileLabel,setFileLabel]=useState('')
  const action=p.translation?'translate':mode
  const premiumMode=['compare','study','code','translate'].includes(action)
  const apply=async(value:string, kind=action)=>{
    if(!p.identity?.verified) throw new Error('Sign in with a verified email to use AI.')
    if(!consent) throw new Error('Confirm that you want to send this text to the AI provider.')
    if(!value.trim()) throw new Error('Add text for the assistant.')
    const result=await p.api<{text:string}>('/ai',post({task:kind,text:value.slice(0,60000),target:kind==='translate'?target:undefined}))
    setOut(result.text);await p.onEnt().catch(()=>{})
  }
  const fromPage=(selected:boolean,compare=false)=>p.task(async()=>{
    const data=await p.extract()
    const value=selected?data.selected:data.text
    if(!value) throw new Error(selected?'Select some text on the page first.':'No readable article was found.')
    if(compare){setOther(value.slice(0,30000));return}
    if(action==='compare'){setText(value.slice(0,30000));return}
    setText(value.slice(0,60000))
  })
  return <><Section title={p.translation?'Translate text':'AI workspace'} description={p.identity?.verified ? `${p.ent?.remaining??0} requests available today · ${p.ent?.credits??0} extra credits` : 'A verified account is required to send AI requests.'}>
    {!p.identity?.verified && <button onClick={()=>p.go('account')}>Open account</button>}
    {!p.translation && <label>Tool <select value={mode} onChange={e=>{setMode(e.target.value);setOut('')}}>{aiOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>}
    {p.translation && <label>Translate to <select value={target} onChange={e=>setTarget(e.target.value)}>{['Hindi','English','Bengali','Marathi','Tamil','Telugu','Spanish','French','German','Japanese','Arabic','Portuguese'].map(language=><option key={language}>{language}</option>)}</select></label>}
    {premiumMode&&!p.premium ? <><p className="muted">This AI workflow is part of WebFreedom Pro.</p><button className="primary" onClick={()=>p.go('premium')}>{t('Explore Pro')}</button></> : <>
      {action==='study' && <p className="limitation">Use this tutor for ungraded practice. Do not submit questions from live, graded, or proctored tests.</p>}
      <div className="row"><button disabled={p.busy} onClick={()=>fromPage(true)}>{t('Use selection')}</button><button disabled={p.busy} onClick={()=>fromPage(false)}>{t('Use current page')}</button>{action==='compare' && <button disabled={p.busy} onClick={()=>fromPage(false,true)}>Load as page B</button>}</div>
      <textarea aria-label={action==='compare'?'Page A':'Assistant input'} placeholder={action==='compare'?'Page A':'Enter text or a question…'} maxLength={60000} value={text} onChange={e=>setText(e.target.value)}/>
      {action==='compare' && <textarea aria-label="Page B" placeholder="Page B" maxLength={30000} value={other} onChange={e=>setOther(e.target.value)}/>}
      <label className="inline"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I agree to send this text to the configured AI provider.</label>
      <button className="primary" disabled={p.busy||!consent||!text.trim()||(action==='compare'&&!other.trim())} onClick={()=>p.task(()=>apply(action==='compare'?'Document A:\n'+text.slice(0,29500)+'\n\nDocument B:\n'+other.slice(0,29500):text))}><Sparkles size={15}/> {p.translation?'Translate':'Run assistant'}</button>
    </>}
  </Section>
  {!p.translation && <Section title={t('Page & PDF summarizer')} description="PDF text is extracted locally. Up to 50 pages and 50,000 characters are sent only after you confirm.">
    <button disabled={p.busy || !consent} onClick={()=>p.task(async()=>{const data=await p.extract();await apply(data.text,'summarize')})}>{t('Summarize current page')}</button>
    <input type="file" accept="application/pdf,.pdf" aria-label="Choose a PDF" onChange={e=>{setFile(e.target.files?.[0]??null);setFileLabel(e.target.files?.[0]?.name??'')}}/>
    <button disabled={!file || !consent || p.busy} onClick={()=>p.task(async()=>{
      if (!file) return
      const {readPdf}=await import('./pdf')
      await apply(await readPdf(file),'summarize')
    })}>{fileLabel?'Summarize PDF':'Summarize selected PDF'}</button>
  </Section>}
  <Result p={p} text={out}/></>
}

export function Scanner(p:Props) {
  const t=translator(p.lang)
  const [out,setOut]=useState('')
  const [preview,setPreview]=useState('')
  const [file,setFile]=useState<File|null>(null)
  const [progress,setProgress]=useState(0)
  async function recognize(source:File|string) {
    setProgress(0);setOut('')
    const {ocrImage}=await import('./ocr')
    const result=await ocrImage(source,setProgress)
    if(!result) throw new Error('No readable text found in this image.')
    setOut(result)
  }
  const filePreview=preview.startsWith('blob:')?preview:''
  useEffect(()=>()=>{if(filePreview) URL.revokeObjectURL(filePreview)},[filePreview])
  const screenshot=()=>p.task(async()=>{
    if(!p.tab || !webUrl(p.tab.url) || blocked(p.tab.url,p.config?.blocklist)) throw new Error('Screen capture is unavailable on this tab.')
    const [active]=await chrome.tabs.query({active:true,windowId:p.tab.windowId})
    if(active?.id!==p.tab.id) throw new Error('The active tab changed. Try again.')
    const shot=await chrome.tabs.captureVisibleTab(p.tab.windowId,{format:'png'})
    const [afterCapture]=await chrome.tabs.query({active:true,windowId:p.tab.windowId})
    if(afterCapture?.id!==active.id) throw new Error('The active tab changed during capture.')
    setPreview(shot);setFile(null);await recognize(shot)
  })
  return <Pro p={p}><Section title={t('Scan an image')} description="English text recognition runs locally. Choose a PNG, JPEG, or WebP image, or capture the current tab.">
    <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Choose image" onChange={e=>{
      const choice=e.target.files?.[0]
      if(!choice)return
      if(!['image/png','image/jpeg','image/webp'].includes(choice.type)||choice.size>12_000_000){p.toast('Choose a PNG, JPEG, or WebP image under 12 MB.');return}
      setFile(choice);setPreview(URL.createObjectURL(choice));setOut('')
    }}/>
    {preview&&<img src={preview} alt="Image selected for text recognition" className="scan-preview"/>}
    <div className="row"><button className="primary" disabled={!file||p.busy} onClick={()=>file&&p.task(()=>recognize(file))}><ScanLine size={16}/> Recognize text</button><button disabled={p.busy} onClick={screenshot}>{t('Capture tab & scan')}</button></div>
    {p.busy && <progress aria-label="OCR progress" max={1} value={progress}/>}
  </Section><Result p={p} text={out}/></Pro>
}

const initialPlans:Plan[]=[
  {id:'monthly',name:'Pro Monthly',amount:9900,mode:'subscription',description:'Advanced local tools, OCR, AI, and cloud sync.'},
  {id:'yearly',name:'Pro Yearly',amount:79900,mode:'subscription',description:'All features with annual billing.'},
  {id:'lifetime',name:'Lifetime',amount:149900,mode:'payment',description:'Eligible local Pro tools for life and a separate AI quota.'},
  {id:'team',name:'Team / Family',amount:24900,mode:'subscription',description:'Four connected Pro seats.'},
  {id:'credits',name:'AI Credit Pack',amount:4900,mode:'payment',description:'50 additional AI requests.'},
]
function money(amount:number) {return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2,minimumFractionDigits:0}).format(amount/100)}
async function openCheckout(url:string) {
  const parsed=new URL(url)
  if(parsed.protocol!=='https:' || !['checkout.stripe.com','billing.stripe.com'].includes(parsed.hostname)) throw new Error('The checkout URL was rejected.')
  await chrome.tabs.create({url:parsed.href})
}
export function Premium(p:Props) {
  const t=translator(p.lang)
  const [code,setCode]=useState('')
  const [student,setStudent]=useState(false)
  const checkout=(plan:string)=>p.task(async()=>{
    if(!p.identity?.verified){p.go('account');return}
    const data=await p.api<{url:string}>('/checkout',post({plan,student}))
    await openCheckout(data.url)
  })
  return <><Section title={t('Upgrade your workspace')}><span className="price">₹0 <small>Free</small></span><p className="muted">Page tools, reading mode, basic clipboard, 10 notes and clips, and limited daily AI requests.</p>
    <button className="primary" disabled={p.busy||p.ent?.trialUsed||p.config?.features.trials===false} onClick={()=>p.task(async()=>{
      if(!p.identity?.verified){p.go('account');return}
      await p.api('/trial',post({}));await p.onEnt();p.toast('Your Pro trial is active.')
    })}><Sparkles size={16}/> {p.ent?.trialUsed?'Trial already used':'Start 7-day Pro trial'}</button>
  </Section>
  <Section title={t('Student discount')} description={p.config?.studentPercent?`Eligible verified student accounts save ${p.config.studentPercent}% on Pro subscriptions.`:'Student pricing is available when enabled for your institution.'}>
    <label className="inline"><input type="checkbox" checked={student} disabled={!p.ent?.student} onChange={e=>setStudent(e.target.checked)}/> Apply verified student pricing</label>
  </Section>
  {(p.config?.plans??initialPlans).map(plan=><Section key={plan.id} title={plan.name}><span className="price">{money(plan.amount)} <small>{plan.id==='yearly'?'/ year':plan.mode==='subscription'?'/ month':'one time'}</small></span><p className="muted">{plan.description}</p>
    <button disabled={p.busy||p.config?.features.checkout===false} onClick={()=>checkout(plan.id)}> {p.identity ? 'Continue to checkout' : 'Sign in to continue'} <ArrowUpRight size={14}/></button></Section>)}
  <Section title={t('Referrals')} description={`Get ${p.config?.referralDays??7} Pro days each after a verified friend makes their first qualifying purchase.`}>
    {p.ent?.referralCode && <div className="row"><code>{p.ent.referralCode}</code><Copy text={p.ent.referralCode} p={p}/></div>}
    <input placeholder="Friend’s referral code" aria-label="Friend’s referral code" value={code} maxLength={16} onChange={e=>setCode(e.target.value)}/><button disabled={!code||p.busy||p.config?.features.referrals===false} onClick={()=>p.task(async()=>{await p.api('/referral',post({code:code.trim()}));setCode('');p.toast('Referral recorded.')})}>Apply referral code</button>
  </Section></>
}

export function Account(p:Props) {
  const t=translator(p.lang)
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [create,setCreate]=useState(false)
  const [seat,setSeat]=useState('')
  const [deleting,setDeleting]=useState(false)
  const authForm=(event:FormEvent)=>{
    event.preventDefault()
    p.task(async()=>{
      const auth=await import('./firebase')
      await auth.enter(email,password,create)
      setPassword('')
      if(create) p.toast('Check your inbox for a verification link.')
    })
  }
  if(!firebaseKey || !apiBase) return <Section title={t('Account services')} description="This build uses local storage. A configured Firebase project and API deployment enable sign-in, billing and cloud sync."><button onClick={()=>p.go('settings')}>Open local settings</button></Section>
  if(!p.identity) return <Section title={create?'Create account':'Sign in'}><form className="auth-form" onSubmit={authForm}><label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <label>Password<input type="password" autoComplete={create?'new-password':'current-password'} minLength={create?8:1} required value={password} onChange={e=>setPassword(e.target.value)}/></label>
    <button className="primary" disabled={p.busy}>{create?'Create account':'Sign in'}</button></form>
    <div className="row"><button onClick={()=>{setCreate(!create);setPassword('')}}>{create?'Use existing account':'Create an account'}</button><button disabled={!email} onClick={()=>p.task(async()=>{await (await import('./firebase')).reset(email);p.toast('If the address has an account, a reset link will arrive shortly.')})}>Reset password</button></div>
  </Section>
  const onSignOut=()=>p.task(async()=>{await p.setSync(false);await (await import('./firebase')).exit();p.onIdentity(null)})
  const refresh=()=>p.task(async()=>{p.onIdentity(await (await import('./firebase')).refreshIdentity());await p.onEnt()})
  if(!p.identity.verified) return <Section title={t('Verify your email')} description={p.identity.email}><p className="muted">Open the link sent to your inbox, then refresh your account.</p>
    <div className="row"><button className="primary" onClick={refresh}>Refresh account</button><button onClick={()=>p.task(async()=>{await (await import('./firebase')).resend();p.toast('Verification email sent.')})}>Resend verification</button><button onClick={onSignOut}>{t('Sign out')}</button></div></Section>
  return <><Section title={t('Your account')} description={p.identity.email}><p><Check size={15}/> Verified · {p.ent?.plan??'Free'}{p.ent?.until?` until ${new Date(p.ent.until).toLocaleDateString()}`:''}</p>
    <div className="row"><button onClick={refresh}>Refresh membership</button><button onClick={onSignOut}>{t('Sign out')}</button><button onClick={()=>p.go('premium')}>View plans</button></div></Section>
    <Section title="Billing and licenses"><div className="row"><button onClick={()=>p.task(async()=>openCheckout((await p.api<{url:string}>('/billing/portal',post({}))).url))}>Manage subscription</button></div>
    {p.ent?.billing.map(row=><div className="record" key={row.id}><strong>{row.type} · {money(row.amount)}</strong><small>{new Date(row.when).toLocaleDateString()}</small></div>)}
    {!p.ent?.billing.length && <p className="muted">No recorded payments.</p>}</Section>
    <Section title={t('Cloud synchronization')} description="Sync sends your library to your account. Clipboard entries and website settings stay on this device.">
      <Toggle title="Allow cloud library sync" value={p.sync} disabled={!p.ent?.cloud} onChange={()=>p.task(()=>p.setSync(!p.sync))}/>
      <button disabled={!p.sync||!p.ent?.cloud||p.busy} onClick={()=>p.task(async()=>{
        const data=await p.api<{items:Awaited<ReturnType<typeof entries>>}>('/sync',post({items:(await entries(true)).filter(x=>x.kind!=='clipboard')}))
        await merge(data.items);await p.afterRestore();p.toast('Library synced.')
      })}>{t('Sync now')}</button>
    </Section>
    {p.ent?.team && <Section title="Team / Family seats" description={`${p.ent.team.members.length+1} of ${p.ent.team.seats} seats used (including owner)`}>
      <input type="email" aria-label="Seat email" placeholder="Member’s verified email" value={seat} onChange={e=>setSeat(e.target.value)}/>
      <button disabled={!seat} onClick={()=>p.task(async()=>{await p.api('/team',post({email:seat,remove:false}));setSeat('');await p.onEnt()})}>Add member</button>
      {p.ent.team.members.map(member=><div className="record" key={member}><strong>{member}</strong><button onClick={()=>p.task(async()=>{await p.api('/team',post({email:member,remove:true}));await p.onEnt()})}>Remove member</button></div>)}
    </Section>}
    <Section title={t('Account data')}><button onClick={()=>p.task(async()=>download('webfreedom-account.json',JSON.stringify(await p.api('/account/export'),null,2),'application/json'))}>Export account data</button>
      {deleting ? <><p className="muted">This permanently deletes your login, synced library and local library. Sign in again first if your session is older than five minutes.</p><div className="row"><button className="danger" onClick={()=>p.task(async()=>{await p.api('/account',{method:'DELETE'});await p.setSync(false);await clearLibrary();await p.afterRestore();await(await import('./firebase')).exit();p.onIdentity(null);p.toast('Account deleted.')})}>Permanently delete account</button><button onClick={()=>setDeleting(false)}>Cancel</button></div></> :
      <button className="danger" onClick={()=>setDeleting(true)}>Delete account…</button>}
    </Section></>
}

export function Feedback(p:Props) {
  const t=translator(p.lang)
  const [type,setType]=useState('feedback')
  const [text,setText]=useState('')
  return <><Section title={t('What’s new')}><p className="preserve">{p.config?.changelog||'Version 1.0.0 · Per-site Page Unlock, a reading workspace, persistent notes, focus sessions and local developer tools.'}</p></Section>
  <Section title={t('Send feedback')} description="A verified account is required. Include steps to reproduce a bug. Avoid sharing private page content.">
    <select aria-label="Feedback type" value={type} onChange={e=>setType(e.target.value)}><option value="feedback">Feedback</option><option value="bug">Bug report</option></select>
    <textarea aria-label="Feedback message" value={text} maxLength={3000} onChange={e=>setText(e.target.value)}/>
    <button className="primary" disabled={!text.trim()||p.busy} onClick={()=>p.task(async()=>{
      if(!p.identity?.verified){p.go('account');return}
      await p.api('/feedback',post({type,message:text}));setText('');p.toast('Feedback submitted.')
    })}>{t('Send feedback')}</button>
  </Section></>
}

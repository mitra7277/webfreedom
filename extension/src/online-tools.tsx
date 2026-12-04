import {useEffect,useState} from 'react'
import {ArrowUpRight, KeyRound, ScanLine, Sparkles} from 'lucide-react'
import {download,type ToolProps} from './client'
import {blocked,webUrl} from './model'
import {catalog,deviceCode,importLicense,licenseMessage,localPlans,type Catalog} from './license'
import {clearCredential,clearHistory,credentialStatus,loadAI,lockCredential,saveAI,saveCredential,unlockCredential,usageHistory,type AIHistory} from './ai'
import {aiDefaults,providers,validateAI,type AIConfig,type AITask,type Provider} from './providers'
import {translator} from './i18n'
import {Copy,Pro,Result,Section} from './ui'
import type {PremiumFeature} from '../../shared/license.mjs'

const modes:Array<[AITask,string,PremiumFeature]> = [
  ['chat','Ask the assistant','ai'],['summarize','Summarize','ai'],['explain','Explain selection','ai'],
  ['compare','AI comparison','compare'],['study','Practice tutor','practice'],['code','Coding assistant','coding'],
]
export function Assistant(p:ToolProps&{translation?:boolean}) {
  const t=translator(p.lang)
  const [mode,setMode]=useState<AITask>('chat')
  const [text,setText]=useState('')
  const [other,setOther]=useState('')
  const [consent,setConsent]=useState(false)
  const [out,setOut]=useState('')
  const [target,setTarget]=useState('Hindi')
  const action=p.translation?'translate':mode
  const feature=p.translation?'translation':modes.find(row=>row[0]===mode)?.[2]??'ai'
  const isCompare=action==='compare'
  const fromPage=(selection:boolean,second=false)=>p.task(async()=>{
    const data=await p.extract()
    const value=selection?data.selected:data.text
    if(!value)throw new Error(selection?'Select readable text on the page first.':'No readable page text was found.')
    if(second)setOther(value)
    else setText(value)
  })
  const run=()=>p.task(async()=>{
    if(!consent)throw new Error('Confirm sending the text to the configured provider.')
    const input=isCompare?'Document A:\n'+text+'\n\nDocument B:\n'+other:text
    const result=await p.ai(action,input,target)
    setOut(result.text)
  })
  return <Pro feature="ai" p={p}>
    <Section title={t(p.translation?'Translate text':'AI workspace')} description={t('Requests send only the text you submit to your configured provider. Charges may apply.')}>
      <button onClick={()=>p.go('ai-settings')}>{t('AI Settings')}</button>
      {p.translation?<label>{t('Translate to')}<input value={target} aria-label={t('Translate to')} maxLength={60} onChange={e=>setTarget(e.target.value)}/></label>:
        <label>{t('Tool')}<select aria-label={t('AI workflow')} value={mode} onChange={e=>{setMode(e.target.value as AITask);setOut('')}}>{modes.map(([key,name])=><option value={key} key={key}>{t(name)}</option>)}</select></label>}
      {action==='study'&&<p className="limitation">{t('Use this tutor for ungraded practice outside active assessments.')}</p>}
    </Section>
    <Pro feature={feature} p={p}>
      <Section>
        <div className="row"><button onClick={()=>fromPage(true)}>{t('Use selection')}</button><button onClick={()=>fromPage(false)}>{t('Use current page')}</button>{isCompare&&<button onClick={()=>fromPage(false,true)}>{t('Load as document B')}</button>}</div>
        <textarea aria-label={t(isCompare?'Document A':'Assistant input')} value={text} maxLength={100_000} onChange={e=>setText(e.target.value)} placeholder={t('Enter text or a question…')}/>
        {isCompare&&<textarea aria-label={t('Document B')} value={other} maxLength={100_000} onChange={e=>setOther(e.target.value)}/>}
        <label className="inline"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{t('I agree to send this text to my configured AI provider.')}</label>
        <button className="primary" disabled={p.busy||!consent||!text.trim()||(isCompare&&!other.trim())} onClick={run}><Sparkles size={15}/>{t(p.translation?'Translate':'Run assistant')}</button>
      </Section>
      <Result text={out} p={p}/>
    </Pro>
  </Pro>
}
export function AISettings(p:ToolProps) {
  const t=translator(p.lang)
  const [config,setConfig]=useState<AIConfig>(aiDefaults)
  const [apiKey,setApiKey]=useState('')
  const [passphrase,setPassphrase]=useState('')
  const [encrypt,setEncrypt]=useState(false)
  const [status,setStatus]=useState({encrypted:false,unlocked:false})
  const [granted,setGranted]=useState(false)
  const [history,setHistory]=useState<AIHistory[]>([])
  const [loaded,setLoaded]=useState(false)
  const permission=(()=>{try{return validateAI(config).origin}catch{return ''}})()
  const refresh=async(next:AIConfig)=>{
    setStatus(await credentialStatus(next))
    setHistory(await usageHistory())
    setGranted(await chrome.permissions.contains({origins:[validateAI(next).origin]}))
  }
  useEffect(()=>{
    let live=true
    void loadAI().then(async current=>{
      if(!live)return
      setConfig(current);setLoaded(true);await refresh(current)
    }).catch(()=>p.toast('Could not load AI settings.'))
    return()=>{live=false}
  },[])
  const changeProvider=(provider:Provider)=>{
    setConfig({...config,provider,base:providers[provider].base,model:providers[provider].model})
    setApiKey('');setPassphrase('');setGranted(false)
    setStatus({encrypted:false,unlocked:false})
  }
  const persist=()=>p.task(async()=>{
    await saveAI(config)
    if(apiKey){
      await saveCredential(config,apiKey,encrypt?passphrase:undefined)
      setApiKey('');setPassphrase('')
    }
    await refresh(config);p.toast('AI settings saved on this device.')
  })
  const authorize=()=>p.task(async()=>{
    if(!permission)throw new Error('Enter a valid endpoint and model first.')
    if(!await chrome.permissions.request({origins:[permission]}))throw new Error('Provider access was declined.')
    setGranted(true);p.toast('Provider origin allowed. Save the settings before testing.')
  })
  const test=()=>p.task(async()=>{
    await saveAI(config)
    if(apiKey)throw new Error('Save your API key before testing.')
    try{await p.ai('test','Connection test.');p.toast('Provider connection verified.')}
    finally{await refresh(config)}
  })
  return <Pro feature="ai" p={p}><Section title={t('Provider and model')} description={t('Bring your own key. Hosted requests may incur provider charges. Ollama runs on your own computer.')}>
    <label>{t('Provider')}<select aria-label={t('Provider')} value={config.provider} onChange={e=>changeProvider(e.target.value as Provider)}>{Object.entries(providers).map(([id,value])=><option key={id} value={id}>{value.name}</option>)}</select></label>
    <label>{t('API endpoint')}<input aria-label={t('API endpoint')} readOnly={!['custom','ollama'].includes(config.provider)} value={config.base} onChange={e=>{setConfig({...config,base:e.target.value});setGranted(false)}}/></label>
    <label>{t('Model')}<input aria-label={t('Model')} value={config.model} maxLength={180} onChange={e=>setConfig({...config,model:e.target.value})}/></label>
    <label>{t('Custom system instructions')}<textarea value={config.system} maxLength={4000} onChange={e=>setConfig({...config,system:e.target.value})}/></label>
    <div className="row">{([['daily','Requests per day',1,1000],['maxInput','Input character limit',250,100000],['maxOutput','Output token limit',16,8192]] as const).map(([field,label,min,max])=><label key={field}>{t(label)}<input type="number" min={min} max={max} value={config[field]} onChange={e=>setConfig({...config,[field]:Number(e.target.value)})}/></label>)}</div>
  </Section>
  <Section title={t('API key')} description={t(status.unlocked?'Key is available in this browser session.':status.encrypted?'Saved key is encrypted and locked.':'No key available for this provider.')}>
    <input type="password" autoComplete="off" aria-label={t('New API key')} value={apiKey} maxLength={4096} onChange={e=>setApiKey(e.target.value)} placeholder={t('Paste your own API key')}/>
    <label className="inline"><input type="checkbox" checked={encrypt} onChange={e=>setEncrypt(e.target.checked)}/>{t('Save encrypted with a passphrase')}</label>
    {(encrypt||status.encrypted)&&<input type="password" aria-label={t('Key passphrase')} autoComplete="off" value={passphrase} onChange={e=>setPassphrase(e.target.value)} placeholder={t('Passphrase (12+ characters)')}/>}
    <div className="row"><button className="primary" disabled={!loaded||p.busy} onClick={persist}>{t('Save AI settings')}</button>
      {status.encrypted&&<button disabled={!passphrase||p.busy} onClick={()=>p.task(async()=>{await unlockCredential(config,passphrase);setPassphrase('');await refresh(config)})}>{t('Unlock key')}</button>}
      {status.unlocked&&<button onClick={()=>p.task(async()=>{await lockCredential();await refresh(config)})}>{t('Clear session key')}</button>}
      {(status.encrypted||status.unlocked)&&<button className="danger" onClick={()=>p.task(async()=>{await clearCredential();await refresh(config)})}>{t('Clear saved API key')}</button>}</div>
    <p className="muted">{t('By default keys stay in trusted extension session storage. Encrypted keys require the passphrase again after restart.')}</p>
  </Section>
  <Section title={t('Connection test')} description={t('Testing makes a small provider request, which may be billed.')}>
    <div className="row"><button disabled={!permission||granted||p.busy} onClick={authorize}>{t(granted?'Provider access granted':'Allow provider access')}</button><button disabled={!granted||p.busy} onClick={test}>{t('Test connection')}</button></div>
  </Section>
  <Section title={t('Request history')} description={t('Only provider, model, timestamps, status and usage counts are recorded.')}>
    <button disabled={!history.length} onClick={()=>p.task(async()=>{await clearHistory();setHistory(await usageHistory())})}>{t('Clear request history')}</button>
    {history.map(row=><article className="record" key={row.id}><strong>{providers[row.provider].name} · {row.task} · {row.status}</strong><small>{new Date(row.when).toLocaleString()} · {row.estimated?'~':''}{row.input} input / {row.output} output tokens</small></article>)}
  </Section></Pro>
}
export function Scanner(p:ToolProps) {
  const t=translator(p.lang)
  const [out,setOut]=useState('')
  const [preview,setPreview]=useState('')
  const [file,setFile]=useState<File|null>(null)
  const [progress,setProgress]=useState(0)
  const [rotate,setRotate]=useState(0)
  const [highContrast,setHighContrast]=useState(false)
  async function recognize(source:File|string) {
    setProgress(0);setOut('')
    let input=source
    if(rotate||highContrast){
      const img=new Image()
      const src=typeof source==='string'?source:URL.createObjectURL(source)
      try {
        img.src=src;await img.decode()
        const canvas=document.createElement('canvas')
        const scale=Math.min(1,4096/Math.max(img.naturalWidth,img.naturalHeight))
        const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale)
        canvas.width=rotate%180?h:w;canvas.height=rotate%180?w:h
        const ctx=canvas.getContext('2d')
        if(!ctx)throw new Error('Image preprocessing is unavailable.')
        ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
        ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotate*Math.PI/180)
        if(highContrast)ctx.filter='grayscale(1) contrast(1.8)'
        ctx.drawImage(img,-w/2,-h/2,w,h)
        input=canvas.toDataURL('image/png')
      }finally{if(typeof source!=='string')URL.revokeObjectURL(src)}
    }
    const {ocrImage}=await import('./ocr')
    const result=await ocrImage(input,setProgress)
    if(!result)throw new Error('No readable text found in this image.')
    setOut(result)
  }
  const filePreview=preview.startsWith('blob:')?preview:''
  useEffect(()=>()=>{if(filePreview)URL.revokeObjectURL(filePreview)},[filePreview])
  const screenshot=()=>p.task(async()=>{
    if(!p.tab||!webUrl(p.tab.url)||blocked(p.tab.url,[...p.settings.blocklist,...p.settings.managedBlocklist]))throw new Error('Tab capture is unavailable here.')
    await p.page({type:'SCREENSHOT_POLICY'})
    const [active]=await chrome.tabs.query({active:true,windowId:p.tab.windowId})
    if(active?.id!==p.tab.id)throw new Error('The active tab changed. Try again.')
    const shot=await chrome.tabs.captureVisibleTab(p.tab.windowId,{format:'png'})
    const [after]=await chrome.tabs.query({active:true,windowId:p.tab.windowId})
    if(after?.id!==active.id)throw new Error('The active tab changed during capture.')
    setPreview(shot);setFile(null);await recognize(shot)
  })
  return <Pro feature="ocr" p={p}><Section title={t('Scan an image')} description={t('English OCR processes PNG, JPEG, WebP and tab screenshots entirely on this device.')}>
    <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={t('Choose image')} onChange={e=>{
      const choice=e.target.files?.[0]
      if(!choice)return
      if(!['image/png','image/jpeg','image/webp'].includes(choice.type)||choice.size>12_000_000){p.toast('Choose a PNG, JPEG or WebP under 12 MB.');return}
      setFile(choice);setPreview(URL.createObjectURL(choice));setOut('')
    }}/>
    {preview&&<img src={preview} alt={t('Selected OCR image')} className="scan-preview"/>}
    <label>{t('Rotate image')} <select value={rotate} onChange={e=>setRotate(Number(e.target.value))}>{[0,90,180,270].map(angle=><option key={angle} value={angle}>{angle}°</option>)}</select></label>
    <label className="inline"><input type="checkbox" checked={highContrast} onChange={e=>setHighContrast(e.target.checked)}/>{t('Enhance contrast')}</label>
    <div className="row"><button className="primary" disabled={!file||p.busy} onClick={()=>file&&p.task(()=>recognize(file))}><ScanLine size={16}/>{t('Recognize text')}</button><button disabled={p.busy} onClick={screenshot}>{t('Capture tab & scan')}</button></div>
    {p.busy&&<progress aria-label="OCR progress" max={1} value={progress}/>}
  </Section><Result p={p} text={out}/></Pro>
}

export function PDFTools(p:ToolProps) {
  const t=translator(p.lang)
  const [file,setFile]=useState<File|null>(null)
  const [text,setText]=useState('')
  return <Pro feature="pdf" p={p}><Section title={t('Extract PDF text')} description={t('Extract the text layer of up to 50 pages locally. Use OCR for scanned images.')}>
    <input type="file" accept="application/pdf,.pdf" aria-label={t('Choose a PDF')} onChange={e=>{setFile(e.target.files?.[0]??null);setText('')}}/>
    <div className="row"><button className="primary" disabled={!file||p.busy} onClick={()=>file&&p.task(async()=>setText(await (await import('./pdf')).readPdf(file)))}>{t('Extract text')}</button>
      {p.can('exports')&&<button disabled={!text} onClick={()=>download('webfreedom-pdf.txt',text)}>TXT</button>}</div>
    </Section><Result text={text} p={p}/></Pro>
}
export function Compare(p:ToolProps) {
  const t=translator(p.lang)
  const [docs,setDocs]=useState(['',''])
  const [result,setResult]=useState('')
  const change=(index:number,text:string)=>setDocs(current=>current.map((value,i)=>i===index?text:value))
  return <Pro feature="compare" p={p}><Section title={t('Compare documents')} description={t('Find matching lines and differences on this device.')}>
    {docs.map((doc,index)=><div className="document-input" key={index}><label>{index===0?t('Document A'):t('Document B')}<textarea value={doc} maxLength={100000} onChange={e=>change(index,e.target.value)}/></label>
      {p.can('pdf')&&<input type="file" accept=".pdf,application/pdf" aria-label={index===0?t('Choose PDF A'):t('Choose PDF B')} onChange={e=>{const file=e.target.files?.[0];if(file)p.task(async()=>change(index,await (await import('./pdf')).readPdf(file)))}}/>}
    </div>)}
    <button className="primary" disabled={docs.some(doc=>!doc.trim())} onClick={()=>{
      const [a,b]=docs.map(doc=>new Set(doc.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)))
      const onlyA=[...a].filter(line=>!b.has(line)),onlyB=[...b].filter(line=>!a.has(line)),common=[...a].filter(line=>b.has(line))
      setResult(`${t('Matching lines')}: ${common.length}\n\n${t('Only in A')} (${onlyA.length})\n${onlyA.slice(0,100).join('\n')}\n\n${t('Only in B')} (${onlyB.length})\n${onlyB.slice(0,100).join('\n')}`)
    }}>{t('Compare locally')}</button>
  </Section><Result text={result} p={p}/></Pro>
}
export function Premium(p:ToolProps) {
  const t=translator(p.lang)
  const [config,setConfig]=useState<Catalog|null>(null)
  useEffect(()=>{void catalog().then(setConfig)},[])
  return <><Section title={t('Upgrade your workspace')} description={t('Pro unlocks local tools and your own AI connection. Third-party AI charges are separate.')}>
    <span className="price">₹0 <small>{t('Free')}</small></span>
    <button onClick={()=>p.go('license')}><KeyRound size={15}/>{t('Manage license')}</button>
  </Section>
  {Object.entries(localPlans).map(([id,plan])=>{
    const override=config?.pricing[id as keyof Catalog['pricing']]
    const url=override?.checkout?webUrl(override.checkout):null
    const price=(override?.amount??plan.amount)/100
    return <Section key={id} title={t(plan.name)}><span className="price">{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2,minimumFractionDigits:0}).format(price)} <small>{t(plan.term)}</small></span>
      {url?.protocol==='https:'&&!url.username&&!url.password?<a className="external-checkout" href={url.href} target="_blank" rel="noreferrer">{t('Open external checkout')} <ArrowUpRight size={15}/></a>:
        <p className="muted">{t('The publisher has not configured checkout for this plan.')}</p>}
    </Section>
  })}
  <Section description={t('After the publisher verifies a payment, import the signed license file they provide.')}><button onClick={()=>p.go('license')}>{t('Import license')}</button></Section></>
}
export function LicenseManagement(p:ToolProps) {
  const t=translator(p.lang)
  const [code,setCode]=useState('')
  const [file,setFile]=useState<File|null>(null)
  const state=p.license
  return <><Section title={t('License status')} description={t(licenseMessage(state.status))}>
    {state.license&&<><strong>{t(localPlans[state.license.plan].name)}</strong><p className="muted">{state.license.expiresAt===null?t('Lifetime license'):`${t('Expires')} ${new Date(state.license.expiresAt).toLocaleString()}`}</p><small>{t('Licensed tools')}: {state.license.features.join(', ')}</small></>}
    <input type="file" accept=".json,application/json" aria-label={t('Choose license file')} onChange={event=>setFile(event.target.files?.[0]??null)}/>
    <div className="row"><button className="primary" disabled={!file||p.busy} onClick={()=>file&&p.task(async()=>{await importLicense(file);await p.refreshLicense();p.toast('License verified and activated.');setFile(null)})}>{t('Import license')}</button>
      {state.license&&<button onClick={()=>p.task(async()=>{const {licenseEnvelope}=await chrome.storage.local.get('licenseEnvelope');download('webfreedom-license.json',JSON.stringify(licenseEnvelope,null,2),'application/json')})}>{t('Export license')}</button>}
      {state.status!=='unconfigured'&&state.status!=='free'&&<button className="danger" onClick={()=>p.task(async()=>{await chrome.storage.local.remove('licenseEnvelope');await p.refreshLicense()})}>{t('Remove license')}</button>}</div>
  </Section>
  <Section title={t('Installation code')} description={t('Share this random code with the publisher only if they ask to bind the license to this installation.')}>
    {code?<div className="row"><code>{code}</code><Copy text={code} p={p}/></div>:<button onClick={()=>p.task(async()=>setCode(await deviceCode()))}>{t('Show installation code')}</button>}
  </Section></>
}

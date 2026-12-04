import {createRoot} from 'react-dom/client'
import {lazy,Suspense,useCallback,useEffect,useRef,useState,type ReactNode} from 'react'
import {Activity as Pulse, ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clipboard, Clock3, Code2, Command, Compass, FileText, Flashlight, Globe2, House, Languages, LayoutGrid, LockKeyhole, Menu, Pin, ScanLine, Search, Settings2, ShieldCheck, Sparkles, UserRound, X, Zap, type LucideIcon} from 'lucide-react'
import {apiBase,background,download,firebaseKey,pageMessage,request,type Entitlement,type Identity,type PublicConfig,type ToolProps} from './client'
import {clearLibrary,entries,remove,save} from './data'
import {blankSite,blocked,defaults,getSettings,normalDomains,pageFeatures,plainUrl,sitePermission,webUrl,type Feature,type Item,type PageData,type Settings,type Site} from './model'
import {translator} from './i18n'
import {Section,Toggle} from './ui'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/plus-jakarta-sans/latin-600.css'
import '@fontsource/plus-jakarta-sans/latin-700.css'
import '@fontsource/plus-jakarta-sans/latin-800.css'
import './style.css'

const lazyTool = (key:keyof typeof import('./tools')) => lazy(()=>import('./tools').then(module=>({default:module[key]})))
const panels = {
  notes:lazyTool('Notes'),clipboard:lazyTool('Clipboard'),focus:lazyTool('Focus'),developer:lazyTool('Developer'),research:lazyTool('Research'),
  cards:lazyTool('Flashcards'),activity:lazyTool('Activity'),assistant:lazyTool('Assistant'),ocr:lazyTool('Scanner'),translation:lazyTool('Assistant'),
  account:lazyTool('Account'),premium:lazyTool('Premium'),feedback:lazyTool('Feedback'),
}
const tools:Record<string,{name:string;description:string;icon:LucideIcon;color:string;pro?:boolean}> = {
  unlock:{name:'Page Unlock',description:'Restore browser controls',icon:LockKeyhole,color:'mint'},
  reading:{name:'Reading Tools',description:'Read without distractions',icon:BookOpen,color:'lavender'},
  notes:{name:'Notes & Clipper',description:'Capture ideas and articles',icon:FileText,color:'peach'},
  focus:{name:'Focus Timer',description:'Make time for deep work',icon:Clock3,color:'blue'},
  developer:{name:'Developer Tools',description:'Format, test, and inspect',icon:Code2,color:'blue'},
  assistant:{name:'AI Assistant',description:'Summarize and explore',icon:Sparkles,color:'gold',pro:true},
  ocr:{name:'OCR Scanner',description:'Extract text from images',icon:ScanLine,color:'mint',pro:true},
  clipboard:{name:'Clipboard',description:'Save and reuse copied text',icon:Clipboard,color:'peach'},
  translation:{name:'Translation',description:'Translate between languages',icon:Languages,color:'lavender',pro:true},
  research:{name:'Research',description:'Citations, bookmarks and sessions',icon:Compass,color:'blue',pro:true},
  cards:{name:'Flashcards',description:'Review with spaced repetition',icon:Flashlight,color:'gold',pro:true},
  website:{name:'Website Settings',description:'Manage per-site permissions',icon:Globe2,color:'mint'},
  activity:{name:'Activity History',description:'Review recent work',icon:Pulse,color:'blue'},
  premium:{name:'Pro & Referrals',description:'Plans, credits and rewards',icon:Sparkles,color:'gold'},
  account:{name:'Account',description:'Sign-in, billing and sync',icon:UserRound,color:'lavender'},
  settings:{name:'Settings',description:'Appearance, language and privacy',icon:Settings2,color:'mint'},
  feedback:{name:'What’s New & Feedback',description:'Updates and support',icon:CircleHelp,color:'blue'},
}
const featureNames:Record<Feature,[string,string]> = {
  menu:['Right-click menu','Restore the browser’s context menu.'], select:['Text selection','Enable page selection and drag highlighting.'],
  copy:['Copy and cut','Restore native copy and cut commands.'],paste:['Paste','Restore native paste commands.'],
  all:['Select all shortcut','Use Ctrl/⌘ + A to select the main content.'],clipboardKeys:['Clipboard shortcut','Use Ctrl/⌘ + Shift + C to copy selected text.'],
  reader:['Reading mode','Show a distraction-free view of the article.'],dyslexia:['Dyslexia-friendly view','Increase spacing and apply a soft background tint.'],
  dark:['Page dark mode','Apply a dark color filter to the current site.'],
}

function App() {
  const [settings,setSettings] = useState(defaults)
  const [tab,setTab] = useState<chrome.tabs.Tab|null>(null)
  const [granted,setGranted] = useState(false)
  const [view,setView] = useState('home')
  const [overlay,setOverlay] = useState<'palette'|'menu'|'pins'|null>(null)
  const [query,setQuery] = useState('')
  const [activeResult,setActiveResult] = useState(0)
  const [prefQuery,setPrefQuery] = useState('')
  const [preset,setPreset] = useState('')
  const [blocklist,setBlocklist] = useState('')
  const [toast,setToast] = useState('')
  const toastTimer=useRef(0)
  const [busy,setBusy] = useState(false)
  const busyRef=useRef(false)
  const [rows,setRows] = useState<Item[]>([])
  const [identity,setIdentity] = useState<Identity|null>(null)
  const [ent,setEnt] = useState<Entitlement|null>(null)
  const [config,setConfig] = useState<PublicConfig|null>(null)
  const [dark,setDark] = useState(false)
  const [timer,setTimer] = useState(false)
  const main=useRef<HTMLElement>(null)
  const focusBeforeOverlay=useRef<HTMLElement|null>(null)
  const modal=useRef<HTMLDialogElement>(null)
  const url=webUrl(tab?.url)
  const host=url?.hostname ?? ''
  const t=translator(settings.lang)
  const unsafe=!url || blocked(url.href,[...settings.blocklist,...settings.managedBlocklist])
  const site = {...blankSite,...settings.sites[host]}
  const premium=ent?.premium === true && (!ent.until || ent.until>Date.now())
  const notify = useCallback((msg:string)=>{
    setToast(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current=window.setTimeout(()=>setToast(''),4400)
  },[])
  const update = useCallback((patch:Partial<Settings>)=>background({type:'SETTINGS',patch}),[])
  const refreshRows = useCallback(async()=>setRows(await entries()),[])
  const refreshTab = useCallback(async()=>{
    const [active] = await chrome.tabs.query({active:true,currentWindow:true})
    setTab(active ?? null)
    const target = webUrl(active?.url)
    setGranted(target ? await chrome.permissions.contains({origins:[sitePermission(target)]}) : false)
  },[])
  const refreshEnt = useCallback(async()=>{
    if (!identity?.verified || !apiBase) {setEnt(null);return}
    setEnt(await request<Entitlement>('/me',undefined,identity))
  },[identity])
  useEffect(()=>{
    void getSettings().then(s=>{setSettings(s);setBlocklist(s.blocklist.join('\n'))})
    void refreshRows()
    void refreshTab()
    void chrome.storage.local.get('timer').then(x=>setTimer(!!x.timer))
    let disconnect:(()=>void)|undefined
    let disposed=false
    if (firebaseKey) void import('./firebase').then(auth=>{if(!disposed) disconnect=auth.watch(setIdentity)}).catch(()=>notify('Account service could not initialize.'))
    if (apiBase) void request<PublicConfig>('/config').then(data=>{setConfig(data);void update({managedBlocklist:data.blocklist}).catch(()=>{})}).catch(()=>{})
    void chrome.storage.session.get('paletteRequested').then(async data=>{if(data.paletteRequested){setOverlay('palette');await chrome.storage.session.remove('paletteRequested')}})
    const changed=(changes:Record<string,chrome.storage.StorageChange>,area:string)=>{
      if(area==='local' && changes.settings) setSettings({...defaults,...(changes.settings.newValue as Partial<Settings> | undefined)})
      if(area==='local' && changes.timer) {setTimer(!!changes.timer.newValue);void refreshRows()}
      if(area==='session' && changes.paletteRequested?.newValue) {setOverlay('palette');void chrome.storage.session.remove('paletteRequested')}
    }
    const tabChange=()=>{void refreshTab()}
    chrome.storage.onChanged.addListener(changed)
    chrome.tabs.onActivated.addListener(tabChange)
    chrome.tabs.onUpdated.addListener(tabChange)
    chrome.permissions.onAdded.addListener(tabChange);chrome.permissions.onRemoved.addListener(tabChange)
    return ()=>{disposed=true;disconnect?.();chrome.storage.onChanged.removeListener(changed);chrome.tabs.onActivated.removeListener(tabChange);chrome.tabs.onUpdated.removeListener(tabChange);chrome.permissions.onAdded.removeListener(tabChange);chrome.permissions.onRemoved.removeListener(tabChange)}
  },[notify,refreshRows,refreshTab,update])
  useEffect(()=>{
    setEnt(null)
    void refreshEnt().catch(()=>{})
    const timer=window.setInterval(()=>{void refreshEnt().catch(()=>{})},60_000)
    const focus=()=>{void refreshEnt().catch(()=>{})}
    window.addEventListener('focus',focus)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',focus)}
  },[refreshEnt])
  useEffect(()=>{
    const media=matchMedia('(prefers-color-scheme: dark)')
    const apply=()=>setDark(settings.theme==='dark' || (settings.theme==='system' && media.matches))
    apply();media.addEventListener('change',apply);return()=>media.removeEventListener('change',apply)
  },[settings.theme])
  useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';document.documentElement.lang=settings.lang},[dark,settings.lang])
  useEffect(()=>{
    if(!granted || unsafe || !settings.on || tab?.id===undefined) return
    const texts=rows.filter(row=>row.kind==='highlight' && row.url===plainUrl(tab.url)).map(row=>row.text)
    if(texts.length) void pageMessage(tab.id,{type:'PAINT',texts}).catch(()=>{})
  },[rows,granted,unsafe,settings.on,tab?.id,tab?.url])
  useEffect(()=>{
    if (overlay && modal.current && !modal.current.open) {
      focusBeforeOverlay.current=document.activeElement as HTMLElement
      modal.current.showModal()
      if (overlay === 'palette') modal.current.querySelector('input')?.focus()
    }
    if (!overlay && modal.current?.open) {modal.current.close();focusBeforeOverlay.current?.focus()}
  },[overlay])
  function go(id:string) {setView(id);setOverlay(null);setQuery('');setActiveResult(0);requestAnimationFrame(()=>main.current?.scrollTo(0,0))}
  function task(fn:()=>Promise<unknown>) {
    if (busyRef.current) return
    busyRef.current=true;setBusy(true)
    void fn().catch(error=>notify(error instanceof Error?error.message:'Something went wrong. Try again.')).finally(()=>{busyRef.current=false;setBusy(false)})
  }
  const setPalette=()=>{setQuery('');setActiveResult(0);setOverlay('palette')}
  const results=Object.entries(tools).filter(([,meta])=>[meta.name,t(meta.name),meta.description].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  useEffect(()=>{
    const keyboard=(event:KeyboardEvent)=>{
      const combo=[event.ctrlKey||event.metaKey?'Ctrl':null,event.shiftKey?'Shift':null,event.altKey?'Alt':null,event.key.length===1?event.key.toUpperCase():event.key].filter(Boolean).join('+')
      const id=Object.keys(settings.shortcuts).find(key=>settings.shortcuts[key]===combo)
      if(!id) return
      event.preventDefault()
      if(id==='palette') {if(overlay==='palette') setOverlay(null);else setPalette()}
      else if(tools[id]) go(id)
    }
    window.addEventListener('keydown',keyboard)
    return()=>window.removeEventListener('keydown',keyboard)
  },[overlay,settings.shortcuts])
  async function grant() {
    if (!url || unsafe) throw new Error('Page tools are unavailable for this website.')
    if (!await chrome.permissions.request({origins:[sitePermission(url)]})) throw new Error('Site permission was declined.')
    await background({type:'REGISTER'})
    setGranted(true)
    if (tab?.id!==undefined) await pageMessage(tab.id,{type:'REFRESH'}).catch(()=>{})
    await refreshTab()
  }
  async function changeSite(patch:Partial<Site>) {
    if (unsafe || !url) throw new Error('This website is excluded from page tools.')
    if (!granted) await grant()
    await update({sites:{[host]:{...site,...patch}}})
    if (tab?.id!==undefined) await pageMessage(tab.id,{type:'REFRESH'}).catch(()=>{})
  }
  async function page<T>(message:object) {
    if (!settings.on) throw new Error('Turn on the extension to use page tools.')
    if (unsafe || tab?.id===undefined) throw new Error('Page tools are unavailable on this tab.')
    if (!granted) throw new Error('Allow site access before using this tool.')
    return pageMessage<T>(tab.id,message)
  }
  const p:ToolProps = {busy,premium,lang:settings.lang,identity,ent,config,api:async <T,>(route:string,init?:RequestInit)=>request<T>(route,init,identity),
    go,toast:notify,task,extract:()=>page<PageData>({type:'EXTRACT'}),page,rows,host,tab,
    save:async(row)=>{
      const cap = row.kind==='clipboard' ? undefined : premium ? undefined : ['note','clip','highlight'].includes(row.kind) ? {kinds:['note','clip','highlight'] as Item['kind'][],count:10} : undefined
      if (row.kind==='clipboard') {
        const history=(await entries()).filter(x=>x.kind==='clipboard')
        for (const old of history.slice((premium?500:5)-1)) await remove(old)
      }
      await save(row,cap); await refreshRows()
    },
    remove:async(row)=>{await remove(row);await refreshRows()},
  }
  const extra = {onIdentity:setIdentity,onEnt:refreshEnt,afterRestore:refreshRows,lang:settings.lang,sync:settings.sync,setSync:(sync:boolean)=>update({sync})}
  const card = (id:string) => {
    const meta=tools[id]
    if(!meta) return null
    const Icon=meta.icon
    return <button className="feature-card" key={id} onClick={()=>go(id)}><span className={'tool-icon '+meta.color}><Icon size={19}/></span>{meta.pro ? <span className="pro-tag">PRO</span> : <ArrowUpRight className="card-arrow" size={14}/>}<strong>{t(meta.name)}</strong><small>{t(meta.description)}</small></button>
  }
  function siteStatus(compact=false) {
    return <div className={'site-status'+(compact?' compact':'')}><div className="site-icon"><Globe2 size={19}/></div><div className="site-name"><strong>{host || t('Current tab')}</strong><span><i className={'status-dot '+(granted&&!unsafe&&settings.on?'live':'')}/>{t(unsafe?'Unavailable on this tab':granted?settings.on?'Active on this tab':'Off':'Site permission needed')}</span></div>
      {!unsafe && (granted ? <button className="icon-button" onClick={()=>go('website')} aria-label={t('Website Settings')}><ChevronRight size={19}/></button> : <button className="small-button" onClick={()=>task(grant)} disabled={busy}>{t('Allow site access')}</button>)}</div>
  }
  const groups = [['unlock','reading','notes','clipboard','focus','developer','assistant','ocr','translation','research','cards'],['website','activity','premium','account','settings','feedback']]
  function options(keys:Feature[]) {
    return keys.map(key=><Toggle key={key} title={t(featureNames[key][0])} description={t(featureNames[key][1])} value={site[key]} disabled={unsafe||!settings.on} onChange={()=>task(()=>changeSite({[key]:!site[key]}))}/>)
  }
  function settingsPage() {
    const show=(...labels:string[])=>!prefQuery || labels.some(label=>(label+' '+t(label)).toLowerCase().includes(prefQuery.toLowerCase()))
    return <><label className="search"><Search size={17}/><input type="search" aria-label={t('Search settings…')} placeholder={t('Search settings…')} value={prefQuery} onChange={e=>setPrefQuery(e.target.value)}/></label>
    {show('Appearance','Language','Theme','Extension enabled') && <Section title={t('Appearance')}><Toggle title={t('Extension enabled')} value={settings.on} onChange={()=>task(()=>update({on:!settings.on}))}/><label>{t('Theme')} <select aria-label={t('Theme')} value={settings.theme} onChange={e=>task(()=>update({theme:e.target.value as Settings['theme']}))}>{(['light','dark','system'] as const).map(key=><option value={key} key={key}>{t(key[0].toUpperCase()+key.slice(1))}</option>)}</select></label><label>{t('Language')} <select aria-label={t('Language')} value={settings.lang} onChange={e=>task(()=>update({lang:e.target.value as Settings['lang']}))}><option value="en">English</option><option value="hi">हिन्दी</option></select></label></Section>}
    {show('Keyboard shortcuts','Command palette') && <Section title={t('Keyboard shortcuts')} description="Press the keys inside the field to assign a shortcut. The toolbar shortcut is configured separately in Chrome.">
      {['palette',...(premium?['notes','focus','developer','reading']:[])].map(id=><label key={id}>{id==='palette'?'Command palette':t(tools[id].name)}
        <input readOnly placeholder="Press Ctrl + key" value={settings.shortcuts[id] ?? ''} onKeyDown={event=>{
          if(event.key==='Tab'||event.key==='Escape') return
          event.preventDefault();event.stopPropagation()
          if ((event.key==='Backspace' || event.key==='Delete') && !event.ctrlKey && !event.metaKey) {const next={...settings.shortcuts};delete next[id];task(()=>update({shortcuts:next}));return}
          if(!(event.ctrlKey||event.metaKey)||event.key.length!==1)return
          const combo=['Ctrl',event.shiftKey?'Shift':'',event.altKey?'Alt':'',event.key.toUpperCase()].filter(Boolean).join('+')
          if(Object.entries(settings.shortcuts).some(([key,value])=>key!==id && value===combo)) {notify('That shortcut is already assigned.');return}
          task(()=>update({shortcuts:{...settings.shortcuts,[id]:combo}}))
        }}/></label>)}
      <button onClick={()=>task(()=>chrome.tabs.create({url:'chrome://extensions/shortcuts'}))}>Chrome shortcut settings</button>
    </Section>}
    {show('Permissions','Privacy','Delete','Export') && <Section title={t('Privacy and local data')}><div className="row"><button onClick={()=>task(async()=>{download('webfreedom-data.json',JSON.stringify({settings,items:await entries()},null,2),'application/json')})}>{t('Export local data')}</button>
      <button className="danger" onClick={()=>{if(window.confirm('Delete every item stored in this browser?'))task(async()=>{await clearLibrary();await refreshRows();notify('Local library deleted.')})}}>{t('Delete local library')}</button>
      <button onClick={()=>task(async()=>{await chrome.permissions.remove({permissions:['clipboardRead','tabs','tabGroups']});notify('Optional tool permissions removed.')})}>Revoke clipboard and tab access</button></div><p className="muted">WebFreedom Pro processes page text and clipboard contents only when you use the relevant tool. Files and screenshots used for OCR stay on this device.</p></Section>}
    </> 
  }
  function website() {
    return <>{siteStatus(true)}<Section title={t('Permissions')} description="Permissions are requested for one website at a time. Tool choices are saved for the selected site.">
      {url && granted && <button onClick={()=>task(async()=>{
        await chrome.permissions.remove({origins:[sitePermission(url)]})
        await update({sites:{[host]:blankSite}})
        if(tab?.id!==undefined) await pageMessage(tab.id,{type:'REFRESH'}).catch(()=>{})
        await refreshTab()
      })}>Revoke access to {host}</button>}
      <div className="list">{Object.entries(settings.sites).filter(([name])=>name!==host).map(([name,value])=><div className="record" key={name}><strong>{name}</strong><p>{pageFeatures.filter(key=>value[key]).map(key=>t(featureNames[key][0])).join(' · ') || 'All tools off'}</p><button onClick={()=>task(async()=>{await chrome.permissions.remove({origins:['https://'+name+'/*','http://'+name+'/*']});await update({sites:{[name]:blankSite}})})}>{t('Clear site profile and access')}</button></div>)}</div></Section>
      <Section title={t('Assessment-site blocklist')} description="Built-in and managed assessment exclusions always apply. Add additional domains below, one per line.">
        <textarea aria-label="Additional blocked domains" value={blocklist} onChange={e=>setBlocklist(e.target.value)}/><button onClick={()=>task(async()=>{const list=normalDomains(blocklist);await update({blocklist:list});setBlocklist(list.join('\n'));notify('Blocklist saved.')})}>{t('Save exclusions')}</button>
      </Section>
      {premium && <Section title={t('Workflow presets')} description="Save the current site’s tool configuration and apply it to another permitted site."><input aria-label="Preset name" value={preset} maxLength={60} placeholder="Preset name" onChange={e=>setPreset(e.target.value)}/><button disabled={!host||unsafe||!preset.trim()} onClick={()=>task(async()=>{await update({presets:[...settings.presets,{name:preset.trim(),site}]});setPreset('')})}>{t('Save current profile')}</button>
      {settings.presets.map((entry,index)=><div className="record" key={entry.name+index}><strong>{entry.name}</strong><div className="row"><button disabled={unsafe} onClick={()=>task(()=>changeSite(entry.site))}>Apply here</button><button onClick={()=>task(()=>update({presets:settings.presets.filter((_,i)=>i!==index)}))}>Delete</button></div></div>)}</Section>}
    </>
  }
  function home() {
    return <><div className="hero"><div className="hero-art" aria-hidden><i/><i/><i/><i/><span>✦</span><b>✧</b></div><div className="hero-copy"><div className="hero-kicker"><span/> {t('Your workspace')}</div><h1>{t('Make the web work for you.')}</h1><p>{t('One place to read, capture, and focus.')}</p></div></div>
      {siteStatus()}
      <div className="section-title"><div><h2>{t('My shortcuts')}</h2><p>{t('Your favorite tools, one click away.')}</p></div><button className="text-button" onClick={()=>setOverlay('pins')}><Settings2 size={15}/>{t('Manage')}</button></div>
      <div className="feature-grid">{settings.pins.map(card)}</div>
      {!settings.pins.length && <Section><p className="muted">{t('Pin a tool to see it here.')}</p><button onClick={()=>setOverlay('pins')}>{t('Manage')}</button></Section>}
      <div className="focus-banner"><span className="tool-icon mint"><Clock3 size={22}/></span><div><strong>{t('Your focus, your flow.')}</strong><small>{t(timer?'Timer running':'Set aside time for what matters.')}</small></div><button className="icon-button" aria-label={t('Start a session')} onClick={()=>go('focus')}><ArrowRight size={19}/></button></div>
      {config?.announcement && <div className="announcement"><Sparkles size={16}/>{config.announcement}</div>}
      <div className="section-title"><h2>{t('Recent activity')}</h2><button className="text-button" onClick={()=>go('activity')}>{t('View all')}<ChevronRight size={15}/></button></div>
      <Section>{rows.filter(row=>row.kind!=='clipboard').slice(0,3).map(row=><div className="record activity" key={row.id}><FileText size={17}/><div><strong>{row.title}</strong><small>{new Date(row.created).toLocaleDateString()}</small></div></div>)}{!rows.some(row=>row.kind!=='clipboard')&&<p className="muted">{t('No activity yet')}</p>}</Section>
    </>
  }
  const Panel=panels[view as keyof typeof panels]
  let body:ReactNode=null
  if(view==='home') body=home()
  else if(view==='tools') body=<><label className="search"><Search size={17}/><input aria-label={t('Find a tool…')} placeholder={t('Find a tool…')} value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="feature-grid">{results.map(([id])=>card(id))}</div></>
  else if(view==='unlock') body=<>{siteStatus(true)}<Section title={t('Restore browser controls')} description="These controls apply whenever you visit this permitted site.">
    <button className="primary" disabled={busy||unsafe||!settings.on} onClick={()=>task(async()=>{await changeSite({menu:true,select:true,copy:true,paste:true});notify('Page unlock is on for this site.')})}><Zap size={16}/>{t('Unlock Page')}</button>
    {options(['menu','select','copy','paste','all','clipboardKeys'])}
    <button disabled={unsafe||!granted||!settings.on} onClick={()=>task(()=>page({type:'SELECT_ALL'}))}>{t('Select all page text')}</button></Section><p className="limitation"><ShieldCheck size={17}/> Page Unlock works on permitted websites with ordinary HTML text. Chrome internal pages, the Web Store, the built-in PDF viewer, canvas text, paywalls, DRM and assessment sites are excluded or unsupported.</p></>
  else if(view==='reading') body=<>{siteStatus(true)}<Section title={t('Distraction-free reading')}>{options(['reader','dyslexia','dark'])}
    <label>{t('Line spacing')} <input type="range" min="1.3" max="2.8" step=".1" value={settings.spacing} onChange={e=>void update({spacing:Number(e.target.value)})}/></label><label className="inline">{t('Color overlay')} <input type="color" value={settings.overlay} onChange={e=>void update({overlay:e.target.value})}/></label></Section></>
  else if(view==='settings') body=settingsPage()
  else if(view==='website') body=website()
  else if(Panel) body=<Suspense fallback={<div className="skeleton" role="status">{t('Preparing…')}</div>}><Panel key={view} {...p} {...extra} translation={view==='translation'}/></Suspense>

  const viewName=view==='tools'?'All tools':tools[view]?.name ?? 'Home'
  return <div className="app">
    <header className="topbar"><button className="brand" onClick={()=>go('home')} aria-label="WebFreedom Pro home"><span className="brand-icon"><Zap size={21} fill="currentColor"/></span><span><strong>WebFreedom<span> Pro</span></strong><small>{t('Web productivity assistant')}</small></span></button>
      <div className="top-actions"><button className="icon-button search-button" aria-label={t('Search')} title={t('Search')+' · '+(settings.shortcuts.palette??'')} onClick={setPalette}><Search size={19}/></button><button className="icon-button" aria-label={t('Open menu')} onClick={()=>{setQuery('');setOverlay('menu')}}><Menu size={21}/></button></div></header>
    <div className="contextbar"><div><span className="context-icon"><LayoutGrid size={13}/></span>{t('Workspace')}<ChevronRight size={12}/><strong>{t(view==='home'?'Overview':viewName)}</strong></div><button className={'power '+(settings.on?'enabled':'')} aria-pressed={settings.on} aria-label={t('Extension enabled')} onClick={()=>task(()=>update({on:!settings.on}))}><i/>{t(settings.on?'On':'Off')}</button></div>
    <main ref={main} className={view==='home'?'main home':'main'}>
      {view!=='home' && <div className="view-heading"><button className="icon-button" onClick={()=>go('home')} aria-label={t('Home')}><ChevronLeft size={19}/></button><h1>{t(viewName)}</h1></div>}
      {!settings.welcomed && view!=='home' && <div className="welcome"><ShieldCheck size={18}/><div><strong>{t('Set up your workspace')}</strong><p>{t('Open a web page, then allow site access to enable page tools. Your settings and notes are saved in this browser.')}</p></div><button className="icon-button" onClick={()=>task(()=>update({welcomed:true}))} aria-label={t('Close')}><X size={17}/></button></div>}
      {body}
    </main>
    <nav className="bottom" aria-label={t('Workspace navigation')}>
      {([['home','Home',House],['tools','Tools',LayoutGrid],['activity','Activity',Pulse],['settings','Settings',Settings2]] as const).map(([id,label,Icon])=><button key={id} aria-current={view===id?'page':undefined} onClick={()=>go(id)}><Icon size={19}/><span>{t(label)}</span></button>)}
      <button className="upgrade-nav" aria-current={view==='premium'?'page':undefined} onClick={()=>go('premium')}><Sparkles size={18}/><span>{t('Upgrade')}</span></button>
    </nav>
    {toast && <div className="toast" role="status"><span>{toast}</span><button onClick={()=>setToast('')} aria-label={t('Close')}><X size={16}/></button></div>}
    {busy && <div className="loading-bar" role="status" aria-label={t('Preparing…')}/>}
    <dialog ref={modal} className="modal" onCancel={()=>setOverlay(null)} aria-label={overlay==='pins'?t('My shortcuts'):t('Find a tool…')}>
    {overlay && <><div className="modal-head"><div>{overlay==='palette'?<Command size={20}/>:overlay==='pins'?<Pin size={19}/>:<Menu size={20}/>}<strong>{t(overlay==='palette'?'Find a tool…':overlay==='pins'?'My shortcuts':'All tools')}</strong></div><button className="icon-button" onClick={()=>setOverlay(null)} aria-label={t('Close')}><X size={19}/></button></div>
      {overlay==='palette' && <label className="search"><Search size={17}/><input autoFocus aria-label={t('Find a tool…')} placeholder={t('Find a tool…')} value={query} onChange={e=>{setQuery(e.target.value);setActiveResult(0)}} onKeyDown={e=>{
        if(e.key==='ArrowDown'){e.preventDefault();setActiveResult(i=>Math.min(results.length-1,i+1))}
        if(e.key==='ArrowUp'){e.preventDefault();setActiveResult(i=>Math.max(0,i-1))}
        if(e.key==='Enter' && results[activeResult]) go(results[activeResult][0])
      }}/></label>}
      {overlay==='pins' ? <>
        {[...settings.pins,...groups[0].filter(id=>!settings.pins.includes(id))].filter(id=>tools[id]).map((id,index)=>{
          const pinned=settings.pins.includes(id)
          const Icon=tools[id].icon
          const move = (direction:number)=>task(async()=>{const next=[...settings.pins];const other=next[index+direction];next[index+direction]=id;next[index]=other;await update({pins:next})})
          return <div className="pin-row" key={id}><Icon size={17}/><span>{t(tools[id].name)}</span><button className="icon-button" disabled={!pinned || index===0} aria-label={t('Move up')+' '+t(tools[id].name)} onClick={()=>move(-1)}><ArrowUp size={15}/></button><button className="icon-button" disabled={!pinned || index>=settings.pins.length-1} aria-label={t('Move down')+' '+t(tools[id].name)} onClick={()=>move(1)}><ArrowDown size={15}/></button><button className="icon-button" aria-pressed={pinned} aria-label={t(pinned?'Unpin':'Pin')+' '+t(tools[id].name)} onClick={()=>task(()=>update({pins:pinned?settings.pins.filter(x=>x!==id):[...settings.pins,id]}))}>{pinned?<Check size={17}/>:<Pin size={16}/>}</button></div>
        })}
        <button className="primary" onClick={()=>setOverlay(null)}>{t('Done')}</button>
      </> : (overlay==='menu'?groups.flat().map(id=>[id,tools[id]] as const):results).map(([id,meta],index)=><button className={'menu-row '+(overlay==='palette' && activeResult===index?'selected':'')} key={id} onClick={()=>go(id)}><span className={'tool-icon '+meta.color}><meta.icon size={17}/></span><span><strong>{t(meta.name)}</strong><small>{t(meta.description)}</small></span><ChevronDown size={15}/></button>)}
      {overlay==='palette' && !results.length && <p className="muted">No matching tools.</p>}
    </>}</dialog>
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>)

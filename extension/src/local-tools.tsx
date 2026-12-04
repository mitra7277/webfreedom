import {useEffect,useState} from 'react'
import {BookOpen, ClipboardPaste, Clock3, CirclePlay, FileText, Plus, Search, Volume2} from 'lucide-react'
import {background,download,type ToolProps} from './client'
import {item,plainUrl,webUrl,type Item,type Timer} from './model'
import {Copy,Pro,Result,Section} from './ui'
import {localGet,localSet} from './data'
import {translator} from './i18n'

export function Notes(p:ToolProps) {
  const t = translator(p.lang)
  const [title,setTitle] = useState('')
  const [text,setText] = useState('')
  const [edit,setEdit] = useState<Item|null>(null)
  const [query,setQuery] = useState('')
  const [selection,setSelection] = useState('')
  const [printing,setPrinting] = useState(false)
  const [draftReady,setDraftReady]=useState(false)
  useEffect(()=>{
    let mounted=true
    void localGet<{title:string;text:string}>('note-draft').then(draft=>{
      if(!mounted)return
      if(draft){setTitle(draft.title);setText(draft.text)}
      setDraftReady(true)
    }).catch(()=>{if(mounted)setDraftReady(true)})
    return()=>{mounted=false;speechSynthesis.cancel()}
  },[])
  const draft=(nextTitle:string,nextText:string)=>{
    if(!edit)void localSet('note-draft',{title:nextTitle,text:nextText}).catch(()=>p.toast('Draft could not be saved.'))
  }
  const notes = p.rows.filter(row=>['note','clip','highlight'].includes(row.kind))
  const filtered = notes.filter(row=>(row.title+' '+(p.can('search') ? row.text+' '+row.url+' '+row.tags?.join(' ') : '')).toLowerCase().includes(query.toLowerCase()))
  const note = async () => {
    if (!text.trim()) throw new Error('Write a note first.')
    await p.save(edit ? {...edit,title:title.trim() || 'Untitled note',text,updated:Date.now()} : item('note',title.trim() || 'Untitled note',text))
    if(!edit)await localSet('note-draft',{title:'',text:''})
    setEdit(null); setTitle(''); setText(''); p.toast('Note saved.')
  }
  const clip = (kind:'clip'|'highlight', article = false) => p.task(async()=>{
    const data = await p.extract()
    const content = article ? data.text : data.selected
    if (!content) throw new Error(article ? 'No readable article was found.' : 'Select text on the page first.')
    if (kind === 'highlight' && content.length > 2000) throw new Error('Highlight up to 2,000 characters at a time.')
    await p.save(item(kind,data.title || 'Web clip',content,{url:data.url}))
    if (kind === 'highlight') {
      await p.page({type:'PAINT',texts:[content,...notes.filter(x=>x.kind==='highlight' && x.url===data.url).map(x=>x.text)]})
    }
    p.toast(kind === 'highlight' ? 'Highlight saved.' : 'Clip saved.')
  })
  const speak=(text:string)=>{
    const language=p.lang==='hi'?'hi':'en'
    const voices=speechSynthesis.getVoices().filter(voice=>voice.localService)
    const voice=voices.find(voice=>voice.lang.toLowerCase().startsWith(language))??voices[0]
    if(!voice){p.toast('Install a local system voice or wait for Chrome to load voices.');return}
    speechSynthesis.cancel()
    const utterance=new SpeechSynthesisUtterance(text)
    utterance.voice=voice;utterance.lang=voice.lang;speechSynthesis.speak(utterance)
  }
  const csvCell=(value:string)=>'"'+(/^[=+\-@\t\r]/.test(value)?"'":'')+value.replaceAll('"','""')+'"'
  const csv=()=>[['title','kind','source','text'],...notes.map(row=>[row.title,row.kind,row.url??'',row.text])].map(row=>row.map(csvCell).join(',')).join('\r\n')
  const format = (markdown:boolean) => notes.map(row=>`${markdown?'## ':''}${row.title}\n\n${row.text}${row.url?'\n\n'+row.url:''}`).join('\n\n---\n\n')
  return <>
    <Section title={edit ? t('Edit') : t('Quick note')} description={p.can('notes') ? undefined : `${notes.length} of 10 free notes and clips`}>
      <input aria-label={t('Title')} placeholder={t('Title')} value={title} disabled={!draftReady} onChange={e=>{setTitle(e.target.value);draft(e.target.value,text)}} maxLength={300}/>
      <textarea aria-label={t('Write a note…')} placeholder={t('Write a note…')} value={text} disabled={!draftReady} onChange={e=>{setText(e.target.value);draft(title,e.target.value)}} maxLength={75000}/>
      <div className="row"><button className="primary" onClick={()=>p.task(note)} disabled={p.busy || !text.trim()}><Plus size={15}/>{t('Save note')}</button>
      {edit && <button onClick={()=>{setEdit(null);setText('');setTitle('')}}>{t('Cancel')}</button>}
      </div>
    </Section>
    <Section title={t('Web clipper')}>
      <div className="row"><button onClick={()=>clip('clip')} disabled={p.busy}>{t('Clip selection')}</button><button onClick={()=>clip('clip',true)} disabled={p.busy}>{t('Clip article')}</button><button onClick={()=>clip('highlight')} disabled={p.busy}>{t('Highlight selection')}</button>
      <button disabled={p.busy} onClick={()=>p.task(async()=>{const data=await p.extract();setSelection(data.selected || data.text)})}>{t('Extract text')}</button></div>
      {selection && <><pre className="output">{selection}</pre><Copy p={p} text={selection}/></>}
    </Section>
    <Section title={t('Saved notes')}>
      <label className="search"><Search size={15}/><input aria-label={t('Search library…')} placeholder={t('Search library…')} value={query} onChange={e=>setQuery(e.target.value)}/></label>
      {p.can('exports') && <div className="row"><button onClick={()=>download('webfreedom-notes.csv',csv(),'text/csv')}>CSV</button><button onClick={()=>download('webfreedom-notes.txt',format(false))}>TXT</button><button onClick={()=>download('webfreedom-notes.md',format(true),'text/markdown')}>Markdown</button><button onClick={()=>{setPrinting(true);setTimeout(()=>{window.print();setPrinting(false)},50)}}>Print / Save PDF</button></div>}
      {!filtered.length && <p className="muted">No matching notes.</p>}
      {filtered.map(row=><article className="record" key={row.id}><strong>{row.title}</strong><p className="preserve">{row.text}</p>{row.url && webUrl(row.url) && <a href={row.url} target="_blank" rel="noreferrer">{new URL(row.url).hostname}</a>}
      <div className="row"><button onClick={()=>{setEdit(row);setTitle(row.title);setText(row.text);document.querySelector('main')?.scrollTo(0,0)}}>{t('Edit')}</button><button onClick={()=>p.task(async()=>{await p.remove(row);if(row.kind==='highlight' && row.url===plainUrl(p.tab?.url)) await p.page({type:'PAINT',texts:notes.filter(x=>x.id!==row.id && x.kind==='highlight' && x.url===row.url).map(x=>x.text)})})}>{t('Delete')}</button>
      {p.can('speech') && <button onClick={()=>speak(row.text)}><Volume2 size={15}/>{t('Read aloud')}</button>}
      {p.can('speech') && <button onClick={()=>speechSynthesis.cancel()}>{t('Stop speech')}</button>}</div></article>)}
    </Section>
    {printing && <article className="print-sheet"><h1>WebFreedom Pro notes</h1>{format(false)}</article>}
  </>
}

export function Clipboard(p:ToolProps) {
  const t=translator(p.lang)
  const [text,setText] = useState('')
  const [search,setSearch] = useState('')
  const history = p.rows.filter(row=>row.kind==='clipboard').slice(0,p.can('clipboard')?500:5)
  const add = async (value:string) => {
    if (!value.trim()) throw new Error('The clipboard is empty.')
    if (value.length > 75000) throw new Error('Clipboard entries can contain up to 75,000 characters.')
    await p.save(item('clipboard','Clipboard entry',value))
    p.toast('Saved to clipboard history.')
  }
  return <><Section title={t('Capture clipboard')} description="Read the clipboard only when you click. Save text you intend to keep on this device.">
    <textarea aria-label="Clipboard entry" value={text} onChange={e=>setText(e.target.value)} placeholder="Paste or type text here." maxLength={75000}/>
    <div className="row"><button onClick={()=>p.task(async()=>{if(!await chrome.permissions.request({permissions:['clipboardRead']})) throw new Error('Clipboard access was declined.');setText(await navigator.clipboard.readText())})}><ClipboardPaste size={16}/> Read clipboard</button><button className="primary" onClick={()=>p.task(()=>add(text))}>{t('Save entry')}</button></div>
  </Section><Section title={t('Clipboard history')} description={p.can('clipboard')?'Latest 500 entries':'Latest 5 entries'}>
    {p.can('clipboard') && <input type="search" placeholder="Search clipboard history…" aria-label="Search clipboard history" value={search} onChange={e=>setSearch(e.target.value)}/>}
    {!history.length && <p className="muted">No saved clipboard entries.</p>}
    {history.filter(row=>row.text.toLowerCase().includes(search.toLowerCase())).map(row=><article className="record" key={row.id}><p className="preserve">{row.text}</p><div className="row"><Copy p={p} text={row.text}/><button onClick={()=>p.task(()=>p.remove(row))}>Delete</button></div></article>)}
  </Section></>
}

export function Focus(p:ToolProps) {
  const t = translator(p.lang)
  const [duration,setDuration] = useState(25)
  const [mode,setMode] = useState<Timer['mode']>('focus')
  const [timer,setTimer] = useState<Timer|null>(null)
  const [now,setNow] = useState(Date.now())
  useEffect(()=>{
    void chrome.storage.local.get('timer').then(data=>setTimer((data.timer as Timer | undefined) ?? null))
    const changed = (c:Record<string,chrome.storage.StorageChange>,a:string) => {if(a==='local' && c.timer) setTimer((c.timer.newValue as Timer | undefined) ?? null)}
    chrome.storage.onChanged.addListener(changed)
    const tick = window.setInterval(()=>setNow(Date.now()),1000)
    return ()=>{clearInterval(tick);chrome.storage.onChanged.removeListener(changed)}
  },[])
  const seconds = timer ? Math.max(0,Math.ceil((timer.ends-now)/1000)) : duration*60
  const formatted = `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`
  const sessions = p.rows.filter(x=>x.kind==='focus')
  const minutes = sessions.reduce((sum,x)=>sum+Number(x.text),0)
  return <><Section><div className="timer"><div className="tool-icon mint"><Clock3 size={23}/></div><div className="timer-clock" aria-label="Time remaining">{formatted}</div><p className="muted">{t((timer?.mode ?? mode)==='focus'?'Focus':'Break')}</p>
      {timer ? <button onClick={()=>p.task(()=>background({type:'STOP_TIMER'}))}>{t('Stop timer')}</button> : <button className="primary" onClick={()=>p.task(()=>background({type:'START_TIMER',mode,duration}))}><CirclePlay size={17}/>{t('Start timer')}</button>}</div>
    {!timer && <div className="row"><label>{t('Focus')} / {t('Break')} <select value={mode} onChange={e=>{const next=e.target.value as Timer['mode'];setMode(next);setDuration(next==='focus'?25:5)}}><option value="focus">{t('Focus')}</option><option value="break">{t('Break')}</option></select></label>
      <label>{t('Minutes')} <input type="number" value={duration} min={1} max={90} onChange={e=>setDuration(Number(e.target.value))}/></label></div>}</Section>
    <Section title={t('Focus activity')}><div className="metrics"><div><strong>{sessions.length}</strong><span>{t('Sessions')}</span></div><div><strong>{minutes}</strong><span>Minutes</span></div></div>
    {p.can('stats') && <div className="week" aria-label="Focus minutes over the last seven days">{Array.from({length:7},(_,i)=>{const day=new Date();day.setDate(day.getDate()+i-6);const total=sessions.filter(row=>new Date(row.created).toDateString()===day.toDateString()).reduce((sum,row)=>sum+Number(row.text),0);return <div key={i}><strong>{total}</strong><i style={{height:Math.min(120,8+total)+'px'}}/><small>{day.toLocaleDateString(undefined,{weekday:'short'})}</small></div>})}</div>}</Section></>
}

export function Developer(p:ToolProps) {
  const t=translator(p.lang)
  const [tab,setTab] = useState('JSON')
  const [input,setInput] = useState('')
  const [pattern,setPattern] = useState('')
  const [flags,setFlags] = useState('gi')
  const [out,setOut] = useState('')
  const [color,setColor] = useState('#1c745a')
  const [title,setTitle] = useState('')
  const [language,setLanguage] = useState('Git')
  function regex() {
    return new Promise<void>((resolve,reject)=>{
      const worker = new Worker(chrome.runtime.getURL('regex.worker.js'),{type:'module'})
      const timeout = setTimeout(()=>{worker.terminate();reject(new Error('Pattern took too long. Try a smaller input or simpler expression.'))},800)
      const close = () => {clearTimeout(timeout);worker.terminate()}
      worker.onmessage = e => {close();if(e.data.error) reject(new Error(e.data.error));else {setOut(e.data.count ? `${e.data.count} matches (up to 100)\n${e.data.value}` : 'No matches.');resolve()}}
      worker.onerror = () => {close();reject(new Error('Regex worker could not run.'))}
      worker.postMessage({pattern,flags,text:input})
    })
  }
  const cheats:Record<string,string> = {
    Git:'git status\ngit switch -c feature/topic\ngit add -p\ngit commit -m "Describe the change"\ngit log --oneline --graph',
    Python:'python -m venv .venv\npython -m pip install -r requirements.txt\npython -m unittest discover\nfor index, value in enumerate(items):\n    print(index, value)',
    SQL:'SELECT category, COUNT(*) AS total\nFROM records\nWHERE active = TRUE\nGROUP BY category\nORDER BY total DESC;',
    JavaScript:'const names = users.map(({name}) => name);\nconst matches = items.filter(item => item.active);\nconst unique = [...new Set(names)];',
  }
  function highlight(code:string) {
    return code.split(/("[^"\n]*"|'[^'\n]*'|\b(?:const|let|function|return|SELECT|FROM|WHERE|def|for|in|class|async|await)\b|\b\d+(?:\.\d+)?\b)/g).map((part,index)=>index%2 ? <span className="syntax" key={index}>{part}</span> : part)
  }
  const rgb = color.match(/\w\w/g)?.map(x=>parseInt(x,16)).join(', ')
  return <><div className="segment" aria-label="Developer tools">{['JSON','Regex','Color','Text','Snippets','Cheat sheet'].map(label=><button key={label} aria-pressed={tab===label} onClick={()=>{setTab(label);setOut('')}}>{label}</button>)}</div>
  {tab==='JSON' && <Section title={t('JSON formatter')}><textarea aria-label="JSON input" value={input} maxLength={100000} onChange={e=>setInput(e.target.value)}/><div className="row">
    <button className="primary" onClick={()=>p.task(async()=>setOut(JSON.stringify(JSON.parse(input),null,2)))}>{t('Format JSON')}</button><button onClick={()=>p.task(async()=>setOut(JSON.stringify(JSON.parse(input))))}>{t('Minify')}</button></div></Section>}
  {tab==='Regex' && <Section title={t('Regex tester')}><input aria-label="Regex pattern" placeholder="Pattern" value={pattern} maxLength={1500} onChange={e=>setPattern(e.target.value)}/><input aria-label="Regex flags" placeholder="Flags" value={flags} maxLength={8} onChange={e=>setFlags(e.target.value)}/><textarea aria-label="Test text" value={input} maxLength={40000} onChange={e=>setInput(e.target.value)}/><button className="primary" disabled={p.busy} onClick={()=>p.task(regex)}>{t('Find matches')}</button></Section>}
  {tab==='Color' && <Section title={t('Color picker')}><input type="color" aria-label="Pick color" value={color} onChange={e=>setColor(e.target.value)}/><div className="row"><code>{color}</code><code>rgb({rgb})</code><Copy text={color} p={p}/></div></Section>}
  {tab==='Text' && <Section title={t('Text utilities')}><textarea aria-label={t('Text input')} value={input} maxLength={100000} onChange={e=>setInput(e.target.value)}/><div className="row">
    <button onClick={()=>setOut(input.trim().replace(/ +/g,' '))}>{t('Trim whitespace')}</button>
    <button onClick={()=>setOut(input.toUpperCase())}>{t('Uppercase')}</button>
    <button onClick={()=>setOut(input.toLowerCase())}>{t('Lowercase')}</button>
    <button onClick={()=>setOut([...new Set(input.split(/\r?\n/))].join('\n'))}>{t('Deduplicate lines')}</button>
    <button onClick={()=>setOut(`${input.trim().split(/\s+/).filter(Boolean).length} words, ${[...input].length} characters`)}>{t('Count words')}</button>
  </div></Section>}
  {tab==='Snippets' && <Pro p={p} feature="snippets"><Section title={t('Code snippets')}><input aria-label="Snippet title" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Snippet title"/><textarea aria-label="Source code" maxLength={75000} value={input} onChange={e=>setInput(e.target.value)}/><button disabled={!input.trim()} onClick={()=>p.task(async()=>{await p.save(item('snippet',title||'Code snippet',input));setInput('');setTitle('')})}>Save snippet</button>
    {p.rows.filter(row=>row.kind==='snippet').map(row=><article className="record" key={row.id}><strong>{row.title}</strong><pre className="output">{highlight(row.text)}</pre><div className="row"><Copy text={row.text} p={p}/><button onClick={()=>p.task(()=>p.remove(row))}>Delete</button></div></article>)}</Section></Pro>}
  {tab==='Cheat sheet' && <Pro p={p} feature="coding"><Section title={t('Developer cheat sheet')}><label>Language <select value={language} onChange={e=>setLanguage(e.target.value)}>{Object.keys(cheats).map(key=><option key={key}>{key}</option>)}</select></label><pre className="output">{highlight(cheats[language])}</pre><Copy p={p} text={cheats[language]}/></Section></Pro>}
  <Result text={out} p={p}/></>
}

type SavedTab = {url:string; group:number; pinned:boolean}
type SavedSession = {tabs:SavedTab[]; groups:Array<{id:number;title?:string;color:chrome.tabGroups.TabGroup['color'];collapsed:boolean}>}

export function Research(p:ToolProps&{sessionsOnly?:boolean}) {
  const t=translator(p.lang)
  const [out,setOut] = useState('')
  const [style,setStyle] = useState('APA')
  const [tag,setTag] = useState(false)
  const [sessionName,setSessionName] = useState('')
  const [query,setQuery] = useState('')
  const cite = () => p.task(async()=>{
    const data = await p.extract()
    const year = data.published?.match(/^\d{4}/)?.[0]
    const site = data.site || new URL(data.url).hostname
    const date = data.published?.slice(0,10)
    const author = data.author
    if (style==='APA') setOut(`${author ? author+'. ' : ''}(${date?.replaceAll('-','/ ') || 'n.d.'}). ${data.title}. ${site}. ${data.url}`)
    else if (style==='MLA') setOut(`${author ? author+'. ' : ''}“${data.title}.” ${site}${date ? ', '+date : ''}, ${data.url}. Accessed ${new Date().toLocaleDateString('en-GB')}.`)
    else setOut(`${author ? author+'. ' : ''}“${data.title}.” ${site}. ${date || year || 'Accessed '+new Date().toLocaleDateString('en-US')}. ${data.url}.`)
  })
  const bookmark = () => p.task(async()=>{
    const data = await p.extract()
    const result = tag ? await p.ai('tags',data.title+'\n'+data.text.slice(0,6000)) : null
    await p.save(item('bookmark',data.title,'',{url:data.url,tags:result?.text.split(/[,\n]/).map(x=>x.trim()).filter(Boolean).slice(0,8).map(value=>value.slice(0,100))}))
    p.toast('Bookmark saved.')
  })
  const saveSession = () => p.task(async()=>{
    if (!await chrome.permissions.request({permissions:['tabs','tabGroups']})) throw new Error('Tab permissions were declined.')
    const tabs = (await chrome.tabs.query({currentWindow:true})).flatMap(tab=>{
      const url=plainUrl(tab.url)
      return url ? [{url,group:tab.groupId ?? -1,pinned:tab.pinned}] : []
    })
    if (!tabs.length) throw new Error('No web tabs are open in this window.')
    const all = await chrome.tabGroups.query({windowId:chrome.windows.WINDOW_ID_CURRENT})
    const groups = all.filter(group=>tabs.some(tab=>tab.group===group.id)).map(({id,title,color,collapsed})=>({id,title,color,collapsed}))
    await p.save(item('session',sessionName.trim() || 'Browser session',JSON.stringify({tabs,groups} satisfies SavedSession)))
    setSessionName('');p.toast('Session saved.')
  })
  const restore = (row:Item) => p.task(async()=>{
    if (!await chrome.permissions.request({permissions:['tabs','tabGroups']})) throw new Error('Tab permissions were declined.')
    const data = JSON.parse(row.text) as SavedSession
    if(!Array.isArray(data.tabs)||!Array.isArray(data.groups)||data.tabs.some(spec=>!spec||typeof spec.url!=='string'||!Number.isInteger(spec.group)||typeof spec.pinned!=='boolean'))throw new Error('The saved session is damaged.')
    if(data.groups.some(group=>!group||!Number.isInteger(group.id)||typeof group.collapsed!=='boolean'||(group.title!==undefined&&typeof group.title!=='string')))throw new Error('The saved groups are damaged.')
    const groups = new Map<number,number[]>()
    const opened:number[] = []
    try {
      for (const spec of data.tabs.slice(0,200)) {
        if (!webUrl(spec.url)) continue
        const tab = await chrome.tabs.create({url:spec.url,pinned:spec.pinned,active:false})
        if (tab.id !== undefined) {
          opened.push(tab.id)
          if (spec.group !== -1 && !spec.pinned) groups.set(spec.group,[...(groups.get(spec.group) ?? []),tab.id])
        }
      }
      for (const group of data.groups) {
        const tabs = groups.get(group.id)
        if (tabs?.length) {
          const groupId = await chrome.tabs.group({tabIds:[tabs[0],...tabs.slice(1)]})
          await chrome.tabGroups.update(groupId,{title:group.title,color:group.color,collapsed:group.collapsed})
        }
      }
    } catch (error) { if (opened.length) await chrome.tabs.remove(opened).catch(()=>{});throw error }
    p.toast(`Restored ${opened.length} tabs.`)
  })
  return <Pro p={p} feature={p.sessionsOnly?'sessions':'research'}>{!p.sessionsOnly&&<><Section title={t('Citation generator')} description="Uses the page’s title, URL and available author and publication metadata. Review the generated citation.">
    <div className="row"><select aria-label="Citation style" value={style} onChange={e=>setStyle(e.target.value)}>{['APA','MLA','Chicago'].map(value=><option key={value}>{value}</option>)}</select><button className="primary" onClick={cite}>Cite current page</button></div></Section><Result p={p} text={out}/>
    <Section title={t('Smart bookmarks')} description="AI tagging sends the article’s title and an excerpt to the configured AI provider."><label className="inline"><input type="checkbox" disabled={!p.can('ai')} checked={tag} onChange={e=>setTag(e.target.checked)}/> Generate AI tags</label><button onClick={bookmark}>{tag?t('Save bookmark and generate AI tags'):t('Bookmark current page')}</button></Section></>}
    {p.can('sessions')&&<Section title={t('Tab sessions')}><input placeholder="Session name" aria-label="Session name" value={sessionName} maxLength={120} onChange={e=>setSessionName(e.target.value)}/><button onClick={saveSession}>Save this window</button></Section>}
    <Section title={t('Research library')}><input type="search" aria-label="Find bookmarks and sessions" placeholder="Find bookmarks and sessions…" value={query} onChange={e=>setQuery(e.target.value)}/>
    {p.rows.filter(row=>(row.kind===(p.sessionsOnly?'session':'bookmark')||(!p.sessionsOnly&&p.can('sessions')&&row.kind==='session')) && (row.title+' '+row.tags?.join(' ')).toLowerCase().includes(query.toLowerCase())).map(row=><article className="record" key={row.id}><strong>{row.title}</strong>{row.tags && <p>{row.tags.join(' · ')}</p>}
      <div className="row">{row.kind==='session' && p.can('sessions') && <button onClick={()=>restore(row)}>Restore tabs</button>}{row.url && webUrl(row.url) && <a href={row.url} target="_blank" rel="noreferrer">Open bookmark</a>}<button onClick={()=>p.task(()=>p.remove(row))}>Delete</button></div></article>)}</Section></Pro>
}

export function Flashcards(p:ToolProps) {
  const t=translator(p.lang)
  const [text,setText] = useState('')
  const [question,setQuestion] = useState('')
  const [answer,setAnswer] = useState('')
  const [show,setShow] = useState(false)
  const cards = p.rows.filter(x=>x.kind==='card')
  const card = cards.find(row=>(row.due ?? 0) <= Date.now())
  const rate = (repeat:boolean) => p.task(async()=>{
    if (!card) return
    const interval = repeat ? 0 : Math.min(90,Math.max(1,(card.interval ?? 0)*2))
    await p.save({...card,interval,due:Date.now()+(repeat?10*60_000:interval*86_400_000),updated:Date.now()})
    setShow(false)
  })
  return <Pro p={p} feature="flashcards"><Section title={t('Review due cards')}>
  {card ? <><h3>{card.title}</h3>{show && <p className="preserve">{card.answer}</p>}{show ? <div className="row"><button onClick={()=>rate(true)}>Again in 10 min</button><button className="primary" onClick={()=>rate(false)}>Got it</button></div> : <button onClick={()=>setShow(true)}>Show answer</button>}</> : <p className="muted">You’re caught up. {cards.length} cards saved.</p>}
  </Section><Section title={t('Make a flashcard')}><input aria-label="Question" placeholder="Question" value={question} maxLength={300} onChange={e=>setQuestion(e.target.value)}/><textarea aria-label="Answer" placeholder="Answer" value={answer} maxLength={5000} onChange={e=>setAnswer(e.target.value)}/><button disabled={!question.trim() || !answer.trim()} onClick={()=>p.task(async()=>{await p.save(item('card',question,'',{answer,due:Date.now()}));setQuestion('');setAnswer('')})}>Add flashcard</button></Section>
  {p.can('ai')&&<Section title={t('Generate flashcards')} description="Your study text will be sent to the configured AI provider."><textarea aria-label="Study text" placeholder="Paste study notes…" maxLength={20000} value={text} onChange={e=>setText(e.target.value)}/><button className="primary" disabled={!text.trim() || p.busy} onClick={()=>p.task(async()=>{
    const response=await p.ai('cards',text)
    const generated:unknown=JSON.parse(response.text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g,''))
    if (!Array.isArray(generated) || !generated.length || generated.some(row=>!row || typeof row.question!=='string' || typeof row.answer!=='string')) throw new Error('The AI response could not be read. Try again.')
    for (const row of generated.slice(0,12)) await p.save(item('card',row.question.slice(0,300),'',{answer:row.answer.slice(0,5000),due:Date.now()}))
    setText(''); p.toast('Flashcards saved.')
  })}>{t('Send study text and generate cards')}</button></Section>}
  <Section title={t('Card library')}>{cards.map(row=><article className="record" key={row.id}><strong>{row.title}</strong><p>Due {new Date(row.due ?? Date.now()).toLocaleString()}</p><button onClick={()=>p.task(()=>p.remove(row))}>Delete</button></article>)}</Section></Pro>
}

export function Activity(p:ToolProps) {
  const t=translator(p.lang)
  const [filter,setFilter] = useState('')
  const rows = p.rows.filter(row=>row.kind!=='clipboard' && (!filter || row.kind===filter))
  return <Section title={t('Activity on this device')}><select aria-label="Filter activity" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All activity</option>{['note','clip','highlight','focus','bookmark','card','snippet','session'].map(kind=><option key={kind}>{kind}</option>)}</select>
    {!rows.length && <p className="muted">No activity yet.</p>}
    {rows.slice(0,100).map(row=><article className="record activity" key={row.id}>{row.kind==='focus'?<Clock3 size={18}/>:row.kind==='clip'?<BookOpen size={18}/>:<FileText size={18}/>}<div><strong>{row.title}</strong><small>{row.kind} · {new Date(row.created).toLocaleString()}</small></div></article>)}</Section>
}

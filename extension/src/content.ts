import {blankSite, blocked, plainUrl, type PageData, type Site} from './model'

type Policy = {enabled:boolean; site?:Site; host:string; overlay:string; spacing:number; lang:'en'|'hi'}
const globalScope = globalThis as typeof globalThis & { webfreedomLoaded?:boolean }
if (!globalScope.webfreedomLoaded) {
  globalScope.webfreedomLoaded = true
  install()
}

function install() {
  const topFrame = window === window.top
  const excluded = 'form,input,textarea,select,button,[contenteditable]:not([contenteditable="false"]),[aria-hidden="true"],[hidden],script,style,template,svg,iframe,noscript,canvas,video'
  const sensitive = 'input[type="password"],input[autocomplete*="cc-"],input[autocomplete*="password"],input[autocomplete="one-time-code"]'
  let policy:Policy | null = null
  let site = blankSite
  let styles: HTMLStyleElement | undefined
  let reader: HTMLElement | undefined
  let toast: HTMLElement | undefined
  let seenBlock = false
  let highlights: string[] = []
  let redraw = 0
  let policyRequest = 0
  const observer = new MutationObserver(records => {
    if (policy?.enabled && (!styles?.isConnected || (site !== blankSite && !safePage()))) syncStyles()
    if (highlights.length && records.some(record => record.target !== styles)) {
      window.clearTimeout(redraw)
      redraw = window.setTimeout(renderHighlights,180)
    }
  })
  const safePage = () => policy?.enabled === true && !blocked(location.href)
    && !document.querySelector('meta[name="proctoring"],meta[name="exam-mode"],[data-proctored-exam]')
  function safeTarget(event: Event) {
    return !(event.target instanceof Element && (event.target.closest(sensitive) || event.target === reader || event.target === toast))
  }
  function selectedText() {
    const selection = window.getSelection()
    if (!selection?.rangeCount || selection.isCollapsed) return ''
    const range = selection.getRangeAt(0)
    const parent = range.commonAncestorContainer
    if ((parent instanceof Element ? parent : parent.parentElement)?.closest(excluded)) return ''
    const clone = range.cloneContents()
    if (clone.querySelector('form,input,textarea,[contenteditable]')) return ''
    clone.querySelectorAll(excluded).forEach(node => node.remove())
    return (clone.textContent ?? '').slice(0, 60_000).trim()
  }
  function readPage():PageData {
    const root = document.querySelector('article,main,[role="main"]') ?? document.body
    const copy = root?.cloneNode(true) as HTMLElement | undefined
    copy?.querySelectorAll(excluded + ',nav,header,footer,aside').forEach(node => node.remove())
    copy?.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre,br,div').forEach(node => node.append('\n'))
    const text = (copy?.textContent ?? '').split('\n').map(line => line.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n\n').slice(0,75_000)
    const meta = (selector:string) => document.querySelector<HTMLMetaElement>(selector)?.content?.slice(0,300)
    return {title:document.title.slice(0,300),text,selected:selectedText(),url:plainUrl(location.href) ?? '',
      author:meta('meta[name="author"]'),published:meta('meta[property="article:published_time"]'),site:meta('meta[property="og:site_name"]')}
  }
  function showReader() {
    if (reader?.isConnected || !document.body || !topFrame) return
    const data = readPage()
    if (!data.text) return
    const host = document.createElement('section')
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483646;'
    const shadow = host.attachShadow({mode:'closed'})
    const css = document.createElement('style')
    const font = site.dyslexia ? 'Verdana, sans-serif' : 'Georgia, serif'
    const tint = /^#[0-9a-f]{6}$/i.test(policy?.overlay ?? '') ? policy?.overlay : '#fff0c7'
    css.textContent = `:host{display:block}dialog{position:fixed;inset:0;max-width:none;max-height:none;width:100%;height:100%;margin:0;padding:0;border:0;background:${site.dark ? '#141b22' : site.dyslexia ? tint : '#fbfaf6'};color:${site.dark ? '#f1f5f8' : '#202721'}}article{font:1.17rem/${site.dyslexia ? Math.min(2.8,Math.max(1.3,Number(policy?.spacing)||1.8)) : 1.75} ${font};max-width:68ch;margin:auto;padding:40px 24px 70px;white-space:normal}button{font:inherit;cursor:pointer;background:#105842;color:white;border:0;padding:8px 16px;border-radius:8px}h1{font-size:2.3rem;line-height:1.18}`
    const dialog = document.createElement('dialog')
    const article = document.createElement('article')
    const title = document.createElement('h1')
    title.textContent = data.title
    dialog.setAttribute('aria-label',data.title)
    const close = document.createElement('button')
    close.textContent = policy?.lang === 'hi' ? 'पठन मोड बंद करें' : 'Close reader'
    close.onclick = () => dialog.close()
    dialog.addEventListener('close', () => {
      host.remove()
      if (reader === host) reader = undefined
      if (policy?.site) policy.site = {...policy.site, reader:false}
      void chrome.runtime.sendMessage({type:'CLOSE_READER'}).catch(() => {})
    })
    article.append(close,title)
    for (const paragraph of data.text.split('\n\n')) {
      const p = document.createElement('p')
      p.textContent = paragraph
      article.append(p)
    }
    dialog.append(article)
    shadow.append(css,dialog)
    document.body.append(host)
    dialog.showModal()
    reader = host
  }
  function showToast() {
    if (!document.body || toast || !safePage()) return
    const activeToast = document.createElement('div')
    activeToast.style.cssText = 'all:initial;position:fixed;right:18px;bottom:18px;z-index:2147483647'
    const shadow = activeToast.attachShadow({mode:'closed'})
    const box = document.createElement('div')
    box.style.cssText = 'display:flex;gap:10px;align-items:center;background:#112c25;color:white;font:14px system-ui;padding:12px 14px;border-radius:10px;box-shadow:0 8px 30px #0004'
    box.setAttribute('role','status')
    const hindi = policy?.lang === 'hi'
    box.append(hindi ? 'यहाँ राइट-क्लिक बंद है।' : 'Right-click is blocked here.')
    const enable = document.createElement('button')
    const close = document.createElement('button')
    enable.textContent = hindi ? 'चालू करें?' : 'Enable?'
    close.textContent = '×'
    close.setAttribute('aria-label',hindi ? 'बंद करें' : 'Dismiss')
    function dismiss() { activeToast.remove(); toast = undefined }
    enable.onclick = event => { if (event.isTrusted) void chrome.runtime.sendMessage({type:'AUTO_ENABLE'}).finally(dismiss) }
    close.onclick = dismiss
    box.append(enable,close)
    shadow.append(box)
    document.body.append(activeToast)
    toast = activeToast
    window.setTimeout(() => { if (toast === activeToast) dismiss() },9500)
  }
  function syncStyles() {
    site = safePage() ? {...blankSite,...policy?.site} : blankSite
    if (!document.documentElement) return
    if (!styles) {
      styles = document.createElement('style')
      styles.setAttribute('data-webfreedom-style','')
    }
    const rules:string[] = []
    if (site.select) rules.push('html,body,body *{-webkit-user-select:text!important;user-select:text!important}')
    if (site.dark && topFrame && !site.reader) {
      rules.push('html{background:#fff!important;filter:invert(.91) hue-rotate(180deg)!important;color-scheme:light!important}img,video,canvas,iframe,svg{filter:invert(1) hue-rotate(180deg)!important}')
    }
    if (site.dyslexia && topFrame) {
      const color = /^#[0-9a-f]{6}$/i.test(policy?.overlay ?? '') ? policy?.overlay : '#fff0c7'
      const spacing = Math.min(2.8, Math.max(1.3, Number(policy?.spacing) || 1.8))
      rules.push(`body{background:${color}!important;color:#211f1b!important}p,article li,main li,blockquote{font-family:Verdana,sans-serif!important;line-height:${spacing}!important;letter-spacing:.035em!important}`)
    }
    rules.push('::highlight(webfreedom-mark){background:#ffe07b;color:#261c08}')
    const css = rules.join('\n')
    if (styles.textContent !== css) styles.textContent = css
    if (!styles.isConnected) (document.head ?? document.documentElement).append(styles)
    if (site.reader) showReader()
    else { reader?.remove(); reader = undefined }
    if (!safePage()) { toast?.remove(); toast = undefined }
    renderHighlights()
  }
  async function refresh() {
    const request = ++policyRequest
    try {
      const response = await chrome.runtime.sendMessage({type:'PAGE_POLICY',url: topFrame ? location.href : undefined})
      if (request === policyRequest) policy = response?.ok ? response.data : null
    } catch { if (request === policyRequest) policy = null }
    if (request === policyRequest) syncStyles()
  }
  function renderHighlights() {
    const browser = globalThis as unknown as {Highlight?:new (...ranges:Range[]) => unknown; CSS:{highlights?:Map<string,unknown>}}
    const registry = browser.CSS?.highlights
    if (!registry || !browser.Highlight) return
    registry.delete('webfreedom-mark')
    if (!safePage() || !document.body || !highlights.length) return
    const ranges:Range[] = []
    const remaining = new Set(highlights.slice(0,200))
    const walker = document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(), count = 0; node && count < 20_000 && remaining.size; node = walker.nextNode(), count++) {
      if (node.parentElement?.closest(excluded)) continue
      for (const text of remaining) {
        const start = node.textContent?.indexOf(text) ?? -1
        if (start < 0) continue
        const range = document.createRange()
        range.setStart(node,start)
        range.setEnd(node,start+text.length)
        ranges.push(range)
        remaining.delete(text)
      }
    }
    if (ranges.length) registry.set('webfreedom-mark',new browser.Highlight(...ranges))
  }
  const featureForEvent:Record<string,keyof Site> = {contextmenu:'menu',selectstart:'select',copy:'copy',cut:'copy',paste:'paste',mousedown:'select',dragstart:'select',drag:'select',dragenter:'select',dragover:'select',drop:'select',dragend:'select'}
  for (const [name,feature] of Object.entries(featureForEvent)) {
    window.addEventListener(name,event => {
      if (!safePage() || !safeTarget(event)) return
      if (site[feature]) {
        const editable = event.target instanceof Element && event.target.closest('input,textarea,select,button,[contenteditable],a[href],[draggable="true"]')
        if ((name === 'mousedown' || name.startsWith('drag') || name === 'drop') && editable) return
        event.stopImmediatePropagation()
      } else if (topFrame && name === 'contextmenu' && !seenBlock) {
        window.setTimeout(() => {
          if (event.defaultPrevented && !seenBlock) { seenBlock = true; showToast() }
        },0)
      }
    },true)
  }
  window.addEventListener('keydown',event => {
    if (!safePage() || !safeTarget(event) || (!event.ctrlKey && !event.metaKey) || event.altKey) return
    if (event.target instanceof Element && event.target.closest('input,textarea,[contenteditable]')) return
    if (site.all && event.key.toLowerCase() === 'a' && !event.shiftKey) {
      const container = document.querySelector('main,article,[role="main"]') ?? document.body
      if (!container) return
      event.preventDefault()
      event.stopImmediatePropagation()
      const range = document.createRange()
      range.selectNodeContents(container)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
    if (site.clipboardKeys && event.shiftKey && event.key.toLowerCase() === 'c') {
      const text = selectedText()
      if (text) { event.preventDefault(); event.stopImmediatePropagation(); void navigator.clipboard.writeText(text).catch(() => {}) }
    }
  },true)
  chrome.runtime.onMessage.addListener((request,sender,reply) => {
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return
    if (request.type === 'REFRESH') { void refresh().then(() => reply({ok:true})); return true }
    if (!safePage()) { reply({ok:false,error:'Page tools are unavailable on this site.'}); return }
    if (request.type === 'SCREENSHOT_POLICY') reply({ok:true})
    if (request.type === 'EXTRACT') reply({ok:true,data:readPage()})
    if (request.type === 'SELECT_ALL') {
      const root = document.querySelector('article,main,[role="main"]') ?? document.body
      if (root) window.getSelection()?.selectAllChildren(root)
      reply({ok:true})
    }
    if (request.type === 'PAINT') {
      highlights = (Array.isArray(request.texts) ? request.texts : []).filter((value:unknown) => typeof value === 'string' && value.length && value.length <= 2000).slice(0,200)
      renderHighlights()
      reply({ok:true})
    }
  })
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local' || (!changes.settings && !changes.permissionEpoch && !changes.licenseEnvelope)) return
    if (changes.permissionEpoch || (changes.settings?.newValue as {on?:boolean} | undefined)?.on === false) {
      policy = null
      syncStyles()
    }
    void refresh()
  })
  try { chrome.permissions?.onRemoved?.addListener(() => { void refresh() }) } catch { /* unavailable in content scripts */ }
  if (document.documentElement) observer.observe(document.documentElement,{subtree:true,childList:true})
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded',() => {
    if (document.documentElement) observer.observe(document.documentElement,{subtree:true,childList:true})
    syncStyles()
  },{once:true})
  void refresh()
}

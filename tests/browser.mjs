import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {cp,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {chromium} from '@playwright/test'

const temp=await mkdtemp('/tmp/webfreedom-browser-')
const fixtureBody=`<style>article,*{user-select:none} body{font:16px system-ui;margin:32px;color:#17372d} iframe{display:block;margin-top:15px}</style>
  <article><h1>Field notes on urban gardens</h1><p id="sample" oncontextmenu="return false" oncopy="return false" onpaste="return false">Mint, basil, and thyme thrive in containers.</p></article>
  <form><input type="password" value="secret-value"><textarea>private form text</textarea></form>
  <script>for(const type of ['contextmenu','selectstart','copy','cut','paste','dragstart']) document.addEventListener(type,e=>e.preventDefault())</script>`
const server=createServer((req,res)=>{
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.end('<!doctype html><html><head><title>Urban gardens · Field Notes</title></head><body>'+fixtureBody+(req.url==='/frame'?'':'<iframe title="Authorized iframe" src="/frame"></iframe>')+'</body></html>')
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
const match='http://127.0.0.1/*'
let context
let passed=0
const expect=async(label,fn)=>{
  try{await fn();passed++;console.log('✓ '+label)}catch(error){console.error('✗ '+label);throw error}
}
const launch=(dir,profile)=>chromium.launchPersistentContext(profile,{
  executablePath:process.env.CHROMIUM||(existsSync(chromium.executablePath())?chromium.executablePath():'/usr/bin/chromium'),headless:true,ignoreDefaultArgs:['--disable-extensions'],viewport:{width:442,height:900},
  env:{...process.env,XDG_CONFIG_HOME:join(temp,'config'),XDG_CACHE_HOME:join(temp,'cache')},
  args:['--enable-unsafe-extension-debugging','--no-sandbox','--disable-dev-shm-usage','--disable-extensions-except='+dir,'--load-extension='+dir],
})
const workerOf=ctx=>ctx.serviceWorkers()[0]??ctx.waitForEvent('serviceworker',{timeout:15_000})
const wait=async(fn,timeout=5000)=>{
  const start=Date.now()
  while(Date.now()-start<timeout){if(await fn())return;await new Promise(resolve=>setTimeout(resolve,80))}
  throw new Error('Condition did not become true.')
}
const click=async(page,name)=>page.getByRole('button',{name,exact:true}).click()
const canEvent=(page,name,selector='#sample')=>page.evaluate(({name,selector})=>document.querySelector(selector).dispatchEvent(new Event(name,{bubbles:true,cancelable:true})),{name,selector})
const bootUi=async(ctx,worker,site)=>{
  const page=await ctx.newPage()
  const id=new URL(worker.url()).host
  if(site) {
    const url=site.url()
    await page.addInitScript(url=>{
      if(location.protocol!=='chrome-extension:')return
      const query=chrome.tabs.query.bind(chrome.tabs)
      chrome.tabs.query=async options=>{
        if(options.active) {
          const results=await query({})
          const target=results.find(tab=>tab.url===url)
          if(target)return [target]
        }
        return query(options)
      }
    },url)
  }
  await page.goto('chrome-extension://'+id+'/index.html')
  await page.locator('.brand').waitFor()
  return page
}
const go=async(page,view)=>{
  await click(page,'Search')
  await page.getByRole('textbox',{name:'Find a tool…'}).fill(view)
  await page.getByRole('dialog').getByRole('button',{name:new RegExp(view,'i')}).first().click()
}

try{
  const release=resolve('dist/extension')
  context=await launch(release,join(temp,'fresh'))
  let worker=await workerOf(context)
  await expect('release installs and requests no website access on installation',async()=>{
    assert.equal(await worker.evaluate(match=>chrome.permissions.contains({origins:[match]}),match),false)
    assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().side_panel.default_path),'index.html')
    assert.deepEqual(await worker.evaluate(()=>chrome.scripting.getRegisteredContentScripts()),[])
    const tab=await context.newPage()
    await tab.goto(origin)
    assert.equal(await canEvent(tab,'contextmenu'),false)
    const ui=await bootUi(context,worker,null)
    await ui.getByRole('heading',{name:'Make the web work for you.'}).waitFor()
  })
  await context.close();context=null
  const harness=join(temp,'fixture-build')
  await cp(release,harness,{recursive:true})
  const manifest=JSON.parse(await readFile(join(harness,'manifest.json'),'utf8'))
  manifest.host_permissions=[match]
  await writeFile(join(harness,'manifest.json'),JSON.stringify(manifest))
  const profile=join(temp,'authorized')
  context=await launch(harness,profile)
  worker=await workerOf(context)
  const tab=await context.newPage()
  await tab.goto(origin)
  await wait(()=>worker.evaluate(async()=>!!(await chrome.scripting.getRegisteredContentScripts())[0]))
  await tab.reload()
  const ui=await bootUi(context,worker,tab)
  await wait(()=>ui.getByText('127.0.0.1',{exact:true}).isVisible())
  await worker.evaluate(async()=>{
    const {settings}=await chrome.storage.local.get('settings')
    await chrome.storage.local.set({settings:{...settings,welcomed:true}})
  })
  await mkdir('test-results',{recursive:true})
  await ui.screenshot({path:'test-results/overview.png',animations:'disabled'})
  await expect('right-click detection, granular restore, and dynamic content',async()=>{
    const frame=tab.frames().find(frame=>frame.url().endsWith('/frame'))
    assert(frame)
    assert.equal(await canEvent(tab,'contextmenu'),false)
    await wait(()=>tab.evaluate(()=>!![...document.querySelectorAll('body>div')].find(el=>el.style.zIndex==='2147483647')))
    await go(ui,'Page Unlock')
    const menu=ui.getByRole('switch',{name:/Right-click menu/})
    await menu.click()
    await wait(()=>canEvent(tab,'contextmenu'))
    assert.equal(await canEvent(tab,'copy'),false)
    await click(ui,'Unlock Page')
    await wait(()=>canEvent(tab,'copy'))
    for(const event of ['selectstart','cut','paste','dragstart'])assert.equal(await canEvent(tab,event),true,event)
    await wait(()=>canEvent(frame,'contextmenu'))
    assert.equal(await canEvent(frame,'paste'),true)
    const inserted=await tab.evaluate(()=>{
      const p=document.createElement('p')
      p.id='dynamic';p.textContent='Dynamically inserted text'
      p.setAttribute('oncontextmenu','return false')
      document.querySelector('article').append(p)
      return getComputedStyle(p).userSelect
    })
    assert.equal(inserted,'text')
    assert.equal(await canEvent(tab,'contextmenu','#dynamic'),true)
    assert.equal(await canEvent(tab,'paste','input[type="password"]'),false)
    await ui.screenshot({path:'test-results/unlock.png',animations:'disabled'})
    const paste=ui.getByRole('switch',{name:/^Paste/})
    await paste.click()
    await wait(async()=>!await canEvent(tab,'paste'))
    assert.equal(await canEvent(tab,'copy'),true)
  })
  await expect('master switch and configurable assessment exclusions fail closed',async()=>{
    await click(ui,'Extension enabled')
    await wait(async()=>!await canEvent(tab,'copy'))
    await click(ui,'Extension enabled')
    await wait(()=>canEvent(tab,'copy'))
    await worker.evaluate(async()=>{const {settings}=await chrome.storage.local.get('settings');await chrome.storage.local.set({settings:{...settings,blocklist:['127.0.0.1']}})})
    await wait(async()=>!await canEvent(tab,'copy'))
    await wait(()=>ui.getByRole('button',{name:'Unlock Page',exact:true}).isDisabled())
    await worker.evaluate(async()=>{const {settings}=await chrome.storage.local.get('settings');await chrome.storage.local.set({settings:{...settings,blocklist:[]}})})
    await wait(()=>canEvent(tab,'copy'))
    await tab.evaluate(()=>{const tag=document.createElement('meta');tag.name='exam-mode';document.head.append(tag)})
    assert.equal(await canEvent(tab,'copy'),false)
    await tab.evaluate(()=>document.querySelector('meta[name="exam-mode"]').remove())
  })
  await expect('reader, dyslexia, developer utilities, and clipboard history',async()=>{
    await go(ui,'Reading Tools')
    const mode=ui.getByRole('switch',{name:/^Reading mode/})
    await mode.click()
    await wait(()=>tab.evaluate(()=>!!document.querySelector('body>section')))
    await mode.click()
    await wait(()=>tab.evaluate(()=>!document.querySelector('body>section')))
    await ui.getByRole('switch',{name:/Dyslexia-friendly view/}).click()
    await wait(()=>tab.locator('#sample').evaluate(el=>getComputedStyle(el).fontFamily.includes('Verdana')))
    await go(ui,'Developer Tools')
    await ui.getByRole('textbox',{name:'JSON input'}).fill('{"hello":1}')
    await click(ui,'Format JSON')
    await ui.getByText('"hello": 1',{exact:false}).waitFor()
    await click(ui,'Regex')
    await ui.getByRole('textbox',{name:'Regex pattern'}).fill('mint')
    await ui.getByRole('textbox',{name:'Test text'}).fill('Mint makes mint tea')
    await click(ui,'Find matches')
    await ui.getByText('2 matches',{exact:false}).waitFor()
    await go(ui,'Clipboard')
    await ui.getByRole('textbox',{name:'Clipboard entry'}).fill('Clipboard fixture text')
    await click(ui,'Save entry')
    await ui.getByText('Clipboard fixture text',{exact:true}).waitFor()
    await click(ui,'Copy')
    await ui.getByRole('status').getByText('Copied to clipboard.').waitFor()
  })
  await expect('note and article clip persist without sensitive form data',async()=>{
    await go(ui,'Notes & Clipper')
    await ui.getByRole('textbox',{name:'Title',exact:true}).fill('Garden research')
    await ui.getByRole('textbox',{name:'Write a note…',exact:true}).fill('Water before the afternoon.')
    await click(ui,'Save note')
    await ui.getByText('Garden research',{exact:true}).waitFor()
    await click(ui,'Clip article')
    await ui.getByText('Urban gardens · Field Notes',{exact:true}).waitFor()
    assert.equal(await ui.getByText('private form text',{exact:false}).count(),0)
    assert.equal(await ui.getByText('secret-value',{exact:false}).count(),0)
    await ui.screenshot({path:'test-results/notes.png',animations:'disabled'})
  })
  await expect('Ctrl+K palette, Hindi navigation, and premium gating',async()=>{
    await ui.keyboard.press('Control+k')
    await ui.getByRole('dialog').waitFor({state:'visible'})
    await ui.getByRole('textbox',{name:'Find a tool…',exact:true}).fill('OCR Scanner')
    await ui.keyboard.press('Enter')
    await ui.getByText('Included with Pro',{exact:true}).waitFor()
    await ui.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}).click()
    await ui.getByLabel('Language',{exact:true}).selectOption('hi')
    await ui.getByRole('navigation').getByRole('button',{name:'होम',exact:true}).waitFor()
    await ui.getByLabel('भाषा',{exact:true}).selectOption('en')
    await ui.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}).waitFor()
  })
  await expect('focus timer and IndexedDB survive a browser restart',async()=>{
    await go(ui,'Focus Timer')
    await click(ui,'Start timer')
    await wait(()=>worker.evaluate(async()=>!!(await chrome.storage.local.get('timer')).timer))
    await context.close()
    context=await launch(harness,profile)
    worker=await workerOf(context)
    const site=await context.newPage()
    await site.goto(origin)
    const persisted=await bootUi(context,worker,site)
    await go(persisted,'Focus Timer')
    await click(persisted,'Stop timer')
    await go(persisted,'Notes & Clipper')
    await persisted.getByText('Garden research',{exact:true}).waitFor()
    await persisted.getByText('Urban gardens · Field Notes',{exact:true}).waitFor()
  })
  await expect('PDF worker extracts a real document locally',async()=>{
    const id=new URL(worker.url()).host
    const reader=await context.newPage()
    await reader.goto('chrome-extension://'+id+'/index.html')
    const chunk=(await import('node:fs/promises').then(fs=>fs.readdir('dist/extension/assets'))).find(name=>/^pdf-.*\.js$/.test(name))
    assert(chunk)
    const text=await reader.evaluate(async chunk=>{
      const module=await import(chrome.runtime.getURL('assets/'+chunk))
      const stream='BT /F1 24 Tf 30 120 Td (Garden notebook) Tj ET'
      const objects=[
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 440 170] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream',
      ]
      let pdf='%PDF-1.4\n'
      const offsets=objects.map((object,index)=>{
        const offset=pdf.length
        pdf+=(index+1)+' 0 obj\n'+object+'\nendobj\n'
        return String(offset).padStart(10,'0')+' 00000 n \n'
      })
      const xref=pdf.length
      pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n'
      return module.readPdf(new File([pdf],'sample.pdf',{type:'application/pdf'}))
    },chunk)
    assert.match(text,/Garden notebook/)
    await reader.close()
  })
  await expect('bundled OCR recognizes text without network access',async()=>{
    const id=new URL(worker.url()).host
    const run=await context.newPage()
    await run.goto('chrome-extension://'+id+'/index.html')
    const chunk=(await import('node:fs/promises').then(fs=>fs.readdir('dist/extension/assets'))).find(name=>/^ocr-.*\.js$/.test(name))
    assert(chunk)
    await context.route(/^https?:\/\//,route=>route.abort())
    const text=await run.evaluate(async chunk=>{
      const module=await import(chrome.runtime.getURL('assets/'+chunk))
      const data=document.createElement('canvas')
      data.width=730;data.height=210
      const ctx=data.getContext('2d')
      ctx.fillStyle='white';ctx.fillRect(0,0,data.width,data.height)
      ctx.fillStyle='black';ctx.font='bold 64px Arial';ctx.fillText('Urban Garden',30,114)
      return module.ocrImage(data.toDataURL(),()=>{})
    },chunk)
    assert.match(text,/Urban Garden/i)
  })
  console.log(`\n${passed} Chromium scenarios passed.`)
}finally{
  if(context)await context.close()
  await new Promise(resolve=>server.close(resolve))
  await rm(temp,{recursive:true,force:true})
}

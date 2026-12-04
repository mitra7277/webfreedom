import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {cp,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {premiumFeatures,signLicense} from '../shared/license.mjs'
import {chromium} from '@playwright/test'

const temp=await mkdtemp('/tmp/webfreedom-browser-')
const fixtureBody=`<style>article,*{user-select:none} body{font:16px system-ui;margin:32px;color:#17372d} iframe{display:block;margin-top:15px}</style>
  <article><h1>Field notes on urban gardens</h1><p id="sample" oncontextmenu="return false" oncopy="return false" onpaste="return false">Mint, basil, and thyme thrive in containers.</p></article>
  <form><input type="password" value="secret-value"><textarea>private form text</textarea></form>
  <script>for(const type of ['contextmenu','selectstart','copy','cut','paste','dragstart']) document.addEventListener(type,e=>e.preventDefault())</script>`
const providerCalls=[]
const server=createServer((req,res)=>{
  if(req.url==='/api/chat'){
    let body=''
    req.on('data',chunk=>{body+=chunk})
    req.on('end',()=>{
      providerCalls.push(JSON.parse(body))
      res.setHeader('Content-Type','application/json')
      if(providerCalls.at(-1).model==='invalid-fixture'){res.statusCode=401;res.end('{}');return}
      res.end(JSON.stringify({message:{content:'Local AI fixture response'},prompt_eval_count:9,eval_count:5}))
    })
    return
  }
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.end('<!doctype html><html><head><title>Urban gardens · Field Notes</title></head><body>'+fixtureBody+(req.url==='/frame'?'':'<iframe title="Authorized iframe" src="/frame"></iframe>')+'</body></html>')
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
const match='http://127.0.0.1/*'
let context,worker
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
  if(process.env.WF_MIGRATION_ONLY!=='1') {
  context=await launch(release,join(temp,'fresh'))
  worker=await workerOf(context)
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
  await expect('factory reset erases locally seeded data in a clean release profile',async()=>{
    const ui=await bootUi(context,worker,null)
    await go(ui,'Notes & Clipper')
    await ui.getByLabel('Title',{exact:true}).fill('Reset fixture')
    await ui.getByLabel('Write a note…',{exact:true}).fill('Delete me locally')
    await click(ui,'Save note')
    await ui.getByText('Reset fixture',{exact:true}).waitFor()
    await go(ui,'Privacy and Security')
    await ui.getByLabel('Reset confirmation',{exact:true}).fill('RESET')
    await click(ui,'Factory reset')
    await ui.getByRole('status').getByText('Local data cleared.',{exact:true}).waitFor()
    assert.equal(await worker.evaluate(async()=> (await chrome.storage.local.get('timer')).timer),undefined)
    await go(ui,'Notes & Clipper')
    await ui.getByText('No matching notes.',{exact:true}).waitFor()
  })
  await context.close();context=null
  const harness=join(temp,'fixture-build')
  await cp(release,harness,{recursive:true})
  const manifest=JSON.parse(await readFile(join(harness,'manifest.json'),'utf8'))
  manifest.host_permissions=[match]
  await writeFile(join(harness,'manifest.json'),JSON.stringify(manifest))
  const signing=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
  const publicKey=await crypto.subtle.exportKey('jwk',signing.publicKey)
  await writeFile(join(harness,'publisher.json'),JSON.stringify({publicKey,pricing:{}}))
  const issue=async(payload={})=>{
    const now=Date.now()
    return signLicense({id:crypto.randomUUID(),version:1,plan:'monthly',issuedAt:now-6000,expiresAt:now+86_400_000,
      features:[...premiumFeatures],...payload},signing.privateKey)
  }
  const upload=async(page,label,data,basename='fixture.json')=>page.getByLabel(label,{exact:true}).setInputFiles({name:basename,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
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
    await ui.getByRole('article').getByText('Clipboard fixture text',{exact:true}).waitFor()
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
  await expect('signed licenses, tampering, expiration, local tools, and BYOK error paths',async()=>{
    const active=await bootUi(context,worker,context.pages().find(page=>page.url()===origin+'/'))
    await go(active,'License Management')
    const valid=await issue()
    await upload(active,'Choose license file',{...valid,signature:'A'.repeat(86)})
    await click(active,'Import license')
    await active.getByRole('status').getByText('The file or signature is invalid for this publisher.').waitFor()
    await upload(active,'Choose license file',await issue({issuedAt:Date.now()-80_000,expiresAt:Date.now()-30_000}))
    await click(active,'Import license')
    await active.getByRole('status').getByText('The signed license has expired.').waitFor()
    const limited=await issue({features:['notes']})
    await upload(active,'Choose license file',limited)
    await click(active,'Import license')
    await active.getByText('License verified offline.',{exact:true}).waitFor()
    await go(active,'Document Comparison')
    await active.getByText('Included with Pro',{exact:true}).waitFor()
    await go(active,'License Management')
    await upload(active,'Choose license file',valid)
    await click(active,'Import license')
    await wait(async()=> (await worker.evaluate(async()=> (await chrome.storage.local.get('licenseEnvelope')).licenseEnvelope))?.signature===valid.signature)
    await go(active,'Document Comparison')
    await active.getByLabel('Document A',{exact:true}).fill('Shared\nOnly first')
    await active.getByLabel('Document B',{exact:true}).fill('Shared\nOnly second')
    await click(active,'Compare locally')
    await active.locator('.output').getByText('Only first',{exact:false}).waitFor()
    await go(active,'AI Settings')
    await active.getByLabel('Provider',{exact:true}).selectOption('ollama')
    await active.getByLabel('API endpoint',{exact:true}).fill(origin)
    await active.getByLabel('Model',{exact:true}).fill('invalid-fixture')
    if(!(await active.getByRole('button',{name:'Provider access granted',exact:true}).count())){
      const allow=active.getByRole('button',{name:'Allow provider access',exact:true})
      if(await allow.isEnabled())await allow.click()
    }
    await click(active,'Save AI settings')
    await wait(()=>active.getByRole('button',{name:'Test connection',exact:true}).isEnabled())
    await click(active,'Test connection')
    await active.getByRole('status').getByText('Authentication failed.',{exact:false}).waitFor()
    await active.getByLabel('Model',{exact:true}).fill('valid-fixture')
    await click(active,'Save AI settings')
    await wait(()=>active.getByRole('button',{name:'Test connection',exact:true}).isEnabled())
    await click(active,'Test connection')
    await active.getByRole('status').getByText('Provider connection verified.',{exact:true}).waitFor()
    assert.equal(providerCalls.length,2)
    await go(active,'AI Assistant')
    await active.getByLabel('Assistant input',{exact:true}).fill('Authorized research note')
    assert(await active.getByRole('button',{name:'Run assistant',exact:true}).isDisabled())
    assert.equal(providerCalls.length,2)
    await active.getByRole('checkbox',{name:/I agree to send/}).check()
    await click(active,'Run assistant')
    await active.getByText('Local AI fixture response',{exact:true}).waitFor()
    assert.equal(providerCalls.length,3)
  })
  await expect('plain and encrypted backups, duplicate skipping, storage categories, and draft saving',async()=>{
    const active=await bootUi(context,worker,context.pages().find(page=>page.url()===origin+'/'))
    await go(active,'Notes & Clipper')
    await active.getByLabel('Title',{exact:true}).fill('Unsubmitted draft')
    await active.getByLabel('Write a note…',{exact:true}).fill('Autosaved draft text')
    await go(active,'Backup and Restore')
    await go(active,'Notes & Clipper')
    await wait(async()=>await active.getByLabel('Write a note…',{exact:true}).inputValue()==='Autosaved draft text')
    await go(active,'Backup and Restore')
    const plainDownload=active.waitForEvent('download')
    await click(active,'Export backup')
    const plain=JSON.parse(await readFile(await (await plainDownload).path(),'utf8'))
    assert.equal(plain.version,2)
    assert(plain.items.some(row=>row.title==='Garden research'))
    assert(!JSON.stringify(plain).includes('licenseEnvelope'))
    await upload(active,'Choose backup file',plain)
    await click(active,'Restore backup')
    await active.getByRole('status').getByText('Skipped',{exact:false}).waitFor()
    await active.getByRole('checkbox',{name:/Encrypt backup/}).check()
    await active.getByLabel('Backup passphrase',{exact:true}).fill('fixture long backup password')
    const encryptedDownload=active.waitForEvent('download')
    await click(active,'Export backup')
    const encrypted=JSON.parse(await readFile(await (await encryptedDownload).path(),'utf8'))
    assert.equal(encrypted.encryption,'AES-256-GCM')
    assert(!JSON.stringify(encrypted).includes('Garden research'))
    await upload(active,'Choose backup file',encrypted)
    await active.getByLabel('Restore passphrase',{exact:true}).fill('fixture wrong backup password')
    await click(active,'Restore backup')
    await active.getByRole('status').getByText('Could not decrypt this file.',{exact:false}).waitFor()
    await active.getByLabel('Restore passphrase',{exact:true}).fill('fixture long backup password')
    await click(active,'Restore backup')
    await active.getByRole('status').getByText('Skipped',{exact:false}).waitFor()
    await go(active,'Privacy and Security')
    await active.getByText('Storage use',{exact:true}).waitFor()
    await active.screenshot({path:'test-results/privacy.png',animations:'disabled'})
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
  }
  if(process.env.WF_V1_EXTENSION_ZIP) {
    if(context)await context.close();context=null
    await expect('actual v1 installation updates to v2 and retains IndexedDB and settings',async()=>{
      const path=join(temp,'migration-extension')
      const migration=join(temp,'migration-profile')
      await mkdir(path)
      execFileSync('unzip',['-q',process.env.WF_V1_EXTENSION_ZIP,'-d',path])
      context=await launch(path,migration)
      worker=await workerOf(context)
      assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().version),'1.0.0')
      const before=await bootUi(context,worker,null)
      await worker.evaluate(()=>chrome.storage.local.set({settings:{sync:true,theme:'dark',welcomed:true,pins:['notes']}}))
      await go(before,'Notes & Clipper')
      await before.getByLabel('Title',{exact:true}).fill('Legacy note')
      await before.getByLabel('Write a note…',{exact:true}).fill('Retained after upgrade')
      await click(before,'Save note')
      await before.getByText('Legacy note',{exact:true}).waitFor()
      const id=new URL(worker.url()).host
      const manage=await context.newPage()
      await manage.goto('chrome://extensions/')
      await manage.evaluate(()=>chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true}))
      await wait(()=>manage.evaluate(async()=> (await chrome.developerPrivate.getProfileConfiguration()).inDeveloperMode))
      await cp(release,path,{recursive:true})
      // Exercise the developer Reload action after replacing unpacked files.
      await manage.evaluate(id=>new Promise((resolve,reject)=>{
        chrome.developerPrivate.reload(id,{failQuietly:false},error=>{
          const failure=chrome.runtime.lastError?.message??error?.error
          if(failure)reject(new Error(failure))
          else resolve(true)
        })
      }),id)
      await wait(()=>manage.evaluate(async id=>{
        try{
          const extension=await chrome.developerPrivate.getExtensionInfo(id)
          return extension?.state==='ENABLED'&&extension.version==='2.0.0'
        }catch{return false}
      },id),8000)
      const after=await context.newPage()
      await after.goto('chrome-extension://'+id+'/index.html')
      await go(after,'Notes & Clipper')
      await after.getByText('Legacy note',{exact:true}).waitFor()
      const accepted=await after.evaluate(()=>chrome.runtime.sendMessage({type:'DEVICE_CODE'}))
      assert.equal(accepted.ok,true)
      const {settings,storageVersion}=await after.evaluate(()=>chrome.storage.local.get(['settings','storageVersion']))
      assert.equal(storageVersion,2)
      assert.equal(settings.theme,'dark')
      assert.equal(settings.sync,undefined)
      assert.deepEqual(settings.pins,['notes'])
    })
  }else console.log('Skipped actual v1 migration: set WF_V1_EXTENSION_ZIP to the previous release ZIP.')
  console.log(`\n${passed} Chromium scenarios passed.`)
}finally{
  if(context)await context.close()
  await new Promise(resolve=>server.close(resolve))
  await rm(temp,{recursive:true,force:true})
}

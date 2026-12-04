import {clearLibrary,save} from './data'
import {getLicense} from './license'
import {blocked, getSettings, item, sitePermission, webUrl, type Settings, type Timer} from './model'

const scriptId = 'webfreedom-authorized-sites'
let registration = Promise.resolve()
function register() {
  registration = registration.catch(() => {}).then(async () => {
    const permission = await chrome.permissions.getAll()
    const {siteGrants}=await getSettings()
    const matches = siteGrants.filter(origin=>(permission.origins??[]).includes(origin))
    const [existing] = await chrome.scripting.getRegisteredContentScripts({ids:[scriptId]})
    if (!matches.length) {
      if (existing) await chrome.scripting.unregisterContentScripts({ids:[scriptId]})
      return
    }
    const script = {id:scriptId, matches, js:['content.js'], runAt:'document_start' as const, allFrames:true, persistAcrossSessions:true}
    if (existing) await chrome.scripting.updateContentScripts([script])
    else await chrome.scripting.registerContentScripts([script])
  })
  return registration
}
async function migrate() {
  const stored=await chrome.storage.local.get(['settings','storageVersion'])
  if(stored.storageVersion===2)return false
  const settings=await getSettings()
  const {sync,...clean}=settings as Settings & {sync?:boolean}
  if(!Array.isArray((stored.settings as Partial<Settings>|undefined)?.siteGrants)){
    clean.siteGrants=(await chrome.permissions.getAll()).origins?.filter(origin=>/^https?:\/\/[^*]+\/\*$/.test(origin))??[]
  }
  await chrome.storage.local.set({settings:clean,storageVersion:2})
  indexedDB.deleteDatabase('firebaseLocalStorageDb')
  return true
}
let migration:Promise<boolean>|undefined
function ensureMigration(){
  migration??=migrate().catch(error=>{migration=undefined;throw error})
  return migration
}
function setup() {
  void chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.error)
  void chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}).catch(console.error)
  void ensureMigration().then(register).catch(console.error)
}
chrome.runtime.onInstalled.addListener(setup)
chrome.runtime.onStartup.addListener(() => { setup(); void resumeTimer().catch(console.error) })
chrome.permissions.onAdded.addListener(() => { void register().catch(console.error) })
chrome.permissions.onRemoved.addListener(removed => {
  const revoked=new Set(removed.origins??[])
  writes=writes.catch(()=>{}).then(async()=>{
    const settings=await getSettings()
    await chrome.storage.local.set({permissionEpoch:Date.now(),settings:{...settings,siteGrants:settings.siteGrants.filter(origin=>!revoked.has(origin))}})
    await register()
  })
  void writes.catch(console.error)
})
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'command-palette' && tab?.windowId !== undefined) {
    void chrome.sidePanel.open({windowId:tab.windowId}).catch(console.error)
    void chrome.storage.session.set({paletteRequested:Date.now()})
  }
})
let writes = Promise.resolve()
async function resumeTimer() {
  const timer = (await chrome.storage.local.get('timer')).timer as Timer | undefined
  if (!timer) return
  if (timer.ends <= Date.now()) await finishTimer()
  else await chrome.alarms.create('focus', {when:timer.ends})
}
async function finishTimer() {
  const timer = (await chrome.storage.local.get('timer')).timer as Timer | undefined
  if (!timer || timer.ends > Date.now()) return
  if (timer.mode === 'focus') await save(item('focus', 'Focus session', String(timer.duration), {id:timer.id, created:timer.ends}))
  await chrome.storage.local.remove('timer')
  await chrome.action.setBadgeText({text:'✓'})
}
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'focus') {
    writes = writes.catch(() => {}).then(finishTimer)
    void writes.catch(console.error)
  }
})
chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return
  const extensionPage = sender.url?.startsWith(chrome.runtime.getURL(''))
  async function run() {
    await ensureMigration()
    if (request.type === 'PAGE_POLICY' && sender.tab) {
      const settings = await getSettings()
      const tabUrl = webUrl(sender.tab.url ?? request.url)
      const frameUrl = webUrl(sender.url)
      const protectedSites = [...settings.blocklist, ...settings.managedBlocklist]
      if (!tabUrl || !frameUrl || blocked(tabUrl.href, protectedSites) || blocked(frameUrl.href, protectedSites)) return null
      const host = tabUrl.hostname
      if (!settings.siteGrants.includes(sitePermission(tabUrl)) || !settings.siteGrants.includes(sitePermission(frameUrl))) return null
      const frameGranted = await chrome.permissions.contains({origins:[frameUrl.protocol + '//' + frameUrl.hostname + '/*']})
      const topGranted = await chrome.permissions.contains({origins:[tabUrl.protocol + '//' + tabUrl.hostname + '/*']})
      if(!frameGranted||!topGranted)return null
      const preferences=settings.readingProfiles[host]
      const license=preferences?await getLicense():null
      const profile=license?.status==='active'&&license.license?.features.includes('profiles')?preferences:undefined
      return {enabled:settings.on,site:settings.sites[host],host,spacing:profile?.spacing??settings.spacing,overlay:profile?.overlay??settings.overlay,lang:settings.lang}
    }
    if (['AUTO_ENABLE','CLOSE_READER'].includes(request.type) && sender.tab && sender.frameId === 0 && sender.url) {
      const url = webUrl(sender.url)
      if (url && await chrome.permissions.contains({origins:[url.protocol + '//' + url.hostname + '/*']})) {
        writes = writes.catch(() => {}).then(async () => {
          const settings = await getSettings()
          if (settings.on && settings.siteGrants.includes(sitePermission(url)) && !blocked(url.href,[...settings.blocklist,...settings.managedBlocklist])) {
            await chrome.storage.local.set({settings:{...settings,sites:{...settings.sites,[url.hostname]:{...settings.sites[url.hostname], ...(request.type === 'AUTO_ENABLE' ? {menu:true} : {reader:false})}}}})
          }
        })
        await writes
      }
      return null
    }
    if (!extensionPage) throw new Error('Unrecognized sender.')
    if(request.type==='SITE_FEATURES') {
      writes=writes.catch(()=>{}).then(async()=>{
        const settings=await getSettings()
        const host=String(request.host)
        if(!/^[a-z0-9.:[\]-]+$/i.test(host))throw new Error('Invalid website.')
        await chrome.storage.local.set({settings:{...settings,sites:{...settings.sites,[host]:{...settings.sites[host],...request.patch}}}})
      })
      return writes
    }
    if (request.type === 'SETTINGS') {
      writes = writes.catch(() => {}).then(async () => {
        const settings = await getSettings()
        const patch = request.patch as Partial<Settings>
        await chrome.storage.local.set({settings:{...settings,...patch,sites:{...settings.sites,...patch.sites}}})
      })
      return writes
    }
    if (request.type === 'DEVICE_CODE') {
      let code:string|undefined
      writes=writes.catch(()=>{}).then(async()=>{
        const value=(await chrome.storage.local.get('installationId')).installationId
        code=typeof value==='string'?value:crypto.randomUUID()
        await chrome.storage.local.set({installationId:code})
      })
      await writes
      return code
    }
    if (request.type === 'FACTORY_RESET') {
      writes=writes.catch(()=>{}).then(async()=>{
        await chrome.alarms.clear('focus')
        await chrome.action.setBadgeText({text:''})
        const optional=await chrome.permissions.getAll()
        const manifest=chrome.runtime.getManifest()
        const permissions=(optional.permissions??[]).filter(permission=>manifest.optional_permissions?.some(value=>value===permission))
        const origins=optional.origins??[]
        if(permissions.length||origins.length)await chrome.permissions.remove({permissions,origins})
        await clearLibrary()
        await Promise.all([chrome.storage.local.clear(),chrome.storage.session.clear()])
        await chrome.storage.local.set({storageVersion:2,permissionEpoch:Date.now()})
        await register()
      })
      return writes
    }
    if (request.type === 'REGISTER') return register()
    if (request.type === 'START_TIMER' || request.type === 'STOP_TIMER') {
      writes = writes.catch(() => {}).then(async () => {
        await finishTimer()
        await chrome.alarms.clear('focus')
        await chrome.action.setBadgeText({text:''})
        if (request.type === 'STOP_TIMER') return chrome.storage.local.remove('timer')
        const duration = Number(request.duration)
        if (!Number.isInteger(duration) || duration < 1 || duration > 90) throw new Error('Choose 1–90 minutes.')
        const timer:Timer = {duration, ends:Date.now()+duration*60_000, mode:request.mode === 'break' ? 'break' : 'focus', id:crypto.randomUUID()}
        await chrome.storage.local.set({timer})
        await chrome.alarms.create('focus',{when:timer.ends})
      })
      return writes
    }
    throw new Error('Unrecognized action.')
  }
  void run().then(data => reply({ok:true,data}), (error:Error) => reply({ok:false,error:error.message}))
  return true
})

void ensureMigration().then(changed=>changed?register():undefined).catch(console.error)

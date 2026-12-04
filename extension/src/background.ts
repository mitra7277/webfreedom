import {save} from './data'
import {blocked, getSettings, item, webUrl, type Settings, type Timer} from './model'

const scriptId = 'webfreedom-authorized-sites'
let registration = Promise.resolve()
function register() {
  registration = registration.catch(() => {}).then(async () => {
    const permission = await chrome.permissions.getAll()
    const matches = (permission.origins ?? []).filter(origin => /^https?:\/\//.test(origin))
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
function setup() {
  void chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.error)
  void register().catch(console.error)
}
chrome.runtime.onInstalled.addListener(setup)
chrome.runtime.onStartup.addListener(() => { setup(); void resumeTimer().catch(console.error) })
chrome.permissions.onAdded.addListener(() => { void register().catch(console.error) })
chrome.permissions.onRemoved.addListener(() => {
  void chrome.storage.local.set({permissionEpoch:Date.now()}).catch(console.error)
  void register().catch(console.error)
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
    if (request.type === 'PAGE_POLICY' && sender.tab) {
      const settings = await getSettings()
      const tabUrl = webUrl(sender.tab.url ?? request.url)
      const frameUrl = webUrl(sender.url)
      const protectedSites = [...settings.blocklist, ...settings.managedBlocklist]
      if (!tabUrl || !frameUrl || blocked(tabUrl.href, protectedSites) || blocked(frameUrl.href, protectedSites)) return null
      const host = tabUrl.hostname
      const frameGranted = await chrome.permissions.contains({origins:[frameUrl.protocol + '//' + frameUrl.hostname + '/*']})
      const topGranted = await chrome.permissions.contains({origins:[tabUrl.protocol + '//' + tabUrl.hostname + '/*']})
      return frameGranted && topGranted ? {enabled:settings.on, site:settings.sites[host], host, spacing:settings.spacing, overlay:settings.overlay, lang:settings.lang} : null
    }
    if (['AUTO_ENABLE','CLOSE_READER'].includes(request.type) && sender.tab && sender.frameId === 0 && sender.url) {
      const url = webUrl(sender.url)
      if (url && await chrome.permissions.contains({origins:[url.protocol + '//' + url.hostname + '/*']})) {
        writes = writes.catch(() => {}).then(async () => {
          const settings = await getSettings()
          if (settings.on && !blocked(url.href,[...settings.blocklist,...settings.managedBlocklist])) {
            await chrome.storage.local.set({settings:{...settings,sites:{...settings.sites,[url.hostname]:{...settings.sites[url.hostname], ...(request.type === 'AUTO_ENABLE' ? {menu:true} : {reader:false})}}}})
          }
        })
        await writes
      }
      return null
    }
    if (!extensionPage) throw new Error('Unrecognized sender.')
    if (request.type === 'SETTINGS') {
      writes = writes.catch(() => {}).then(async () => {
        const settings = await getSettings()
        const patch = request.patch as Partial<Settings>
        await chrome.storage.local.set({settings:{...settings,...patch,sites:{...settings.sites,...patch.sites}}})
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

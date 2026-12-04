export const pageFeatures = ['menu', 'select', 'copy', 'paste', 'all', 'clipboardKeys', 'reader', 'dyslexia', 'dark'] as const
export type Feature = typeof pageFeatures[number]
export type Site = Record<Feature, boolean>
export const blankSite = Object.fromEntries(pageFeatures.map(key => [key, false])) as Site
export type Settings = {
  on: boolean; theme: 'light' | 'dark' | 'system'; lang: 'en' | 'hi'; sites: Record<string, Site>;
  blocklist: string[]; managedBlocklist: string[]; pins: string[]; shortcuts: Record<string, string>;
  overlay: string; spacing: number; welcomed: boolean; siteGrants: string[]; readingProfiles:Record<string,{overlay:string;spacing:number}>; recent: string[]; layout: 'grid'|'list'; presets: Array<{ name: string; site: Site }>;
}
export const defaults: Settings = { on: true, theme: 'light', lang: 'en', sites: {}, blocklist: [], managedBlocklist: [],
  pins: ['unlock','reading','notes','focus','developer','assistant'], shortcuts: {palette: 'Ctrl+K'}, overlay: '#fff0c7',
  spacing: 1.8, welcomed: false, siteGrants: [], readingProfiles:{}, recent: [], layout: 'grid', presets: [] }
export type ItemKind = 'note' | 'clip' | 'highlight' | 'clipboard' | 'bookmark' | 'session' | 'card' | 'snippet' | 'focus'
export type Item = {
  id: string; kind: ItemKind; title: string; text: string; created: number; updated: number; deleted?: boolean;
  url?: string; tags?: string[]; answer?: string; due?: number; interval?: number;
}
export type PageData = {title: string; text: string; selected: string; url: string; author?: string; published?: string; site?: string }
export type Timer = {ends: number; duration: number; mode: 'focus' | 'break'; id: string}
export const examDomains = [
  'examity.com','proctoru.com','meazurelearning.com','examsoft.com','respondus.com','honorlock.com','proctorio.com',
  'talview.com','mettl.com','pearsonvue.com','onvue.com','exam.net','testinvite.com','inspera.com','examonline.in',
  'mercer.com','examity.in','proctortrack.com','smarterproctoring.com','assessments.microsoft.com','assessment.coursera.org',
  'testportal.net','testportal.com','hackerrank.com','codility.com','codesignal.com','examonline.com',
]
export function webUrl(raw: string | undefined) {
  try {
    const url = new URL(raw ?? '')
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && url.hostname !== 'chromewebstore.google.com'
      && !(url.hostname === 'chrome.google.com' && url.pathname.startsWith('/webstore')) ? url : null
  } catch { return null }
}
export function blocked(raw: string | undefined, extra: string[] = []) {
  const url = webUrl(raw)
  if (!url) return true
  return /(?:^|[./-])(?:proctoring|proctored|locked-exam)(?:[./-]|$)/i.test(url.hostname + url.pathname)
    || [...examDomains, ...extra].some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain))
}
export function normalDomains(input: string) {
  return [...new Set(input.toLowerCase().split(/[\s,]+/).map(x => x.trim().replace(/^\*?\./, '')).filter(x => /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(x)))]
}
export function sitePermission(url: URL) { return url.protocol + '//' + url.hostname + '/*' }
export async function getSettings(): Promise<Settings> {
  return { ...defaults, ...((await chrome.storage.local.get('settings')).settings as Partial<Settings> | undefined) }
}
export function item(kind: ItemKind, title: string, text: string, extra: Partial<Item> = {}): Item {
  const now = Date.now()
  return {id: crypto.randomUUID(), kind, title, text, created: now, updated: now, ...extra}
}
export function plainUrl(raw?: string) {
  const url = webUrl(raw)
  return url ? url.origin + url.pathname : undefined
}

import {z} from 'zod'
import {seal,unseal} from '../../shared/seal.mjs'
import {entries,mergeBackup} from './data'
import {getSettings,pageFeatures,webUrl,type Item,type Settings} from './model'

export const categories:Record<Item['kind'],string> = {
  note:'Notes',clip:'Web clips',highlight:'Highlights',clipboard:'Clipboard',bookmark:'Bookmarks',session:'Tab sessions',
  card:'Flashcards',snippet:'Code snippets',focus:'Focus sessions',
}
const itemSchema=z.object({
  id:z.string().min(1).max(128),kind:z.enum(['note','clip','highlight','clipboard','bookmark','session','card','snippet','focus']),
  title:z.string().max(300),text:z.string().max(100_000),created:z.number().int().nonnegative(),updated:z.number().int().nonnegative(),
  url:z.url({protocol:/^https?$/}).max(4096).refine(value=>!!webUrl(value)).optional(),
  tags:z.array(z.string().max(100)).max(15).optional(),answer:z.string().max(5000).optional(),
  due:z.number().int().nonnegative().optional(),interval:z.number().int().min(0).max(90).optional(),
})
const site=z.object(Object.fromEntries(pageFeatures.map(key=>[key,z.boolean().optional()])) as Record<typeof pageFeatures[number],z.ZodOptional<z.ZodBoolean>>)
const host=z.string().max(253).regex(/^[a-z0-9.:[\]-]+$/)
const settingsSchema=z.object({
  on:z.boolean().optional(),lang:z.enum(['hi','en']).optional(),theme:z.enum(['light','dark','system']).optional(),
  sites:z.record(host,site).optional(),blocklist:z.array(host).max(1000).optional(),managedBlocklist:z.array(host).max(1000).optional(),
  overlay:z.string().regex(/^#[a-f\d]{6}$/i).optional(),spacing:z.number().min(1.3).max(2.8).optional(),
  pins:z.array(z.string().max(30)).max(40).optional(),shortcuts:z.record(z.string().max(30),z.string().max(50)).optional(),
  layout:z.enum(['grid','list']).optional(),readingProfiles:z.record(host,z.object({overlay:z.string().regex(/^#[a-f\d]{6}$/i),spacing:z.number().min(1.3).max(2.8)})).optional(),presets:z.array(z.object({name:z.string().max(60),site})).max(100).optional(),
})
const backupSchema=z.object({format:z.literal('webfreedom-backup'),version:z.literal(2),created:z.number().int(),settings:settingsSchema,items:z.array(itemSchema).max(20_000)})
const legacySchema=z.object({settings:settingsSchema,items:z.array(itemSchema.extend({deleted:z.boolean().optional()})).max(20_000)})
export async function exportBackup(password?:string){
  const {siteGrants,recent,welcomed,...settings}=await getSettings()
  const snapshot={format:'webfreedom-backup',version:2,created:Date.now(),settings,items:await entries()}
  if(new TextEncoder().encode(JSON.stringify(snapshot)).byteLength>22_000_000)throw new Error('Backups are limited to 22 MB. Export or remove large items first.')
  return JSON.stringify(password?await seal(snapshot,password,'user backup'):snapshot,null,2)
}
export async function restoreBackup(file:File,password?:string) {
  if(!file.size||file.size>32_000_000)throw new Error('Choose a JSON backup no larger than 32 MB.')
  let data:unknown
  try{data=JSON.parse(await file.text())}catch{throw new Error('This file is not valid JSON.')}
  if(data&&typeof data==='object'&&'encryption' in data)data=await unseal(data,password??'','user backup')
  let settings,items
  if(data&&typeof data==='object'&&'version' in data){
    const valid=backupSchema.safeParse(data)
    if(!valid.success)throw new Error('Unsupported backup version or damaged records.')
    ;({settings,items}=valid.data)
  }else{
    const previous=legacySchema.safeParse(data)
    if(!previous.success)throw new Error('This file is not a WebFreedom backup.')
    settings=previous.data.settings;items=previous.data.items.filter(row=>!row.deleted)
  }
  const current=await getSettings()
  const patch={...settings,sites:{...current.sites,...settings.sites},readingProfiles:{...current.readingProfiles,...settings.readingProfiles},blocklist:[...new Set([...current.blocklist,...settings.blocklist??[]])],
    managedBlocklist:[...new Set([...current.managedBlocklist,...settings.managedBlocklist??[]])]} as Partial<Settings>
  const result=await mergeBackup(items)
  const response=await chrome.runtime.sendMessage({type:'SETTINGS',patch})
  if(!response?.ok)throw new Error('Library items were restored. Preferences could not be applied.')
  return result
}
export async function storageSize(){
  const rows=await entries(true)
  const encoded=new TextEncoder()
  const local=await chrome.storage.local.getBytesInUse(null)
  const detail=Object.fromEntries(Object.keys(categories).map(kind=>[kind,{count:0,bytes:0}])) as Record<Item['kind'],{count:number;bytes:number}>
  for(const row of rows){
    const bucket=detail[row.kind]
    if(!bucket)continue
    if(!row.deleted)bucket.count++
    bucket.bytes+=encoded.encode(JSON.stringify(row)).byteLength
  }
  return {local,detail}
}

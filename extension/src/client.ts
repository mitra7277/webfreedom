import type {Item, PageData} from './model'
export const apiBase = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/,'')
export const firebaseKey = import.meta.env.VITE_FIREBASE_API_KEY
export type Plan = {id:string;name:string;amount:number;mode:'subscription'|'payment';description:string;credits?:number}
export type PublicConfig = {plans:Plan[]; blocklist:string[]; features:Record<string,boolean>; announcement:string; changelog:string; studentPercent:number; referralDays:number}
export type Entitlement = {plan:string; premium:boolean; cloud:boolean; until:number; remaining:number; trialUsed:boolean;
  referralCode:string; student:boolean; credits:number; team?:{owner:string; seats:number; members:string[]}; billing:Array<{id:string;amount:number;type:string;when:number}>}
export type Identity = {email:string;verified:boolean; token:()=>Promise<string>}
export type Api = <T>(route:string, init?:RequestInit) => Promise<T>
export function post(body:unknown):RequestInit { return {method:'POST',body:JSON.stringify(body)} }
export async function request<T>(route:string, init?:RequestInit, identity?:Identity|null):Promise<T> {
  if (!apiBase) throw new Error('Online services require a configured deployment.')
  const headers = new Headers(init?.headers)
  if (init?.body) headers.set('Content-Type','application/json')
  if (identity) headers.set('Authorization','Bearer ' + await identity.token())
  const response = await fetch(apiBase + '/api' + route,{...init,headers,cache:'no-store',signal:AbortSignal.timeout(85_000)})
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error ?? 'The service is temporarily unavailable.')
  return body as T
}
export async function background<T>(message:object):Promise<T> {
  const response = await chrome.runtime.sendMessage(message)
  if (!response?.ok) throw new Error(response?.error ?? 'The extension service did not respond.')
  return response.data as T
}
export async function pageMessage<T>(tabId:number, message:object):Promise<T> {
  let answer
  try { answer = await chrome.tabs.sendMessage(tabId,message,{frameId:0}) }
  catch {
    await chrome.scripting.executeScript({target:{tabId,allFrames:true},files:['content.js']})
    await chrome.tabs.sendMessage(tabId,{type:'REFRESH'},{frameId:0})
    answer = await chrome.tabs.sendMessage(tabId,message,{frameId:0})
  }
  if (!answer?.ok) throw new Error(answer?.error ?? 'The page tools could not connect.')
  return answer.data as T
}
export function download(name:string, content:string, mime='text/plain') {
  const url = URL.createObjectURL(new Blob([content],{type:mime}))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url),1000)
}
export type ToolProps = {
  busy:boolean; premium:boolean; lang:'en'|'hi'; identity:Identity|null; ent:Entitlement|null; config:PublicConfig|null; api:Api;
  go:(id:string)=>void; toast:(text:string)=>void; task:(fn:()=>Promise<unknown>)=>void;
  extract:()=>Promise<PageData>; page:(message:object)=>Promise<unknown>;
  save:(row:Item)=>Promise<void>; remove:(row:Item)=>Promise<void>; rows:Item[]; host:string; tab:chrome.tabs.Tab|null;
}

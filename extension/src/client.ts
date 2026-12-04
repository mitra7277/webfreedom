import type {Item,PageData,Settings} from './model'
import type {LicenseState,PremiumFeature} from '../../shared/license.mjs'
import type {AITask} from './providers'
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
  busy:boolean;lang:'en'|'hi';license:LicenseState;can:(feature:PremiumFeature)=>boolean;
  go:(id:string)=>void;toast:(text:string)=>void;task:(fn:()=>Promise<unknown>)=>void;
  extract:()=>Promise<PageData>;page:(message:object)=>Promise<unknown>;
  save:(row:Item)=>Promise<void>;remove:(row:Item)=>Promise<void>;rows:Item[];host:string;tab:chrome.tabs.Tab|null;
  refreshRows:()=>Promise<void>;refreshLicense:()=>Promise<void>;settings:Settings;update:(next:Partial<Settings>)=>Promise<unknown>;
  ai:(task:AITask,text:string,target?:string)=>Promise<{text:string;input:number;output:number;estimated:boolean}>;
}

import {seal,unseal,type Sealed} from '../../shared/seal.mjs'
import type {PremiumFeature} from '../../shared/license.mjs'
import {localDelete,localGet,localSet,localUpdate} from './data'
import {getLicense} from './license'
import {aiDefaults,estimateTokens,providerRequest,providerResult,validateAI,type AIConfig,type AITask,type Provider} from './providers'

type Credential={key:string;scope:string}
const configKey='ai-config'
const sessionKey='aiSessionCredential'
const vaultKey='ai-credential-vault'
const historyKey='ai-usage'
export type AIHistory={id:string;when:number;provider:Provider;model:string;task:AITask;status:'sent'|'success'|'failed';input:number;output:number;estimated:boolean}
type Usage={date:string;count:number;history:AIHistory[]}
const featureFor:Partial<Record<AITask,PremiumFeature>>={translate:'translation',study:'practice',code:'coding',compare:'compare',cards:'flashcards',tags:'research'}
export const loadAI = async()=>await localGet<AIConfig>(configKey)??aiDefaults
const scope=(config:AIConfig)=>config.provider+':'+validateAI(config).url
export async function saveAI(config:AIConfig) {
  validateAI(config)
  const existing=await loadAI()
  if(scope(existing)!==scope(config))await chrome.storage.session.remove(sessionKey)
  await localSet(configKey,config)
}
export async function saveCredential(config:AIConfig,key:string,passphrase?:string){
  if(key.length<1||key.length>4096||/[\r\n]/.test(key))throw new Error('Enter a valid API key.')
  await chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
  const value={key,scope:scope(config)}
  if(passphrase)await localSet(vaultKey,await seal(value,passphrase,'AI credential'))
  else await localDelete(vaultKey)
  await chrome.storage.session.set({[sessionKey]:value})
}
export async function unlockCredential(config:AIConfig,passphrase:string) {
  const vault=await localGet<Sealed>(vaultKey)
  if(!vault)throw new Error('No encrypted API key is saved.')
  const credential=await unseal(vault,passphrase,'AI credential',8000) as Partial<Credential>
  if(typeof credential?.key!=='string'||credential.scope!==scope(config))throw new Error('This key belongs to a different provider or endpoint.')
  await chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
  await chrome.storage.session.set({[sessionKey]:credential})
}
export async function credentialStatus(config:AIConfig){
  const [vault,session]=await Promise.all([localGet(vaultKey),chrome.storage.session.get(sessionKey)])
  return {encrypted:!!vault,unlocked:(session[sessionKey] as Credential|undefined)?.scope===scope(config)}
}
export async function clearCredential(){await Promise.all([localDelete(vaultKey),chrome.storage.session.remove(sessionKey)])}
export async function lockCredential(){await chrome.storage.session.remove(sessionKey)}
export const usageHistory=async()=> (await localGet<Usage>(historyKey))?.history??[]
export async function clearHistory(){
  await localUpdate<Usage>(historyKey,current=>({date:current?.date??'',count:current?.count??0,history:[]}))
}
async function readResponse(response:Response) {
  const stream=response.body?.getReader()
  if(!stream)throw new Error('The provider returned an empty response.')
  let total=0
  const decode=new TextDecoder()
  const parts:string[]=[]
  try{
    for(;;){const chunk=await stream.read();if(chunk.done)break
      total+=chunk.value.byteLength
      if(total>1_500_000)throw new Error('The provider response exceeded the size limit.')
      parts.push(decode.decode(chunk.value,{stream:true}))
    }
    parts.push(decode.decode())
    return JSON.parse(parts.join(''))
  }finally{await stream.cancel().catch(()=>{})}
}
function providerError(status:number) {
  if(status===401||status===403)return 'Authentication failed. Check the key, provider permissions and model access.'
  if(status===429)return 'The provider rate limit or credit balance was reached.'
  if(status===404)return 'The provider could not find this model or endpoint.'
  if(status===400)return 'The provider rejected the model settings or request size.'
  if(status===402)return 'Your provider requires a payment or credit balance.'
  return 'The provider returned HTTP '+status+'.'
}
export async function sendAI(task:AITask,text:string,target?:string) {
  const state=await getLicense()
  const feature=featureFor[task]
  if(state.status!=='active'||!state.license?.features.includes('ai')||(feature&&!state.license.features.includes(feature)))throw new Error('A signed license for this AI workflow is required.')
  const config=await loadAI()
  if(!text.trim()||text.length>config.maxInput)throw new Error('Enter up to '+config.maxInput.toLocaleString()+' characters for this provider.')
  const where=validateAI(config)
  if(!await chrome.permissions.contains({origins:[where.origin]}))throw new Error('Grant access to this provider in AI Settings first.')
  const stored=(await chrome.storage.session.get(sessionKey))[sessionKey] as Credential|undefined
  const key=stored?.scope===scope(config)?stored.key:''
  if(!key&&!where.local&&config.provider!=='custom')throw new Error('Add or unlock your provider key in AI Settings.')
  const request=providerRequest(config,key,task,text,target)
  const now=Date.now(),date=new Date(now).toISOString().slice(0,10)
  const id=crypto.randomUUID()
  const entry:AIHistory={id,when:now,provider:config.provider,model:config.model,task,status:'sent',input:estimateTokens(text),output:0,estimated:true}
  await localUpdate<Usage>(historyKey,current=>{
    const count=current?.date===date?current.count:0
    if(count>=config.daily)throw new Error('Your local daily request limit is reached.')
    return {date,count:count+1,history:[entry,...(current?.history??[])].slice(0,100)}
  })
  const finish=(patch:Partial<AIHistory>)=>localUpdate<Usage>(historyKey,current=>{
    if(!current)return {date,count:0,history:[]}
    return {...current,history:current.history.map(item=>item.id===id?{...item,...patch}:item)}
  })
  try{
    const response=await fetch(request.url,{method:'POST',headers:request.headers,body:JSON.stringify(request.body),
      cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(45_000)})
    if(!response.ok){await response.body?.cancel();throw new Error(providerError(response.status))}
    const result=providerResult(config.provider,await readResponse(response),text)
    await finish({status:'success',input:result.input,output:result.output,estimated:result.estimated})
    return result
  }catch(error){
    await finish({status:'failed'}).catch(()=>{})
    if(error instanceof TypeError)throw new Error('Could not reach the provider. Check permissions, endpoint, connection and local Ollama configuration.')
    if(error instanceof DOMException&&(error.name==='TimeoutError'||error.name==='AbortError'))throw new Error('The provider took too long to respond.')
    if(error instanceof SyntaxError)throw new Error('The provider returned an invalid response.')
    throw error
  }
}

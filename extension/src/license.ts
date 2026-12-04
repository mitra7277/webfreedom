import {validPublicKey,verifyLicense,type LicenseEnvelope,type LicenseState,type LicensePlan} from '../../shared/license.mjs'

export const localPlans:Record<LicensePlan,{name:string;amount:number;term:string}> = {
  monthly:{name:'Pro Monthly',amount:9900,term:'month'},
  yearly:{name:'Pro Yearly',amount:79900,term:'year'},
  lifetime:{name:'Pro Lifetime',amount:149900,term:'one time'},
}
export type Catalog = {publicKey:JsonWebKey|null;pricing:Partial<Record<LicensePlan,{amount:number;checkout?:string}>>}
let config:Promise<Catalog>|undefined
export function catalog() {
  config ??= fetch(chrome.runtime.getURL('publisher.json')).then(async response=>{
    if(!response.ok)throw new Error('Missing publisher configuration.')
    const value=await response.json() as Catalog
    return {publicKey:validPublicKey(value.publicKey)?value.publicKey:null,pricing:value.pricing??{}}
  }).catch(()=>({publicKey:null,pricing:{}}))
  return config
}
export async function deviceCode() {
  const values=await chrome.storage.local.get('installationId')
  if(typeof values.installationId==='string')return values.installationId
  const generated=await chrome.runtime.sendMessage({type:'DEVICE_CODE'})
  if(!generated?.ok||typeof generated.data!=='string')throw new Error('The installation code is unavailable.')
  return generated.data as string
}
export async function getLicense():Promise<LicenseState> {
  const [{licenseEnvelope,installationId},config]=await Promise.all([chrome.storage.local.get(['licenseEnvelope','installationId']),catalog()])
  if(!licenseEnvelope)return {status:config.publicKey?'free':'unconfigured'}
  return verifyLicense(licenseEnvelope,config.publicKey,{device:typeof installationId==='string'?installationId:undefined})
}
export async function importLicense(input:File) {
  if(input.size>8192)throw new Error('Choose a license file of 8 KB or less.')
  const envelope=JSON.parse(await input.text()) as LicenseEnvelope
  const state=await verifyLicense(envelope,(await catalog()).publicKey,{device:await deviceCode()})
  if(state.status!=='active')throw new Error(licenseMessage(state.status))
  await chrome.storage.local.set({licenseEnvelope:envelope})
  return state
}
export function licenseMessage(status:LicenseState['status']) {
  return {
    active:'License verified offline.',free:'Free plan',expired:'The signed license has expired.',
    device:'This license belongs to another installation.',
    clock:'The issue date is in the future. Check the device clock.',
    invalid:'The file or signature is invalid for this publisher.',
    unconfigured:'This build has no publisher verification key. Use a publisher-configured build to activate Pro.',
  }[status]
}

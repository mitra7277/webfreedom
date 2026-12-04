export const premiumFeatures = Object.freeze([
  'ai','ocr','pdf','clipboard','notes','search','translation','flashcards','practice','coding','speech','compare',
  'presets','shortcuts','profiles','exports','sessions','stats','layout','encryptedBackup','research','snippets',
])
export const planIds = Object.freeze(['monthly','yearly','lifetime'])
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8',{fatal:true})
const uniqueId = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
const domainKey = 'webfreedom-pro/v2/license/'

export function encode64(bytes) {
  let binary = ''
  for(let start=0;start<bytes.length;start+=8192) binary += String.fromCharCode(...bytes.subarray(start,start+8192))
  return btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
export function decode64(text) {
  if(typeof text!=='string'||!/^[A-Za-z0-9_-]+$/.test(text)||text.length%4===1)throw new Error('Invalid base64url data.')
  return Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')),character=>character.charCodeAt(0))
}
export function validPublicKey(key) {
  return key!==null&&typeof key==='object'&&key.kty==='EC'&&key.crv==='P-256'
    && typeof key.x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(key.x)
    && typeof key.y==='string'&&/^[A-Za-z0-9_-]{43}$/.test(key.y)&&!Object.hasOwn(key,'d')
}
export function parsePayload(value) {
  if(!value||typeof value!=='object'||Array.isArray(value)||value.version!==1||!uniqueId.test(value.id)
    || !planIds.includes(value.plan)||!Number.isSafeInteger(value.issuedAt)||value.issuedAt<0
    || (value.plan==='lifetime'?value.expiresAt!==null:!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=value.issuedAt)
    || !Array.isArray(value.features)||!value.features.length||value.features.length>premiumFeatures.length
    || new Set(value.features).size!==value.features.length||!value.features.every(feature=>premiumFeatures.includes(feature))
    ||(value.device!==undefined&&!uniqueId.test(value.device))
    ||Object.keys(value).some(key=>!['version','id','plan','issuedAt','expiresAt','features','device'].includes(key))) {
    throw new Error('Unsupported or malformed license payload.')
  }
  return value
}
export async function signLicense(payload,privateKey) {
  const encoded=encode64(encoder.encode(JSON.stringify(parsePayload(payload))))
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,encoder.encode(domainKey+encoded))
  return {payload:encoded,signature:encode64(new Uint8Array(signature))}
}
export async function verifyLicense(envelope,key,{now=Date.now(),device}={}) {
  try {
    if(!envelope||typeof envelope!=='object'||Object.keys(envelope).length!==2
      || typeof envelope.payload!=='string'||envelope.payload.length>6144
      || typeof envelope.signature!=='string'||envelope.signature.length!==86)throw new Error('Malformed envelope.')
    if(!validPublicKey(key))return {status:'unconfigured'}
    const publicKey=await crypto.subtle.importKey('jwk',{kty:key.kty,crv:key.crv,x:key.x,y:key.y},{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
    if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,decode64(envelope.signature),encoder.encode(domainKey+envelope.payload)))return {status:'invalid'}
    const license=parsePayload(JSON.parse(decoder.decode(decode64(envelope.payload))))
    if(license.device&&license.device!==device)return {status:'device',license}
    if(license.issuedAt>now+5*60_000)return {status:'clock',license}
    if(license.expiresAt!==null&&license.expiresAt<=now)return {status:'expired',license}
    return {status:'active',license}
  } catch {return {status:'invalid'}}
}

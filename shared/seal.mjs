import {encode64,decode64} from './license.mjs'
const encoder=new TextEncoder()
const decoder=new TextDecoder('utf-8',{fatal:true})
const iterations=600_000
async function derive(passphrase,salt,usage) {
  if(typeof passphrase!=='string'||passphrase.length<12||passphrase.length>1024)throw new Error('Use a passphrase with 12–1024 characters.')
  const secret=await crypto.subtle.importKey('raw',encoder.encode(passphrase),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},secret,{name:'AES-GCM',length:256},false,[usage])
}
export async function seal(value,passphrase,purpose) {
  const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12))
  const key=await derive(passphrase,salt,'encrypt')
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('WebFreedom Pro/'+purpose+'/v1')},key,encoder.encode(JSON.stringify(value)))
  return {encryption:'AES-256-GCM',version:1,salt:encode64(salt),iv:encode64(iv),ciphertext:encode64(new Uint8Array(ciphertext))}
}
export async function unseal(value,passphrase,purpose,maxBytes=24_000_000) {
  if(!value||typeof value!=='object'||value.encryption!=='AES-256-GCM'||value.version!==1
    ||typeof value.ciphertext!=='string'||value.ciphertext.length>Math.ceil(maxBytes*4/3)+64)throw new Error('Unrecognized or oversized encrypted file.')
  if(typeof value.salt!=='string'||value.salt.length!==22||typeof value.iv!=='string'||value.iv.length!==16)throw new Error('Invalid encryption parameters.')
  const salt=decode64(value.salt),iv=decode64(value.iv)
  if(salt.length!==16||iv.length!==12)throw new Error('Invalid encryption parameters.')
  const key=await derive(passphrase,salt,'decrypt')
  try {
    const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode('WebFreedom Pro/'+purpose+'/v1')},key,decode64(value.ciphertext))
    return JSON.parse(decoder.decode(plaintext))
  } catch {throw new Error('Could not decrypt this file. Check the passphrase and file integrity.')}
}

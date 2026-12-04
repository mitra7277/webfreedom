export type Sealed = {encryption:'AES-256-GCM';version:1;salt:string;iv:string;ciphertext:string}
export function seal(value:unknown,passphrase:string,purpose:string):Promise<Sealed>
export function unseal(value:unknown,passphrase:string,purpose:string,maxBytes?:number):Promise<unknown>

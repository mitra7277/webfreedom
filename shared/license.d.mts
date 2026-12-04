export const premiumFeatures: readonly ['ai','ocr','pdf','clipboard','notes','search','translation','flashcards','practice','coding','speech','compare','presets','shortcuts','profiles','exports','sessions','stats','layout','encryptedBackup','research','snippets']
export type PremiumFeature = typeof premiumFeatures[number]
export type LicensePlan = 'monthly'|'yearly'|'lifetime'
export type LicenseEnvelope = {payload:string;signature:string}
export type LicensePayload = {version:1;id:string;plan:LicensePlan;issuedAt:number;expiresAt:number|null;features:PremiumFeature[];device?:string}
export type LicenseState = {status:'active'|'invalid'|'expired'|'clock'|'device'|'unconfigured'|'free';license?:LicensePayload}
export const planIds: readonly LicensePlan[]
export function encode64(bytes:Uint8Array):string
export function decode64(value:unknown):Uint8Array<ArrayBuffer>
export function validPublicKey(key:unknown):key is JsonWebKey
export function parsePayload(value:unknown):LicensePayload
export function signLicense(payload:unknown,privateKey:CryptoKey):Promise<LicenseEnvelope>
export function verifyLicense(envelope:unknown,key:unknown,options?:{now?:number;device?:string}):Promise<LicenseState>

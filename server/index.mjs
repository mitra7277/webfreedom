import {applicationDefault,initializeApp} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
import {getFirestore} from 'firebase-admin/firestore'
import Stripe from 'stripe'
import {makeApp} from './app.mjs'

const env=process.env
let db,auth
const projectId=env.FIREBASE_PROJECT_ID
if(projectId){
  const firebase=initializeApp({projectId,...(env.FIRESTORE_EMULATOR_HOST&&env.FIREBASE_AUTH_EMULATOR_HOST?{}:{credential:applicationDefault()})})
  db=getFirestore(firebase);auth=getAuth(firebase)
}
if(env.NODE_ENV==='production'){
  const missing=['FIREBASE_PROJECT_ID','IDENTITY_HASH_KEY','PUBLIC_BASE_URL','EXTENSION_ORIGINS','VITE_FIREBASE_API_KEY','VITE_FIREBASE_AUTH_DOMAIN','VITE_FIREBASE_PROJECT_ID','VITE_FIREBASE_APP_ID'].filter(key=>!env[key])
  if(missing.length)throw new Error('Missing production configuration: '+missing.join(', '))
  if(env.IDENTITY_HASH_KEY.length<32)throw new Error('IDENTITY_HASH_KEY must have at least 32 characters.')
  if(!env.PUBLIC_BASE_URL.startsWith('https://'))throw new Error('Production requires an HTTPS public URL.')
  if(env.FIRESTORE_EMULATOR_HOST||env.FIREBASE_AUTH_EMULATOR_HOST)throw new Error('Firebase emulators cannot be used in production.')
  if(env.STRIPE_SECRET_KEY&&!env.STRIPE_WEBHOOK_SECRET)throw new Error('Configure the Stripe signing secret.')
}
const stripe=env.STRIPE_SECRET_KEY?new Stripe(env.STRIPE_SECRET_KEY,{timeout:14000,maxNetworkRetries:2}):null
const app=makeApp({db,auth,stripe,env})
app.listen(Number(env.PORT||3000),'0.0.0.0',()=>console.log('WebFreedom Pro API is listening.'))

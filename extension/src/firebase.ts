import {initializeApp} from 'firebase/app'
import {getAuth, onAuthStateChanged, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, reload, type User} from 'firebase/auth/web-extension'
import type {Identity} from './client'
const app = initializeApp({
  apiKey:import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId:import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId:import.meta.env.VITE_FIREBASE_APP_ID,
})
const auth = getAuth(app)
function identity(user:User|null):Identity|null {
  return user?.email ? {email:user.email,verified:user.emailVerified,token:()=>user.getIdToken()} : null
}
export const watch = (next:(user:Identity|null)=>void) => onAuthStateChanged(auth,user => next(identity(user)))
export async function enter(email:string,password:string,create:boolean) {
  if (create) {
    const result = await createUserWithEmailAndPassword(auth,email,password)
    await sendEmailVerification(result.user)
  } else await signInWithEmailAndPassword(auth,email,password)
}
export const reset = (email:string) => sendPasswordResetEmail(auth,email)
export const exit = () => signOut(auth)
export async function refreshIdentity() {
  if (auth.currentUser) { await reload(auth.currentUser); await auth.currentUser.getIdToken(true) }
  return identity(auth.currentUser)
}
export async function resend() { if (auth.currentUser) await sendEmailVerification(auth.currentUser) }

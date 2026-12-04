import assert from 'node:assert/strict'
import {once} from 'node:events'
import {initializeApp,deleteApp} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
import {getFirestore} from 'firebase-admin/firestore'
import {makeApp} from '../server/app.mjs'

const projectId='demo-webfreedom'
assert(process.env.FIREBASE_AUTH_EMULATOR_HOST&&process.env.FIRESTORE_EMULATOR_HOST,'Run with Firebase emulators:exec.')
const firebase=initializeApp({projectId})
const auth=getAuth(firebase), db=getFirestore(firebase)
const env={IDENTITY_HASH_KEY:'local-fixture-only-random-independent-identity-hash-key'}
const api=makeApp({db,auth,env,generateText:async({text})=>'Fixture summary: '+text}).listen(0,'127.0.0.1')
await once(api,'listening')
const endpoint='http://127.0.0.1:'+api.address().port+'/api'
const authEndpoint='http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST
const email='garden-'+crypto.randomUUID()+'@example.com'
const password='emulator-only-password'
const body=value=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)})
const authRequest=async(method,value)=>{
  const result=await fetch(authEndpoint+'/identitytoolkit.googleapis.com/v1/accounts:'+method+'?key=emulator-key',body(value))
  const data=await result.json()
  assert.equal(result.status,200,JSON.stringify(data))
  return data
}
const request=(route,token,data)=>{
  const init=data===undefined?{method:'GET'}:body(data)
  return fetch(endpoint+route,{...init,headers:{...init.headers,Authorization:'Bearer '+token}})
}
try {
  const created=await authRequest('signUp',{email,password,returnSecureToken:true})
  assert.equal((await request('/me',created.idToken)).status,403)
  await authRequest('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:created.idToken})
  const codes=await(await fetch(authEndpoint+'/emulator/v1/projects/'+projectId+'/oobCodes')).json()
  const code=codes.oobCodes.find(entry=>entry.email===email&&entry.requestType==='VERIFY_EMAIL')
  await authRequest('update',{oobCode:code.oobCode})
  const signed=await authRequest('signInWithPassword',{email,password,returnSecureToken:true})
  assert.equal((await request('/me',signed.idToken)).status,200)
  const trials=await Promise.all([request('/trial',signed.idToken,{}),request('/trial',signed.idToken,{})])
  assert.deepEqual(trials.map(result=>result.status).sort(),[200,409])
  const grant=await(await request('/me',signed.idToken)).json()
  assert.equal(grant.plan,'trial')
  const record={id:crypto.randomUUID(),kind:'note',text:'Emulator note',title:'Garden sketch',updated:Date.now(),created:Date.now()}
  const saved=await request('/sync',signed.idToken,{items:[record]})
  assert.equal(saved.status,200)
  const stored=await db.collection('libraries').doc(signed.localId).get()
  assert.equal(stored.data().items[0].text,record.text)
  assert.equal((await request('/admin/config',signed.idToken)).status,403)
  await auth.setCustomUserClaims(signed.localId,{role:'admin'})
  const admin=await authRequest('signInWithPassword',{email,password,returnSecureToken:true})
  assert.equal((await request('/admin/config',admin.idToken)).status,200)
  await auth.updateUser(signed.localId,{disabled:true})
  assert.equal((await request('/me',admin.idToken)).status,401)
  console.log('Firebase emulators passed: registration, email verification, sign-in, verified and disabled tokens, concurrent trial transaction, Firestore sync, custom admin claims.')
} finally {
  await new Promise(resolve=>api.close(resolve))
  await db.terminate()
  await deleteApp(firebase)
}

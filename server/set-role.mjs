import {initializeApp,applicationDefault} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
const [email,role]=process.argv.slice(2)
const projectId=process.env.FIREBASE_PROJECT_ID
if(!projectId||!email||!['admin','billing','support','none'].includes(role))throw new Error('Usage: node --env-file=.env server/set-role.mjs user@example.com admin|billing|support|none')
const auth=getAuth(initializeApp({projectId,credential:applicationDefault()}))
const user=await auth.getUserByEmail(email)
if(!user.emailVerified)throw new Error('Verify this email first.')
const {admin:previousAdmin,role:previousRole,...preserved}=user.customClaims??{}
await auth.setCustomUserClaims(user.uid,role==='none'?preserved:{...preserved,role})
await auth.revokeRefreshTokens(user.uid)
console.log('Role updated. Sign in again to refresh the session.')

# Release testing

Tested on 4 December 2026 with Node 24.22.3 and Chrome for Testing 159.0.8154.6. The source includes the test harness and all synthetic fixtures.

| Check | Coverage |
| --- | --- |
| Type check and builds | TypeScript, Vite bundles for the extension and dashboard, and MV3 service worker and content script builds. |
| Chromium installation | Installed the release manifest in a fresh profile. Verified there was no default website permission and no registered content scripts before a grant. |
| Page Unlock | Checked observed right-click blockers, independent toggles, inline and document event listeners, permitted same-origin iframe, dynamic content, protected fields, assessment exclusions and master switch. The authorized scenarios use a fixture origin in a separate test copy of the manifest. |
| Local tools | Reader, dyslexia styling, JSON formatter, regex worker, clipboard save and copy, note and clip persistence, and extraction that omits private form fields. |
| Navigation and restart | Ctrl+K palette, Hindi navigation, Pro gate, focus timer and IndexedDB state across browser restarts. |
| Local file processing | English OCR runs with network routes blocked. PDF test extracts the text layer of a generated PDF in its bundled worker. |
| Firebase emulators | Email/password signup, verification via confirmation code, sign-in, disabled token denial, custom admin claims, concurrent trial claims and Firestore sync. |
| Backend tests | Verified token enforcement, once-per-identity trial, entitlement expiry, student-domain validation, Stripe signature rejection, payment replay protection, referral qualification, AI provider adapter requests, quota enforcement, quota recovery and cloud sync tombstones. |
| Dependency audit | The Node production dependency audit reported zero known advisories at the time of testing. |

Provider fixtures verify the expected protocol and server behavior. The workspace did not contain a live Firebase project, an eligible Stripe merchant account, or production AI keys. Live checkout, payout, hosted provider latency and production rollout remain deployment checks. The desktop Chrome permission prompt, real microphone, browser-print dialog, all cross-origin embed types, minimum-version Chrome and public store submission require manual testing in the target deployment.

## Commands

```sh
npm run check
npm run build
npm test
npx playwright install chromium --no-shell
npm run test:browser
npm audit --omit=dev
firebase emulators:exec --only auth,firestore --project demo-webfreedom 'node tests/firebase.emulator.mjs'
```

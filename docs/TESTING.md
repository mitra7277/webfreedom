# WebFreedom Pro 2.0 testing report

Test environment: 4 December 2026, Node 24.22.3, Chrome for Testing 159.0.8154.6, Linux. All keys, transactions, personal records and provider responses in automated tests are generated fixtures.

## Passed

Five Node test cases and thirteen Chromium scenarios passed.

| Check | Coverage |
| --- | --- |
| TypeScript and production build | Vite extension and MV3 worker bundles. Separate publisher-configured fixture build embedded only public P-256 coordinates, test prices and a hosted checkout link. |
| Node suite | P-256 signing and verification, feature-subset enforcement, expiry and local clock, tampering, wrong key and wrong device, authenticated encryption, seven provider contracts and error parsing, operator issuance, renewals, duplicate references, refunds, cancellations, CSV records and encrypted operator restore. |
| Chromium fresh install and permissions | Actual release opens without an account, website access or registered page scripts. Authorized test builds exercise right-click, independent copy/paste and selection toggles, same-origin iframe, generated DOM, assessment restrictions, sensitive form fields and master switch. |
| Chromium local usability | Reading mode, dyslexia settings, JSON and regex, clipboard history and copy, notes, article capture, Hindi navigation, command palette, focus timer and restart persistence. |
| Chromium security and storage | Invalid, expired and valid licenses in the panel, limited feature grants, local document comparison, correct provider request, fixture HTTP 401 handling, confirmation before a request, plaintext and encrypted backup, wrong backup passphrase, duplicate import, local draft, storage view and factory reset. |
| Chromium local workers | Bundled local OCR with remote network routes blocked. Bundled PDF worker extracts text from a generated PDF. |
| Chromium v1 upgrade | Loaded the actual 1.0.0 ZIP, saved a note and legacy settings, replaced files, reloaded in Chrome Developer mode, and confirmed the note, theme and pins survived while the obsolete sync flag was removed. |
| Dependency audit | Zero known advisories for full and production-only dependency graphs. |

## Failed and corrected during development

The test runs caught an operator-record import normalization issue, which was fixed. The unpacked Chrome update test initially retained the old service worker or disabled the extension when attempting to reload with Developer mode off. The final run enabled Developer mode and exercised Reload, as required for the unpacked update.

## Skipped or requiring manual deployment checks

- Live AI credentials and a live merchant checkout were unavailable. The app was tested against a loopback provider fixture and seven deterministic provider request/response contracts. Actual provider API acceptance, model availability, Ollama origin settings, transaction settlement and refunds require the operator’s accounts.
- Minimum-version Chrome, installed local speech voices, real screenshot capture, Print → Save as PDF, cross-origin iframe site grants, profile dragging and real store review require hands-on verification. Chrome 159 was used for the automated browser runs.
- The default distribution has no production publisher trust key. Pro activation was tested with a disposable generated key, using a separate test-only fixture build and the real extension license UI.

## Reproduce

```sh
npm run check
npm test
npm run build
npx playwright install chromium --no-shell
WF_V1_EXTENSION_ZIP=/path/to/version-1.zip npm run test:browser
npm audit
npm audit --omit=dev
```

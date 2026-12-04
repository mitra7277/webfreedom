# WebFreedom Pro

A Chrome Manifest V3 side panel for accessible reading, notes, research, clipboard tools and focused work. This repository contains the React and TypeScript extension, the Node/Express API, and a separate role-based dashboard. Local tools work in an unconfigured build. Accounts, AI requests, purchase verification, referrals, and paid entitlements require deployment configuration.

## Run the local build

Requires Node.js 22 or later and Chrome 120 or later.

```sh
npm ci
npm run check
npm run build
npm test
```

Open `chrome://extensions`, enable Developer mode, and load `dist/extension` as an unpacked extension. Click the toolbar action while on the target website to open the side panel and make that tab available. Choose **Allow site access** from the panel, review Chrome’s prompt, then enable the tools you want to persist for that site. Press Ctrl+K inside the panel to open the command palette. The browser-wide command defaults to Ctrl+Shift+K on Windows/Linux and Command+Shift+K on macOS.

For the complete test and release workflow:

```sh
npx playwright install chromium --no-shell
npm run release
```

The Chromium runner uses the installed Chrome for Testing binary, or one supplied via `CHROMIUM`. The source package includes prebuilt icons. Regenerating icons and store artwork requires Python and Pillow. The packaging script requires `zip` and writes deliverables to `RELEASE_OUTPUT` or `dist/release`.

## Project map

| Path | Responsibility |
| --- | --- |
| `extension/src/main.tsx` | Side panel, palette, preferences, and per-site grants |
| `extension/src/background.ts` | Content script registration, privileged messaging and Pomodoro alarms |
| `extension/src/content.ts` | Site controls, extraction and reading overlay |
| `extension/src/data.ts` | IndexedDB library and tombstones |
| `server/app.mjs` | Verified accounts, entitlements, Stripe checkout, AI quotas, cloud sync and operations |
| `server/payments.mjs` | Signature-verified webhook event handling, replay protection and fulfillment |
| `admin/` | Firebase-authenticated administration at `/admin/` |
| `tests/` | Backend fixtures and real Chromium extension tests |
| `docs/` | Deployment, QA, store listing and policy material |

## Deploy the online services

Follow [deployment and operations](docs/DEPLOYMENT.md) for Firebase, Stripe, Gemini or an OpenAI-compatible provider, extension CORS, roles, and the pre-release staging checks. See [installation](docs/INSTALLATION.md) and the [test report](docs/TESTING.md) for scope and browser limitations.

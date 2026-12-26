# WebFreedom Pro

Chrome side panel for reading, notes, OCR and research, with an optional Express service for account features and sync.

[Chrome Web Store](https://chromewebstore.google.com/detail/webfreedom-pro/kpdhijngcknecjofiibflalipoabcehi) · [Local tools](extension/src/local-tools.tsx)

![WebFreedom Pro interface](docs/webfreedom-pro.webp)

Select text in a tab, open the side panel and save a note without leaving the page. The extension keeps local tools usable even when the account service is unconfigured.

## How it works

- Use the React panel to access reading tools, OCR and notes.
- Keep local records in IndexedDB and track deletions explicitly during sync.
- Use a separate Express service for verified accounts, entitlements and cloud features. The administration interface has its own build.

```mermaid
flowchart TD
    Tab[Active tab] --> C[Content script]
    C <--> P[React side panel]
    P <--> L[(IndexedDB)]
    P -. Optional sync .-> S[Express API]
    A[Admin dashboard] --> S
```

## Run locally

Use Node.js 22.23 or later in the 22.x line and npm. From the repository root run

```sh
npm ci
npm run build
```

In Chrome 120 or later, open `chrome://extensions`, turn on Developer mode and load `dist/extension`. Open a normal web page and select the toolbar action. Review the site access prompt before granting access.

## Verify the result

```sh
npm run check
npm test
```

Save a note locally, close the side panel and reopen it. The [backend tests](tests/backend.test.mjs) use fixtures to cover roles, quotas, repeated webhook events and sync behavior.

## Code guide

See [local storage](extension/src/data.ts), [OCR](extension/src/ocr.ts), [server](server/app.mjs), [installation](docs/INSTALLATION.md) and [testing](docs/TESTING.md).

## Scope

Cloud sync, online AI and payment processing require separate configuration. The offline walkthrough needs none of those services. See the [operations guide](docs/DEPLOYMENT.md) for their boundaries.

[Earlier build and maintenance notes](https://github.com/mitra7277/webfreedom/blob/9937aa098fc716e8afdfc61f6f542ef5b2117797/README.md)

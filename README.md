# WebFreedom Pro 2.0 — Local-first Chrome workspace

WebFreedom Pro is a Manifest V3 side panel for accessible reading, web clipping, notes, developer tools and focused work. Free tools run locally without an account. A publisher-signed license unlocks eligible Pro tools offline. AI tools use an API key you supply or your own local Ollama instance.

## Build and install

Use Node.js 22.18 or later. Install the locked dependencies and build the extension.

```sh
npm ci
npm run check
npm run build
npm test
npx playwright install chromium --no-shell
npm run test:browser
```

On `chrome://extensions`, enable Developer mode and **Load unpacked** from `dist/extension`. See the [installation guide](docs/INSTALLATION.md). The prebuilt ZIP has free tools and offline license verification code. It requires the publisher to generate keys and configure a public trust anchor before a paid customer can activate a license. The public configuration also supplies optional prices and checkout links.

```sh
WF_PUBLISHER_CONFIG=/absolute/path/publisher.json npm run build
```

Run `npm run release` for the installable, source, offline admin and store packages. It uses Chrome for Testing, `zip`, Python with Pillow and DejaVu fonts for the store artwork. Set `RELEASE_OUTPUT` to choose the destination. Set `WF_V1_EXTENSION_ZIP` to exercise migration from an actual 1.0.0 ZIP.

## Project map

| Path | Responsibility |
| --- | --- |
| `extension/src/main.tsx` | Side panel, command palette, layout, and feature gates |
| `extension/src/background.ts` | Site opt-ins, migration, alarms and factory reset |
| `extension/src/content.ts` | Authorized page tools and reading controls |
| `extension/src/data.ts` | Versioned IndexedDB notes, records and private data |
| `extension/src/ai.ts` and `providers.ts` | User-authorized provider requests, key vault, usage and limits |
| `shared/` | P-256 license verification and authenticated backup encryption |
| `offline-admin/` | Publisher-operated offline license issuer and payment ledger |
| `tests/` | Browser, crypto, provider adapter and operator workflow tests |
| `docs/` | Build, installation, payments, migration, store and validation guides |

## Publisher setup

[Offline signing and license generation](docs/LICENSING.md) · [Payment links and verified issuance](docs/PAYMENTS.md) · [Migration from 1.0.0](docs/MIGRATION.md) · [QA report](docs/TESTING.md) · [Dependency audit](docs/SECURITY-AUDIT.md)

Only the publisher’s public verification key goes into a customer build. Keep signing keys and customer transaction records in a separately protected operator directory. For an overview of the buyer workflow, see the [publisher guide](docs/DEPLOYMENT.md).

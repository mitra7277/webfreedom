# Deployment and operations

## Firebase and hosting

1. Create a Firebase project and a Firestore database. Enable email/password in Firebase Authentication. Set the authorized domains and email-template URLs for your deployment. Enable email verification and configure password policy and email enumeration protection.
2. Deploy `firestore.rules` and `firestore.indexes.json` using the Firebase CLI. The API uses the Firebase Admin SDK with Application Default Credentials. Give its workload identity scoped Firebase Auth access and the Firestore roles it needs. Supply the same project ID on the server and client. Use a stable random `IDENTITY_HASH_KEY` from your secret manager to limit repeat trials and referrals. Back up the key and database separately.
3. Copy `.env.example` to `.env` and configure your HTTPS hostname and credentials. The four `VITE_FIREBASE_*` values and `VITE_API_BASE` are intentionally public and compiled into the extension. Keep Stripe and AI credentials out of every `VITE_` variable. Configure API key restrictions appropriate for Firebase Auth.
4. Build with `npm ci && npm run build`. Deploy the Node server and `dist/admin` from the same release. Run `npm start` with TLS termination at your provider. Check `/health` and `/admin/`. Configure `EXTENSION_ORIGINS` with the exact Chrome extension ID for your local staging build and final store item. Set `TRUST_PROXY` only for a known proxy topology.
5. Sign in through the product once and verify the operator email. Grant the admin role explicitly.

```sh
node --env-file=.env server/set-role.mjs operator@example.com admin
```

Roles are `admin` (all operations), `billing` (billing history and metrics), `support` (feedback queue), and `none` (revoke application roles). Role assignment revokes existing tokens. Credentials must be verified before dashboard access. Treat recent-user and revenue views as operational summaries. Reconcile settlement, tax and chargebacks against Stripe’s ledger.

## Stripe

Use a merchant account that supports INR and the necessary recurring-payment methods. Start with Stripe test mode. Configure the Billing Portal and allow subscription changes for the exact products/prices used by the app if plan changes are offered. The default checkout provisions named Stripe products/prices in INR on demand using lookup and idempotency keys. For controlled Stripe catalogs, set the `STRIPE_PRICE_*` variables and match dashboard amounts and billing intervals. For subscription upgrade recognition with fixed IDs, set the Stripe Price `wf_plan` metadata to `monthly`, `yearly` or `team`.

Point a Stripe webhook at `https://<your-host>/api/webhooks/stripe` and configure the signing secret. Subscribe to:

- `checkout.session.completed` and `checkout.session.async_payment_succeeded` for one-time orders
- `customer.subscription.created`, `customer.subscription.updated`, and `customer.subscription.deleted` for license windows
- `invoice.paid` for verified revenue and applicable referral awards
- `charge.refunded` for full one-time refunds

The browser only opens hosted Checkout or Billing Portal. The API verifies the raw webhook signature and stores event and order IDs for replay protection. A returning browser pulls its entitlement from the API. Payment and invoice records remain as bookkeeping after account deletion. For subscription refunds and disputes, reconcile the Stripe ledger and adjust the associated subscription and account as appropriate. Confirm payment rules, regional disclosures, refund terms, merchant eligibility, taxes and receipts before accepting payments.

## AI and data

Set `AI_PROVIDER=gemini` with `GEMINI_API_KEY`, or `AI_PROVIDER=openai` with the configured OpenAI-compatible endpoint and API key. Use a restricted provider key and set provider budget limits. Requests are reserved transactionally per authenticated user and provider failures restore the allowance. Requests are limited to six per minute plus daily plan balances, with extra packs applied afterward. Review provider retention and data processing terms for your account tier. The cloud library is user-initiated sync with a 750 KB / 3,000 record snapshot limit. Configure database/hosting quotas and export/backups appropriate to your deployment.

The dashboard can set licenses, feature flags, pricing, trial days, referral rewards, institutional email domains, student discount, AI pack size, changelog, announcements and additional assessment domains. The configured student percentage applies to the first invoice of a new qualifying subscription. Referral rewards require a new verified account with a distinct identity and a qualifying settled first payment. Team enrollment uses verified individual accounts and a maximum of three members plus the account owner.

## Release sign-off

- Run the build, browser and backend suites with the release dependencies. Run a staging account from registration and verification through trial, checkout, upgrade, cancellation, full refund, entitlement expiry, team seats, referral, sync, and account deletion.
- Run a Gemini or configured provider request with disposable text. Verify provider errors and concurrent quota exhaustion. Exercise provider-specific errors, Chrome Web Store origin CORS, Chrome microphone behavior, screenshot capture, print-to-PDF, viewport sizes and supported Chrome releases.
- Publish the finished privacy policy and terms on your own public HTTPS origin with real contact details. Provide the reviewer with a verified test account and instructions to reach premium functionality under sandbox payment settings.
- Install the exact release ZIP in a clean profile. Keep server secrets and deployment-specific test data out of the ZIP. Record the source revision, checksums and review outcome.

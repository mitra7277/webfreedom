# Offline administration

Run from the extracted offline admin directory. This package requires Node.js 22.18 or later and uses Node’s standard library. No setup server or network is required. It includes the same crypto modules used by the browser verifier.

```sh
node offline-admin/license-admin.mjs help
```

Set `WF_ADMIN_DIR` to a private directory outside source control. Use `WF_ADMIN_PASSPHRASE` for encrypted key and backup operations. Follow [licensing](docs/LICENSING.md) and [payment configuration](docs/PAYMENTS.md) in the operator package. A checkout success page is not evidence of a payment. Validate paid orders and refunds through the merchant separately.

The ledger and operator backups contain local transaction records. Only the signed customer license and the public publisher configuration are intended to leave that directory. Back up the encrypted key, ledger and passphrase recovery separately. Never upload the operator directory to a code repository.

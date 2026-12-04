# Offline license signing and activation

## Generate the issuer key

Work on a trusted operator computer with Node.js 22.18 or later. Extract the offline admin ZIP to an operator workspace. Choose a private storage directory outside Git worktrees and outside the directory you distribute to customers. Use a high-entropy passphrase and store it in your password manager.

```sh
export WF_ADMIN_DIR=/absolute/path/to/private-issuer
read -rs -p 'Issuer passphrase: ' WF_ADMIN_PASSPHRASE
export WF_ADMIN_PASSPHRASE
node offline-admin/license-admin.mjs init
node offline-admin/license-admin.mjs publish-config --out /absolute/path/publisher.json
unset WF_ADMIN_PASSPHRASE
```

Changing environments or losing the signing key prevents you from renewing licenses for builds pinned to that key. Back up the encrypted key and ledger together. Keep the backup and passphrase separately. The administrator CLI uses an encrypted PKCS#8 P-256 private key in the operator directory and an encrypted AES-GCM envelope for an administrative backup.

## Build for your publisher identity

```sh
WF_PUBLISHER_CONFIG=/absolute/path/publisher.json npm run build
```

The build embeds the P-256 public coordinates and optional hosted checkout links. Never point this variable to the private PEM or a ledger. The build validates the allowed publisher fields and does not copy the supplied file wholesale. Keep the same public key over updates to preserve compatibility with issued licenses.

## Issue a license after verifying payment

Use the CLI with the operator directory and passphrase configured. Amounts are integer paise. Pass the unique merchant reference after verifying the payment on the merchant dashboard.

```sh
node offline-admin/license-admin.mjs issue --plan monthly --reference verified-merchant-reference --amount 9900 --out buyer-license.json
node offline-admin/license-admin.mjs issue --plan lifetime --reference another-verified-reference --amount 149900 --out buyer-lifetime.json
node offline-admin/license-admin.mjs list
```

Choose `--days` for timed validity. Use `--features` with comma-separated feature IDs to grant a licensed subset. The default includes all eligible features. A lifetime license has no expiration date. Send only the buyer’s signed JSON file through the channel you agreed on with that buyer. In **License Management**, the buyer can import and re-export their file.

Use `renew --id` with a fresh verified payment reference. If the current entitlement has time left, renewal extends from that date. The new signed file replaces the old one in the buyer’s extension. A lost export can be recreated using `export-license --id … --out …`.

## Optional device association

Ask the buyer for **License Management → Show installation code** and pass it to `issue --device`. This code is a random local identifier. It is not a hardware fingerprint. Reinstalling Chrome, resetting the extension or moving to another profile can change it. Verify the original purchase and issue a replacement for the new code when appropriate. If devices change often, issue an unbound license.

## Verification and inherent limits

The extension validates a versioned envelope and ECDSA P-256 / SHA-256 signature over an application-specific prefix and encoded payload. It checks the plan, ID, issue time, expiry, device code and licensed feature IDs. The panel warns as expiration approaches and rechecks while open and when focused. Provider calls reverify their required features.

Verification uses the device clock. A user with control over a clock, a browser profile or an unpacked extension can manipulate the runtime. Offline clients cannot receive revocations or detect that a license file is in use on multiple installations. Recording a refund or cancellation in the ledger does not revoke a previously issued offline license. Use short terms when prompt revocation matters. Keep your issuer key stable across releases unless rotating it is necessary. A new key requires newly signed licenses for customers.

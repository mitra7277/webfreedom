# Publisher release checklist

1. Generate an offline issuer key in your own private operator directory. Back it up and retain the public verification key for future builds. [License setup](LICENSING.md)
2. Configure eligible hosted checkout links, matching pricing and a verified payment workflow. Export `publisher.json` and pass it to the release build. [Payment setup](PAYMENTS.md)
3. Install the exact ZIP in a clean profile and test free tools, signed trial or paid licenses, expiry, backup, site permission grants, AI opt-in and a test order. [QA report](TESTING.md)
4. Replace policy placeholders with your operator identity, support address and actual payment, refund and delivery terms. Make the documents available through your listing and your chosen public documentation host. Review Chrome Web Store policies and complete its data and permission disclosures. [Store listing](STORE-LISTING.md)
5. Submit the extension ZIP only. Keep the operator’s signing key, ledger, backup and offline administrator package separate. If a reviewer needs Pro access, issue a short test license using your issuer key.

The extension has no application server to deploy. A buyer uses a locally installed extension and optionally opens a third-party checkout or sends a request to their own chosen AI provider.

# Hosted checkout with manual verification

Use your own eligible Stripe Payment Links, Razorpay Payment Links, Gumroad checkout, or another HTTPS checkout. Provider availability, business verification, payment methods, taxes, billing limits, renewals and transaction fees depend on your country, merchant account and provider. Check your agreement and product policy before accepting money.

## Configure prices and links

Set the publisher’s local ledger directory, then configure a price and public checkout URL for each plan.

```sh
node offline-admin/license-admin.mjs price --plan monthly --amount 9900 --checkout 'https://your-merchant.example/monthly'
node offline-admin/license-admin.mjs price --plan yearly --amount 79900 --checkout 'https://your-merchant.example/yearly'
node offline-admin/license-admin.mjs price --plan lifetime --amount 149900 --checkout 'https://your-merchant.example/lifetime'
node offline-admin/license-admin.mjs publish-config --out /path/to/publisher.json
WF_PUBLISHER_CONFIG=/path/to/publisher.json npm run build
```

Use the actual provider-generated links. The default display prices are ₹99 monthly, ₹799 annually and ₹1,499 lifetime. The amount, currency and billing interval on the hosted checkout must agree with the listing. Price changes require a new publisher configuration and build. Advertise recurring charges only when your checkout actually handles them.

## Fulfill an order

1. Open your merchant dashboard and verify that the payment was captured for the expected plan and amount. Record its unique order or transaction reference. A receipt screenshot or payment-success URL cannot verify payment.
2. Use the [offline admin commands](LICENSING.md) to issue the signed file. Send it directly to the confirmed customer.
3. For renewals, check the new successful charge and issue a renewed file. Handle cancellations and refunds in the merchant dashboard first, then record them locally with the CLI. Explain offline expiry and refund behavior in your terms.

This workflow needs no webhook server, cloud database or automated fulfillment. Settlement and delivery time depend on your manual process. Hosted AI is billed by the buyer’s selected provider. A Chrome extension purchase does not include AI usage credits.

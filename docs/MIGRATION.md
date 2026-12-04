# Migrate from WebFreedom Pro 1.0

## Update the same installation

Install 2.0 as an update with the same Chrome extension ID. For an unpacked installation, export a backup first. Keep the same directory path and use **Reload** on the extension’s existing entry after replacing the contents. A differently located unpacked build can have a different ID and separate data. A packaged Chrome Web Store update preserves the item’s ID.

The v2 IndexedDB upgrade keeps the `items` store and adds a separate private store. Saved notes, clips, highlights, clipboard records, study cards, snippets, sessions and focus records remain. Chrome preferences retain theme, language, pins, site profiles, approved site origins and local assessment exclusions. The v1 sync preference is removed. The extension requests deletion of the previous Firebase Auth IndexedDB and clears matching Firebase local-storage entries when the panel opens.

## Move to a different profile

Export a JSON library from v1 **Settings → Export local data**. Install v2, then select the file in **Backup and Restore**. The importer validates records, merges them with the destination library and skips duplicate IDs or matching items. New profiles ask for site permissions again. Export v2 encrypted backups when you want passphrase protection.

## Account and billing migration

V2 has no account login, cloud-library pulls or server subscription checks. Before decommissioning a previous deployment, users must sync any cloud-only material to a local profile and export it from v1. An operator must fulfill previous paid accounts by checking their merchant records and issuing signed licenses for remaining coverage. Existing payment arrangements must be managed in the old merchant dashboard. V2 does not cancel Stripe subscriptions or delete copies left on a v1 backend.

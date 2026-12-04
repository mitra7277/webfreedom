# Install WebFreedom Pro

1. Extract the extension ZIP. Open `chrome://extensions` in Chrome 120 or later.
2. Enable Developer mode, click **Load unpacked**, and select the folder containing `manifest.json`.
3. On an authorized web page, click the WebFreedom Pro toolbar button to open its side panel.
4. Choose **Allow site access** only on sites you want to use with the page tools. Enable the features you want in Page Unlock or Reading Tools.
5. Use Ctrl+K inside the panel to find features. Chrome’s browser-wide shortcut can be set in **Settings → Keyboard shortcuts**.

The free edition works without sign-in. If you already have a signed license for the publisher of this build, open **License Management → Import license**. If you receive an unconfigured build, request the publisher-configured edition. See [migration](MIGRATION.md) before changing the extension ID.

## AI setup

With a signed license that includes AI, open **AI Settings**. Choose the provider and compatible model, paste your provider key, and save. Choose **Allow provider access**, then **Test connection**. A connection test issues a small request and can incur a provider charge. Keys default to session storage. If you choose encrypted persistence, use a passphrase of at least 12 characters, and unlock it again after a browser restart. Use **Clear saved API key** to remove the stored key. Pro and AI use are separate from any provider billing.

For Ollama, start it on your computer, install your chosen model and enter its loopback URL. Configure Ollama to accept requests from this specific extension origin if Ollama reports an origin restriction. The extension does not install Ollama or expose it to your network. Custom OpenAI-compatible endpoints require HTTPS.

## Scope and limitations

- Site tools apply only on authorized ordinary web pages with a Chrome grant. Chrome internal pages, Web Store pages, PDF viewer pages, strict site sandboxes, closed shadow DOM, canvas-only text, paywalls and assessment sites have restrictions.
- A differently hosted iframe needs both the top-level and iframe-origin permission. Open a page at the frame origin to grant access.
- Local OCR recognizes English and supports PNG, JPEG and WebP, with optional rotation and contrast enhancement. The PDF tool extracts the text layer of up to 50 pages. Render image-only PDFs locally and use OCR for scanned pages.
- Use the toolbar action on the active tab and grant page access before capturing a screenshot. Text-to-speech requires a locally available Chrome/system voice. Chrome’s print dialog handles Save as PDF. Some advanced explanations and provider-specific messages remain in English.

# Installation and use

1. Extract the extension ZIP. Open Chrome 120 or later and navigate to `chrome://extensions`.
2. Turn on **Developer mode** and choose **Load unpacked**. Select the extracted directory that contains `manifest.json`.
3. Open an ordinary website you are authorized to use. Click WebFreedom Pro in Chrome’s extension menu to open its side panel. Pin the toolbar action for easier access.
4. Click **Allow site access** and review the origin in Chrome’s prompt. Enable Page Unlock or a specific reading tool. Visit **Website Settings** to revoke the grant or add assessment sites to the blocklist.
5. Open **Settings** to change language, theme and keyboard shortcuts or to export and delete your local library. The browser-wide command can be edited in Chrome’s extension shortcut settings.

The panel is packaged as a Chrome extension. It needs the browser APIs when installed. A local-only package supports free offline tools and can be rebuilt from source with your Firebase client settings and API endpoint. Users who opened a new, still unpermitted tab may need to click the toolbar action again to grant temporary active-tab access before the panel can see the URL.

## Page and device limitations

- Page tools operate on permitted HTTP or HTTPS origins. Browser-internal pages, the Chrome Web Store, built-in PDF pages and pages without an extractable text layer are outside the feature’s scope. Browser controls can be restored for ordinary HTML already available to the user. Server access restrictions, paywalls, DRM, and canvas-rendered text require their own authorized access or an accessible alternative.
- A frame on a different origin requires both top-level and frame-origin grants. Sites can also use sandboxed frames, closed shadow roots, or earlier page capture handlers. Compatibility varies. A site accepted by Chrome can still be excluded by an assessment rule.
- The reader uses a text-only view, and page-dark mode uses a CSS color filter. Highlight restoration works by matching text in accessible DOM nodes. Highlights spanning several nodes or text that has since changed may need to be recreated.
- Use the toolbar action on the active tab before capturing a screenshot. Chrome requires the temporary active-tab permission for screen capture. OCR is local and bundled for English text. Scanned PDFs without text can be processed as images in OCR after rendering them outside the extension.
- Some optional user-facing strings remain in English when Hindi is selected. Speech input uses Chrome’s speech service when available. PDF export uses Chrome’s Print dialog and **Save as PDF**.

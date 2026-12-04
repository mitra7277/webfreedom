# Chrome permission justifications

| Permission | Justification |
| --- | --- |
| `sidePanel` | Opens the workspace beside the active tab. |
| `storage` | Stores preferences, the signed license, app state and the current timer. The session credential is restricted to trusted extension contexts. |
| `scripting` | Applies bundled page controls to sites approved for page access. |
| `activeTab` | Identifies the active page after a toolbar action and allows a user-initiated tab capture. |
| `alarms` | Finishes a local focus timer while the panel is closed. |
| `clipboardRead` (optional) | Reads the clipboard after the user selects Read clipboard. |
| `tabs`, `tabGroups` (optional) | Records current-window URLs and groups on request for Save and Restore Sessions. |
| HTTP and HTTPS origins (optional) | Grants an explicitly approved site or configured AI-provider origin. Page script registration uses the separate list of page grants. Hosted providers require HTTPS. The local Ollama connector allows HTTP loopback. |

The extension uses packaged JavaScript, fonts, OCR WASM and PDF workers. No remote executable code, browser-history permission, Firebase, advertising, analytics or mandatory API access are used.

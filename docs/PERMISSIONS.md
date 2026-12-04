# Chrome permission justifications

| Permission | Purpose |
| --- | --- |
| `sidePanel` | Opens the main React workspace alongside the active tab. |
| `storage` | Persists user preferences, per-site profiles and a running timer. Saved library records use IndexedDB. |
| `scripting` | Registers and applies local accessibility and reading content scripts on origins the user has granted. |
| `activeTab` | Identifies the current page after an explicit toolbar action and allows user-triggered screenshot capture where permitted. |
| `alarms` | Completes Pomodoro sessions when the panel is closed and restores running deadlines on startup. |
| `clipboardRead` (optional) | Reads text only after the user chooses Read clipboard in the side panel. |
| `tabs`, `tabGroups` (optional) | Saves open tab URLs and group layout on request and restores saved sessions. Saved session links omit query strings and fragments. |
| HTTP and HTTPS origins (optional) | Applies tools on the origin the user chooses, including authorized frames. Every browser grant is explicit. |

The browser bundle contains all executable code, including local OCR, PDF processing and a regular-expression worker. Hosted services provide data and verified account operations. The brief requires support across ordinary sites, which is why the manifest declares HTTP and HTTPS optional host patterns.

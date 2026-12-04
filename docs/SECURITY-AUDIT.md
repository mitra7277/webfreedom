# Dependency security audit

Audit date: 4 December 2026.

| Command | Scope | Result |
| --- | --- | --- |
| `npm audit` | Locked runtime and development dependencies | 0 known advisories |
| `npm audit --omit=dev` | Locked runtime dependencies | 0 known advisories |

During development the audit flagged a low-severity Windows development-server issue in an earlier esbuild version. The lockfile was updated to esbuild 0.28.2 and both audits were rerun. The built extension uses bundled scripts. It does not start the esbuild development server.

The test suite additionally checks altered and unsigned licenses, incorrect encryption passphrases, invalid provider URLs, tracking and permission defaults, assessment exclusions, and sanitized page extraction. These checks and advisory scans do not constitute an independent penetration test or a Chrome Web Store review.

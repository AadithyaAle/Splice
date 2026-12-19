# Security policy

## Reporting a vulnerability

Please don't open a public issue for security problems. Use GitHub's [private vulnerability reporting](https://github.com/AadithyaAle/Splice/security/advisories/new) instead. We'll reply as soon as we can and credit you in the fix unless you'd rather not.

## Supported versions

Only the latest release gets security fixes.

## Handling secrets

- The Gemini API key lives in `.env`, which is git-ignored. It is compiled into local builds only; release zips never contain a key.
- The OAuth client ID and the public `key` in `manifest.json` are not secrets.
- Splice has no server. Data goes only to Google APIs and the Gemini API.

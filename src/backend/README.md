# Backend (P3): setup and testing

## One-time Google Cloud setup (Task 1)

You need a Chrome extension OAuth client ID so `chrome.identity` can sign in.

1. **Get a stable extension ID.** Run `npm run build`, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and pick `dist/`. Copy the extension ID shown on the card.
   - The ID changes if the folder moves. To pin it, click **Pack extension** once, then copy the `"key"` from the generated `.pem`'s public key into `manifest.json`. Agree this with P1 first, since `manifest.json` is theirs.
2. **Create the project.** Go to [console.cloud.google.com](https://console.cloud.google.com), create a project named `splice`.
3. **Enable APIs.** APIs & Services > Library: enable **Google Docs API**, **Google Sheets API** and **Google Drive API**.
4. **Consent screen.** APIs & Services > OAuth consent screen (Google Auth Platform): User type **External**, app name `Splice`, your email as support and developer contact. Under **Data access** add these scopes:
   - `https://www.googleapis.com/auth/documents`
   - `https://www.googleapis.com/auth/spreadsheets`
   - `https://www.googleapis.com/auth/drive.metadata.readonly`
   Under **Audience**, leave it in *Testing* and add all three team members' Google accounts as test users.
5. **Client ID.** Clients > Create client > Application type **Chrome Extension**. Paste the extension ID from step 1. Copy the client ID it gives you.
6. **Wire it in.** Replace `REPLACE_WITH_CHROME_EXTENSION_CLIENT_ID.apps.googleusercontent.com` in `manifest.json` with that client ID (tell P1, it is their file), rebuild and reload the extension.

A client ID is not a secret, so committing it in `manifest.json` is fine. Never commit API keys or `.env`.

## Quick auth check

With the extension loaded, open its service worker console (`chrome://extensions` > Splice > *service worker*) and run:

```
chrome.identity.getAuthToken({ interactive: true }).then(r => console.log(r.token ? "ok" : "no token"))
```

The first run opens Google's consent window; afterwards it should log `ok` with no prompt.

## Auth API (`auth.ts`)

| Function | Use |
| --- | --- |
| `getToken(interactive)` | Token for the manifest scopes. `true` only from a user click. |
| `isSignedIn()` | Silent check, no UI. |
| `signOut()` | Revokes the token and clears Chrome's cache. |
| `googleFetch(url, init)` | Every Google API call goes through this; retries once on 401. |
| `AuthError`, `GoogleApiError` | Error types callers can check with `instanceof`. |

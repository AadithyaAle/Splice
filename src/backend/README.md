# Backend (P3): setup and testing

## One-time Google Cloud setup (Task 1)

You need a Chrome extension OAuth client ID so `chrome.identity` can sign in.

1. **Extension ID (already fixed).** The ID is pinned by a public `"key"` that goes in `manifest.json`, so you don't need to build or load anything to get it:
   - Extension ID: `pgdbimkibecghjmgfhmnncjcmfjheagm`
   - P1 adds this line to `manifest.json` (it is their file): `"key": "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAlrl4FCPbpG8840Zhmg4DooH7Gu26MAFHH3D1na1Z7RPWyxtBqk00RGtpvSBrW1zKf3CP30jqzOFBafNib1TeOb1BO80PstYlPqnRmUTqHfNWlp2uxGOydabKb/OAx4wU2e6t9gjSTK+UtW9kwGVMpqIiUIYuDWuytfTAePBn8LSDYK4/T62E563HtPBrxpZuTYdGVMjt1i8xgVG8SQWo0iQOYiNgCXvQd+RROL+2dtAbFvq142FRlw2EZHyRiyxEncYtnbY1u59JrNfQw905TxBX+XIUk1Mg7MgLApwZS8jKRlF3BDkrRm8JOsVwZg9IC7kN0xBsTh3lyW06z9Wf0wIDAQAB"`
   - With that key, every teammate's unpacked build gets the same ID. The Chrome Web Store assigns its own ID at publish time; add that one as a second OAuth client then.
2. **Create the project.** Go to [console.cloud.google.com](https://console.cloud.google.com), create a project named `splice`.
3. **Enable APIs.** APIs & Services > Library: enable **Google Docs API**, **Google Sheets API** and **Google Drive API**.
4. **Consent screen.** APIs & Services > OAuth consent screen (Google Auth Platform): User type **External**, app name `Splice`, your email as support and developer contact. Under **Data access** add these scopes:
   - `https://www.googleapis.com/auth/documents`
   - `https://www.googleapis.com/auth/spreadsheets`
   - `https://www.googleapis.com/auth/drive.metadata.readonly`
   Under **Audience**, leave it in *Testing* and add all three team members' Google accounts as test users.
5. **Client ID.** Clients > Create client > Application type **Chrome Extension**. Paste `pgdbimkibecghjmgfhmnncjcmfjheagm` as the item ID. Copy the client ID it gives you.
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

## Read API (Phase 2)

| Function | Returns | Notes |
| --- | --- | --- |
| `listDocs()` | `DocSummary[]` | Pinned first, then up to 25 most recently modified Docs/Sheets. `textSample` is the first ~300 chars of a Doc or the top rows of a Sheet. |
| `readDoc(docId)` | `RawDocRead` | `raw` is the unchanged `documents.get` response; `revisionId` comes from it. |
| `readSheet(docId)` | `RawDocRead` | `raw` holds `properties` + `sheets` (from `spreadsheets.get`) and `valueRanges` (from `values.batchGet`, every tab), unchanged. `revisionId` is the Drive file `version`. |

## Write API (Phase 3)

| Function | Returns | Notes |
| --- | --- | --- |
| `writeDoc(plan)` | `InsertResult` | One `batchUpdate`: insert `formattedText` at `insertIndex`, set the new paragraph's named style, create or drop bullets (an inherited list is kept so numbering continues), clear copied bold/italic/link, link the citation URL. Returns `conflict` if the doc's revision differs from `plan.baseRevisionId`. `insertedRange` is the exact inserted text. |
| `writeSheet(plan)` | `InsertResult` | One `values.append` (RAW, so `=...` stays text) ordered by the live header row. `insertedRange.rowIndex` is the 1-based row number. `revisionAfter` is the Drive file version. |

## Undo and storage (Phase 4)

| Function | Notes |
| --- | --- |
| `undoLast()` | Reverts the newest insert. Docs: checks the revision is still the one right after the insert, then deletes exactly the inserted text (keeping the previous paragraph's style). Sheets: deletes the appended row if it is unchanged and still the last row. If the file was edited since, returns `conflict` and changes nothing. Returns `error` with "Nothing to undo." on an empty stack. |
| `storage.setPin(docId, pinned)` | Returns the new pin list. |
| `storage.getCitationToggle()` / `setCitationToggle(enabled)` | Remembered across sessions. |
| `storage.getUndoStack()` | Newest first, last 20 kept. Writers record entries automatically. |

## Testing checklist (real test Doc + Sheet)

0. Until the message router is wired, the service worker must import the test hook: add `import "@backend/devConsole";` at the top of `src/frontend/background.ts` (P1's file; local only, don't commit). Rebuild, reload, and call everything below as `await splice.<name>(...)` in the service worker console.
1. Run `await splice.getToken(true)` once to sign in.
2. `listDocs()` shows your test Doc and Sheet with samples.
3. `readDoc(id)` / `readSheet(id)` return `revisionId` and raw data.
4. Build a `PlacementPlan` by hand (see `src/shared/mocks/placementPlan.json`, swap in the real `docId` and `baseRevisionId`) and call `writeDoc` / `writeSheet`. Check surrounding formatting is unchanged.
5. `undoLast()` restores the exact previous state. Edit the doc after an insert and confirm undo returns `conflict` instead.

## Create a doc

`createDoc(title, kind = "doc")` creates an empty Google Doc (`documents.create`) or Sheet (`spreadsheets.create`) in the user's Drive and returns it as a `DocSummary` (`pinned: false`, empty `textSample`). A blank title becomes "Untitled Splice doc". The panel can pass the result straight to `PARSE_DOC`; an empty Doc gets the snippet at the top. Wiring it to the panel needs a `CREATE_DOC` message in `src/shared/messages.ts` (pending team OK).

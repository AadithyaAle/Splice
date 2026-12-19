# Using Splice

This guide covers installing Splice, the everyday flow, settings, and fixes for common problems. The same content is on the [documentation site](https://aadithyaale.github.io/Splice/docs.html).

## Install

You need Chrome 116 or newer (or another Chromium browser with Side Panel support).

### Option A: release zip

1. Download `splice-vX.Y.Z.zip` from the [latest release](https://github.com/AadithyaAle/Splice/releases/latest).
2. Unzip it somewhere you'll keep it. Chrome loads the extension from that folder, so don't delete it.
3. Go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the folder.
4. Pin Splice from the puzzle-piece menu so its icon is always visible.

Release zips don't contain a Gemini API key. Without one, doc ranking still works (keyword scoring), but AI placement, formatting and duplicate judgment need a key. Use Option B to add yours.

### Option B: build from source

```bash
git clone https://github.com/AadithyaAle/Splice.git
cd Splice
npm install
cp .env.example .env
# edit .env and set VITE_GEMINI_API_KEY
npm run build
```

Load the `dist/` folder as in step 3 above. After pulling new changes, run `npm run build` again and click the reload icon on the Splice card in `chrome://extensions`.

## Gemini API key

1. Open [Google AI Studio](https://aistudio.google.com/apikey) and create an API key. The free tier is enough.
2. Put it in `.env` as `VITE_GEMINI_API_KEY=...`.
3. Rebuild with `npm run build` and reload the extension.

The key is compiled into your local build, so don't share your `dist/` folder or commit `.env`.

## Everyday flow

| Step | You do | Splice does |
| --- | --- | --- |
| 1. Capture | Highlight text and press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> (Mac <kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>) | Opens the side panel with the text, page title and URL |
| 2. Sign in | Approve Google sign-in (first time only) | Gets a token for Docs, Sheets and Drive file listing |
| 3. Pick | Choose a Doc or Sheet. Use **Pin to top** for favourites | Ranks recent and pinned files by relevance |
| 4. Review | Check the preview. Turn on **Add source citation** if you want the page title and URL added | Shows where the text goes, how it's formatted, and any duplicate warning |
| 5. Insert | Click **Approve**, or **Edit** first | Makes one precise insert; nothing else in the file changes |
| 6. Undo | Press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> (Mac <kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd>) or click **Undo** | Removes the last insert if the file hasn't changed since |

You can also click the Splice toolbar icon to open the panel without capturing.

### Google Sheets

For a Sheet, Splice maps the snippet onto the existing header columns and appends one row. The preview shows the row before anything is written.

### Duplicates

If similar text already exists in the target, a warning shows the closest match. Choose **Insert anyway**, or **Cancel** and pick another doc.

### Undo safety

Splice records the file's revision before and after each insert. If someone (including you) edits the file after the insert, undo stops and tells you, rather than removing the wrong text.

## Settings

| Setting | Where |
| --- | --- |
| Hotkeys | `chrome://extensions/shortcuts` |
| Citation on/off | Toggle in the side panel (remembered) |
| Pinned docs | **Pin to top** / **Unpin** in the doc list (remembered) |
| Sign out | Remove Splice's access at [myaccount.google.com/permissions](https://myaccount.google.com/permissions) |

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Hotkey does nothing | Another extension may own it. Set a new one at `chrome://extensions/shortcuts`. |
| "Chrome doesn't let extensions read this page" | Chrome blocks extensions on `chrome://` pages and the Web Store. Copy the text from a normal page. |
| Selection inside Google Docs isn't captured | Known limitation: Docs draws its text on a canvas. Capture from the source page instead. |
| Sign-in window doesn't appear or fails | Make sure you loaded the build with the pinned ID `pgdbimkibecghjmgfhmnncjcmfjheagm`. While the Google app is in testing, your account must be a listed test user. |
| "Gemini API key is not set" | Add `VITE_GEMINI_API_KEY` to `.env`, rebuild, and reload. |
| Gemini rate-limit errors | The free tier allows only a few requests per minute. Wait a minute and retry. |
| Undo says the doc changed | The file was edited after the insert. Use Google Docs' own undo or version history. |

Still stuck? [Open an issue](https://github.com/AadithyaAle/Splice/issues/new/choose).

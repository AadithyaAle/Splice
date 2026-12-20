# Splice

**Highlight it. Splice it. Done.**

Splice is a Chrome extension that files what you find on the web into the right place in your Google Docs and Sheets. Highlight a passage and press one shortcut. Splice picks the best doc, finds the right section, matches the formatting, and shows you a preview. Nothing changes until you approve, and one key takes it back.

Fewer tabs, no copy-paste, and notes that stay tidy.

## How it works

1. **Highlight** text on any web page and press `Ctrl+Shift+S` (`Cmd+Shift+S` on Mac), or right-click and choose **Send to Splice**.
2. **Pick a destination.** The Splice side panel opens with your Google Docs and Sheets, ranked so the most relevant one is on top. Nothing fits? Create a new doc right from the panel, and use **Choose another doc** to switch at any point.
3. **Review the preview.** Splice finds the best place for the snippet, reformats it to match the surrounding content, and shows the change in context. It also warns you if similar text is already there.
4. **Approve.** Splice inserts the text precisely, without touching the rest of your document's formatting.
5. **Changed your mind?** Press `Alt+Shift+U` (`Cmd+Shift+U` on Mac) to undo the last insert.

## Features

| Feature | What it does |
| --- | --- |
| Smart doc ranking | Scores your recent and pinned Docs and Sheets against the snippet, so the best match is on top. |
| AI placement | Finds the right section of a Doc, or the right columns of a Sheet, for the new text. |
| Auto-formatting | Matches the destination's bullets, heading level, tone or column layout. |
| Preview and diff | Shows exactly what will change before anything is written. You can edit the text first. |
| Duplicate detection | Warns when the same or very similar text already exists in the destination. |
| Source citation | Optionally adds the page title and URL. Splice remembers your choice. |
| Surgical inserts | Writes only the new text and leaves existing formatting intact. |
| One-key undo | Reverses the last insert, and refuses safely if the document has changed since. |

## Built with

- **Chrome Manifest V3** with the Side Panel, commands and context menu APIs
- **React 19**, **TypeScript** and **Tailwind CSS 4**, bundled with **Vite**
- **Google Gemini API** for ranking, placement, formatting and duplicate checks, with keyword ranking as a fallback
- **Google Docs, Sheets and Drive APIs**, signed in with `chrome.identity`

## Getting started

### Requirements

- Node.js 20 or newer
- Google Chrome
- A free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### Install and build

```bash
npm install
cp .env.example .env   # then add your Gemini API key to .env
npm run build
```

Then load the extension:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `dist/` folder.
3. Pin Splice to your toolbar, highlight some text and press the shortcut.

To change the shortcuts, open `chrome://extensions/shortcuts`.

### Configuration

Splice reads these values from `.env` at build time:

| Variable | Purpose |
| --- | --- |
| `VITE_GEMINI_API_KEY` | Your Gemini API key. Never commit it. |
| `VITE_GEMINI_MODEL` | The Gemini model used for placement and formatting. |
| `VITE_GEMINI_EMBEDDING_MODEL` | The Gemini model used for doc ranking. |

Google sign-in uses the OAuth client already set in `manifest.json`. To use your own Google Cloud project instead, follow the steps in [src/backend/README.md](src/backend/README.md).

### Scripts

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the extension into `dist/`. |
| `npm run dev` | Rebuilds on every change. Reload the extension in Chrome to pick it up. |
| `npm run typecheck` | Checks types without building. |

## Project structure

```
src/
├── frontend/   Side panel UI, service worker, hotkeys and text capture
├── ai/         Gemini client, doc ranking, placement, formatting and duplicate checks
├── backend/    Google sign-in, Docs/Sheets/Drive reads and writes, undo history
└── shared/     Types and messages shared by every part of the extension
```

The parts talk to each other only through the typed messages in `src/shared/`. The full design is in [docs/BLUEPRINT.md](docs/BLUEPRINT.md).

## Privacy

Splice runs in your browser. The text you capture and the parts of the destination document needed for placement are sent to the Gemini API. Documents are read and written through Google's APIs with your own Google account. Splice has no server of its own and stores your settings and undo history locally in Chrome.

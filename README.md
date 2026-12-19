<div align="center">

# Splice

**Highlight text on any web page and splice it into the right spot of a Google Doc or Sheet.**

[![CI](https://github.com/AadithyaAle/Splice/actions/workflows/ci.yml/badge.svg)](https://github.com/AadithyaAle/Splice/actions/workflows/ci.yml)
[![Docs](https://github.com/AadithyaAle/Splice/actions/workflows/pages.yml/badge.svg)](https://aadithyaale.github.io/Splice/)
[![Release](https://img.shields.io/github/v/release/AadithyaAle/Splice?include_prereleases&sort=semver)](https://github.com/AadithyaAle/Splice/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)

[Documentation](https://aadithyaale.github.io/Splice/) · [Usage guide](docs/USAGE.md) · [Download](https://github.com/AadithyaAle/Splice/releases/latest) · [Report a bug](https://github.com/AadithyaAle/Splice/issues/new/choose)

</div>

---

Splice is a Chrome extension for people who research on the web and write in Google Docs and Sheets. Select a passage, press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>, and Splice opens a side panel with your documents ranked by relevance. Pick one, and Gemini finds the best place for the text, reformats it to match what is already there, and warns you if you've saved something similar before. You approve a preview, Splice makes one precise edit, and a single hotkey undoes it.

## Features

| | Feature | What it does |
| --- | --- | --- |
| 🔍 | **Smart doc ranking** | Gemini embeddings plus keyword scoring put the most relevant Doc or Sheet on top. Pin the ones you use most. |
| 📍 | **AI placement** | Picks the section (or Sheet columns) where the snippet belongs. |
| ✍️ | **Auto-formatting** | Matches the target's bullets, heading level and tone, or maps text onto Sheet columns. |
| 🧬 | **Duplicate detection** | Warns when similar text already exists in the target, with the match shown. |
| 👀 | **Preview and diff** | See the exact change in context. Approve, edit, or cancel. |
| 🔗 | **Source citation** | Optional toggle appends the page title and URL. Your choice is remembered. |
| 🎯 | **Surgical insert** | One Docs `batchUpdate` or one Sheets `append`. Surrounding formatting is untouched. |
| ↩️ | **Undo hotkey** | <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> reverts the last insert, after checking the doc hasn't changed since. |

## Install

Splice is not on the Chrome Web Store yet, so you load it as an unpacked extension.

**From a release (no build tools needed)**

1. Download `splice-vX.Y.Z.zip` from the [latest release](https://github.com/AadithyaAle/Splice/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder.

Release builds are made without a Gemini API key, so add your own as described in [Build from source](#build-from-source) if you want AI placement. See [docs/USAGE.md](docs/USAGE.md#gemini-api-key) for details.

**Build from source**

```bash
git clone https://github.com/AadithyaAle/Splice.git
cd Splice
npm install
cp .env.example .env      # then paste your Gemini API key into .env
npm run build
```

Then load the `dist/` folder with **Load unpacked** as above. The extension ID is always `pgdbimkibecghjmgfhmnncjcmfjheagm`, because `manifest.json` pins it with a public key.

## Usage

1. Highlight text on any web page.
2. Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> (<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> on Mac). The side panel opens.
3. Sign in with Google the first time.
4. Pick a Doc or Sheet from the ranked list.
5. Review the preview (and any duplicate warning), turn on **Add source citation** if you want the link, then click **Approve**.
6. Changed your mind? Press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> (<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> on Mac) or click **Undo** in the panel.

Hotkeys can be changed at `chrome://extensions/shortcuts`. The full walkthrough, with troubleshooting, is in the **[usage guide](docs/USAGE.md)**.

## Configuration

Copy `.env.example` to `.env`. Values are baked in at build time. `.env` is git-ignored; never commit it.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_GEMINI_API_KEY` | For AI features | (empty) | Free-tier key from [Google AI Studio](https://aistudio.google.com/apikey) |
| `VITE_GEMINI_MODEL` | No | `gemini-helium` | Model for placement and duplicate judgment |
| `VITE_GEMINI_EMBEDDING_MODEL` | No | `gemini-embedding-001` | Model for doc ranking |
| `VITE_MOCK_MODE` | No | `false` | `true` answers every request from `src/shared/mocks/`, with no Google or Gemini calls |

Google sign-in uses the OAuth client in `manifest.json`. If you fork Splice and want your own Google Cloud project, follow [src/backend/README.md](src/backend/README.md).

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Rebuilds `dist/` on every change (reload the extension in Chrome afterwards) |
| `npm run build` | Production build into `dist/` |
| `npm run typecheck` | TypeScript check, no output |
| `VITE_MOCK_MODE=true npm run build` | UI-only build backed by mock data |

In mock mode, add `?dup=1`, `?undo=conflict` or `?fail=<ACTION>` to the side panel URL to see the duplicate, undo-conflict and error states.

**Requirements:** Node.js 20 or newer, Chrome 116 or newer.

## Architecture

```
 Web page ──hotkey──▶ Service worker (src/frontend/background.ts)
                          │  typed message bus (src/shared/messages.ts)
          ┌───────────────┼────────────────┐
          ▼               ▼                ▼
   Side panel UI     AI layer          Backend
   src/frontend/     src/ai/           src/backend/
   React + Tailwind  Gemini: rank,     OAuth, Drive list,
                     parse, dedupe,    Docs/Sheets read+write,
                     place, format     undo, storage
```

Each stage passes a typed object defined once in [`src/shared/types.ts`](src/shared/types.ts): `CapturedSnippet` → `RankedDoc[]` → `ParsedDoc` + `DuplicateResult` → `PlacementPlan` → `InsertResult` / `UndoEntry`. The folders never import each other's internals; they talk only through the service worker's message bus.

```
splice/
├── manifest.json          MV3 manifest (permissions, hotkeys, side panel, OAuth)
├── vite.config.ts         Multi-entry build: service worker + side panel
├── site/                  Documentation website (GitHub Pages)
├── docs/                  Blueprint and usage guide
└── src/
    ├── shared/            Locked data contract: types, messages, constants, mocks
    ├── frontend/          Service worker, capture, side panel UI
    ├── ai/                Gemini client, ranker, parser, duplicate check, placement
    └── backend/           Google auth, Drive/Docs/Sheets I/O, undo, storage
```

The full design, contract and build plan are in [docs/BLUEPRINT.md](docs/BLUEPRINT.md).

## Privacy

- Splice talks only to Google APIs (Docs, Sheets, Drive metadata) and the Gemini API. There is no Splice server.
- OAuth scopes: `documents`, `spreadsheets` and `drive.metadata.readonly`. Drive access is metadata only, used to list your files.
- The selected text and short summaries of candidate docs are sent to Gemini to rank and place the snippet.
- Pins, the citation setting and undo history stay in `chrome.storage.local` on your machine.

## Roadmap

- [ ] Publish to the Chrome Web Store
- [ ] Capture selections made inside Google Docs (Docs renders text on a canvas)
- [ ] Bring-your-own Gemini key from an options page instead of a build-time variable

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the branch workflow and the rule about the locked `src/shared/` contract. Report security issues as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)

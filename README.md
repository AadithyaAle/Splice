# Splice

Chrome Manifest V3 extension: highlight text on any page, press the hotkey, and Splice drops it into the right spot of a Google Doc or Sheet. The full plan is in [docs/BLUEPRINT.md](docs/BLUEPRINT.md).

## Setup

1. `npm install`
2. `cp .env.example .env` and add your Gemini API key.
3. `npm run build`, then open `chrome://extensions`, turn on Developer mode, and load `dist/` as an unpacked extension.

## Folders and owners

| Folder | Owner |
| --- | --- |
| `src/shared/` | Locked. Changed only on `main` after all three agree. |
| `src/frontend/`, `manifest.json`, `vite.config.ts`, `tailwind.config.js` | P1 Frontend |
| `src/ai/` | P2 AI / LLM (Gemini API) |
| `src/backend/`, `.env.example` | P3 Backend |

Branches: `branch-frontend`, `branch-ai`, `branch-backend`. Folders talk only through the message bus in `src/shared/messages.ts` and the types in `src/shared/types.ts`.

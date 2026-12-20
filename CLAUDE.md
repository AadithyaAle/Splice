# Splice

Chrome MV3 extension: highlight web text, side panel files it into a Google Doc/Sheet (Gemini ranks, places, formats, dedupes; preview; undo). Map: `ARCHITECTURE.md`. Spec: `docs/BLUEPRINT.md`.

## Commands
- `npm run typecheck` (no test runner yet) · `npm run build` -> `dist/` (load unpacked) · `npm run dev` (watch)
- Mock mode, no Google/Gemini: `VITE_MOCK_MODE=true npm run build`; panel URL flags `?dup=1`, `?undo=conflict`, `?fail=<ACTION>`, `?empty=1`
- Env: copy `.env.example` to `.env` (`VITE_GEMINI_*`). Never commit keys.

## Rules
- Only edit your own folder: `src/frontend` (P1), `src/ai` (P2), `src/backend` (P3).
- Folders talk only through each `index.ts` and the message bus (`src/shared/messages.ts`).
- `src/shared/` is locked: propose in team chat, agree, change once on main, everyone pulls.
- One branch per track; merge to main only via the "Merge to main" thread after Arini's OK. Commit at each checkpoint.
- Product name is **Splice**, never SmartClipper.

## Decisions
- AI = Gemini (`@google/genai`), model `gemini-helium`, free tier only; falls back to `gemini-3.1-flash-lite`. Embeddings `gemini-embedding-001`.
- Gemini is capped at 10 req/min locally (free tier is 5); no same-model retries. Don't raise the caps. Get Arini's OK on a request budget before live Gemini calls.
- Gemini 3.x ignores temperature/top_p; use `thinkingLevel`.
- Hotkeys: capture Ctrl+Shift+S, undo Alt+Shift+U (Ctrl+Shift+Z clashes with Docs redo).
- All Google calls go through `googleFetch` in `src/backend/auth.ts`; the router signs in on AuthError and retries.
- Insert only the new text (surgical); undo refuses if the doc changed since.

## Traps
- `readDoc`/`readSheet` must return the raw Docs/Sheets response unchanged in `RawDocRead.raw`; the parser depends on it.
- Sheets `rowIndex` is 1-based, RAW append; row 1 must be headers (a new empty Sheet has none).
- Sheets revision = Drive file `version`.
- Selections inside Google Docs can't be captured (canvas rendering).
- Shortcut does nothing: Chrome didn't assign it; fix at `chrome://extensions/shortcuts`.
- Node + Gemini behind a proxy needs `NODE_USE_ENV_PROXY=1`.
- `manifest.json` has a fixed `key` (extension ID `pgdbimkibecghjmgfhmnncjcmfjheagm`) that the OAuth client depends on. Don't change it.

## Tokens
- One thread per task; don't continue a finished thread.
- `/compact` at breakpoints (bug fixed, approach abandoned), never mid-implementation.
- Sonnet 5.5 subagents for coding and testing; Haiku 5.5 subagents for docs and other cheap work; Opus only for hard architecture.
- Read exact files/lines; never whole logs or lockfiles (`package-lock.json`). Pipe build/test output through `tail`/`grep`.
- Batch instructions ("do A, B, C, then build") instead of many small turns. Use `/rewind` over correction chains.
- Keep this file short; it is paid for on every turn.

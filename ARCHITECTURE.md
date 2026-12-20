# Architecture map

Flow: page selection -> `frontend` captures -> side panel -> bus message -> `router.ts` -> `ai` or `backend` -> result back to panel.

| Path | Owns |
| --- | --- |
| `manifest.json` | MV3 manifest, hotkeys, OAuth client, fixed ID key |
| `vite.config.ts` | Build: `background.js` + side panel into `dist/`, copies manifest, aliases `@shared @frontend @ai @backend` |
| `src/shared/` | **Locked contract**: `types.ts` (data types), `messages.ts` (Actions + `MessageMap`), `constants.ts` (incl. `MOCK_MODE`), `mocks/` (typed fixtures) |
| `src/frontend/` (P1) | `background.ts` worker (hotkeys, context menu); `router.ts` action -> handler; `capture/` + `content/` selection capture and state; `mock/mockBus.ts`; `sidepanel/` React UI (`App.tsx`, `components/`, `hooks/useMessageBus.ts`) |
| `src/ai/` (P2) | `index.ts` public API; `geminiClient.ts` (limits, fallback); `ranker.ts`; `parser.ts` raw doc -> `ParsedDoc`; `duplicateCheck.ts`; `placementEngine.ts` (`PlacementPlan`); `prompts/`; `fixtures/` |
| `src/backend/` (P3) | `index.ts` public API; `auth.ts` token + `googleFetch`; `googleApi.ts`; `driveList.ts`; `docsReader/sheetsReader`; `docsWriter/sheetsWriter`; `createDoc.ts`; `undoManager.ts`; `storage.ts` (pins, citation toggle, undo); `README.md` Google setup |
| `docs/` | `BLUEPRINT.md` spec |

## Where to go
- New or changed bus action: `src/shared/messages.ts` (contract change, agree first), then `router.ts`, then the handler in `ai`/`backend`.
- UI change: `src/frontend/sidepanel/`.
- Capture, hotkey, context menu: `background.ts`, `capture/`, `content/`, `manifest.json`.
- Doc ranking, placement, formatting, duplicate logic or prompts: `src/ai/`.
- Google read/write, auth, undo, pins, storage: `src/backend/`.
- Data shape change: `src/shared/types.ts` (contract) and its `mocks/`.
- Build or alias issue: `vite.config.ts`, `tsconfig.json`.
- Env and keys: `.env.example`.

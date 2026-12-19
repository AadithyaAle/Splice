# Contributing to Splice

Thanks for helping. This page covers setup, the branch workflow, and what a good pull request looks like.

## Setup

```bash
git clone https://github.com/AadithyaAle/Splice.git
cd Splice
npm install
cp .env.example .env   # add a Gemini key, or set VITE_MOCK_MODE=true
npm run dev            # rebuilds dist/ on save
```

Load `dist/` at `chrome://extensions` (Developer mode, **Load unpacked**) and click reload after each rebuild.

## Folders and owners

| Folder | Owner |
| --- | --- |
| `src/shared/` | **Locked.** Changed only on `main`, after all owners agree. |
| `src/frontend/`, `manifest.json`, `vite.config.ts`, `tailwind.config.js` | Frontend |
| `src/ai/` | AI / LLM (Gemini API) |
| `src/backend/`, `.env.example` | Backend |
| `README.md`, `docs/`, `site/`, `.github/` | Everyone |

Folders talk only through the message bus in `src/shared/messages.ts` and the types in `src/shared/types.ts`. Don't import another folder's internals.

## Branches

1. Branch from the latest `main` (for example `branch-frontend`, `branch-ai`, `branch-backend`, or `docs/<topic>`).
2. Commit small, focused changes. Edit only your own folder.
3. Open a pull request into `main`. It merges once the team agrees.
4. Delete the branch after it merges, and branch again from `main` for the next piece of work.

### Changing the contract

A change to anything in `src/shared/` is proposed to the whole team first. Once agreed, it is made once on `main`, and every branch pulls `main`.

## Before you open a pull request

- `npm run typecheck` and `npm run build` pass (CI runs both).
- No secrets: `.env` is git-ignored, and API keys never go in code.
- UI changes include a screenshot.
- Docs are updated if behaviour changed (`README.md`, `docs/USAGE.md`, `site/`).

## Commit messages

Start with the area, then say what changed: `frontend: show sign-in error in toast`, `ai: cap Gemini requests`, `docs: add Sheets section`.

## Releasing

Bump `version` in both `package.json` and `manifest.json`, merge to `main`, then push a tag:

```bash
git tag v0.2.0
git push origin v0.2.0
```

The Release workflow builds the extension and attaches `splice-v0.2.0.zip` to a GitHub Release.

# Splice project blueprint

Dec 19, 2026 · @Arini

## 1. Project overview and core flow

Splice is a Manifest V3 Chrome extension that drops web research straight into the right spot of a Google Doc or Sheet. Highlight text on any page and press the hotkey. The Chrome Side Panel opens with your Docs and Sheets, smart-ranked so the best match is on top. Pick one, and the LLM finds the exact insertion spot, reformats the snippet to match its surroundings, and checks for duplicates. You see a Preview and Diff, optionally toggle a Source Citation, and click Approve. Splice makes a surgical insert that leaves existing formatting intact, and the Undo Last Insert hotkey reverses it in one press.

**Core features**

| # | Feature | What it does |
| --- | --- | --- |
| 1 | Preview and Diff before inserting | Shows the exact change in context with Approve, Edit and Undo actions |
| 2 | Auto-formatting and synthesis | Matches the target’s bullets, heading level, tone, or Sheet column layout |
| 3 | Optional source citation | Toggle appends the page URL and title; state is remembered |
| 4 | Smart doc ranking | Embeddings plus keyword scoring bubble the most relevant doc to the top |
| 5 | Duplicate detection | Warns when similar text already exists in the target |
| 6 | Undo Last Insert hotkey | Reverts the last write using stored revision IDs and patch history |

## 2. Tech stack

| Layer | Tool / technology | Purpose |
| --- | --- | --- |
| Extension shell | Chrome Manifest V3 | Service worker, commands (hotkeys), Side Panel API, permissions |
| Extension shell | TypeScript | One typed contract shared by all three folders |
| Extension shell | React | Side Panel UI components |
| Extension shell | Vite | Bundles service worker, content script and panel into the MV3 build |
| Extension shell | Tailwind CSS | Utility styling for the panel |
| AI / LLM | Gemini API (free tier) | Placement, formatting, synthesis and duplicate judgment returned as schema-valid JSON |
| AI / LLM | Gemini API embeddings + keyword ranking | Scores candidate docs against the snippet; keyword fallback when embeddings are unavailable |
| Backend and APIs | Google OAuth via chrome.identity | Signs the user in and issues Docs, Sheets and Drive tokens |
| Backend and APIs | Google Docs API (documents.batchUpdate) | Index-precise inserts that keep surrounding formatting |
| Backend and APIs | Google Sheets API (spreadsheets.values.append) | Appends mapped rows to the chosen sheet |
| Local storage | chrome.storage.local | Pinned docs, citation toggle state, undo history |

Embeddings come from the Gemini API; keyword scoring stays as the fallback when the API is slow or unavailable.

## 3. System architecture

Every stage hands off a typed object defined once in `src/shared/types.ts`. No folder imports another folder’s internals; they only exchange these shapes through the service worker’s message bus.

1. **Capture** (frontend). The hotkey fires `chrome.commands`; the content script reads the selection plus page URL and title, and the service worker opens the Side Panel. Output: `CapturedSnippet`.
2. **Rank** (backend → ai). Backend lists the user’s recent and pinned Docs/Sheets and fetches short text summaries. AI ranker scores them against the snippet. Output: `RankedDoc[]`, shown in DocList.
3. **Parse and duplicate check** (backend → ai). User picks a doc; backend reads its full structure. AI parser normalizes it into sections or columns, and duplicateCheck compares the snippet against them. Output: `ParsedDoc` + `DuplicateResult`.
4. **Placement preview** (ai → frontend). placementEngine calls Claude for the insertion point and formatted text, adding the citation if the toggle is on. Output: `PlacementPlan`, rendered by PreviewDiff and DuplicateAlert.
5. **Surgical write** (frontend → backend). On Approve (or Edit, then Approve), backend turns the plan into one Docs batchUpdate or one Sheets append and records the doc’s revision ID before and after. Output: `InsertResult`.
6. **Undo** (frontend → backend). The Undo hotkey or button pulls the latest `UndoEntry` from storage, checks the doc is still at the recorded revision, and applies the inverse operation. Output: `InsertResult` with status reverted.

**Shared contract (`types.ts`), by stage**

| Type | Produced by | Consumed by |
| --- | --- | --- |
| CapturedSnippet | Frontend | AI, Backend |
| DocSummary / RankedDoc | Backend / AI | AI / Frontend |
| ParsedDoc | AI (from backend’s raw read) | AI, Frontend |
| DuplicateResult | AI | Frontend |
| PlacementPlan | AI | Frontend, Backend |
| InsertResult | Backend | Frontend |
| UndoEntry | Backend | Backend, Frontend |
| Message (bus envelope) | All | All |

## 4. Locked project file structure

**`src/shared/` is locked.** Nobody edits it on a feature branch. A change to `types.ts` or `messages.ts` is proposed in the team chat, agreed by all three, made once on `main`, and then pulled into every branch. This is the single rule that prevents merge conflicts.

Owners: **P1** Frontend, **P2** AI, **P3** Backend, **ALL** locked/shared.

```
smart-clipper/
├── manifest.json                  P1   MV3 manifest: permissions, commands, side_panel, service worker
├── package.json                   ALL  Dependencies and scripts (change only via main)
├── vite.config.ts                 P1   Multi-entry build: worker, content script, panel
├── tailwind.config.js             P1   Tailwind theme
├── tsconfig.json                  ALL  Compiler settings and path aliases
├── .env.example                   P3   Names of required keys (never real values)
├── README.md                      ALL  Setup and run steps
└── src/
    ├── shared/                    LOCKED
    │   ├── types.ts               ALL  The data contract: every cross-folder type
    │   ├── messages.ts            ALL  Message-bus action names and payload map
    │   ├── constants.ts           ALL  Storage keys, limits, hotkey IDs
    │   └── mocks/                 ALL  Sample JSON for every type in types.ts
    ├── frontend/                  P1
    │   ├── background.ts          P1   Service worker: hotkeys, Side Panel open, message router
    │   ├── content/
    │   │   └── captureSelection.ts P1  Reads selection, URL and page title
    │   └── sidepanel/
    │       ├── index.html         P1   Side Panel entry page
    │       ├── main.tsx           P1   React mount
    │       ├── App.tsx            P1   Flow state: capture → pick → preview → done
    │       ├── components/
    │       │   ├── SnippetCard.tsx     P1  Shows the captured text and source
    │       │   ├── DocList.tsx         P1  Ranked Docs/Sheets with pin action
    │       │   ├── PreviewDiff.tsx     P1  Before/after diff with Approve, Edit, Undo
    │       │   ├── CitationToggle.tsx  P1  URL + title on/off switch
    │       │   ├── DuplicateAlert.tsx  P1  Similar-text warning with match preview
    │       │   └── StatusToast.tsx     P1  Success, error and undo confirmations
    │       ├── hooks/
    │       │   └── useMessageBus.ts    P1  Typed send/receive with the worker
    │       └── styles.css         P1   Tailwind entry
    ├── ai/                        P2
    │   ├── index.ts               P2   Public API of the AI folder (only file others call)
    │   ├── claudeClient.ts        P2   Claude API calls with structured JSON output
    │   ├── ranker.ts              P2   Embeddings + keyword scoring → RankedDoc[]
    │   ├── parser.ts              P2   Raw Doc/Sheet → ParsedDoc sections or columns
    │   ├── duplicateCheck.ts      P2   Similarity check → DuplicateResult
    │   ├── placementEngine.ts     P2   Picks insertion point, formats text → PlacementPlan
    │   ├── prompts/
    │   │   ├── placement.ts       P2   Placement + formatting prompt and JSON schema
    │   │   └── duplicate.ts       P2   Duplicate-judgment prompt and JSON schema
    │   └── fixtures/              P2   Sample .txt/.json docs for local tests
    └── backend/                   P3
        ├── index.ts               P3   Public API of the backend folder
        ├── auth.ts                P3   chrome.identity OAuth and token refresh
        ├── driveList.ts           P3   Lists recent and pinned Docs/Sheets
        ├── docsReader.ts          P3   Reads Doc structure and text
        ├── docsWriter.ts          P3   PlacementPlan → Docs batchUpdate
        ├── sheetsReader.ts        P3   Reads headers and sample rows
        ├── sheetsWriter.ts        P3   PlacementPlan → Sheets values.append
        ├── undoManager.ts         P3   Records revisions, applies inverse ops
        └── storage.ts             P3   chrome.storage.local wrapper: pins, toggle, undo stack
```

## 5. 3-person parallel work division

Each person can build and test their whole slice with zero dependence on the other two, using the mocks in `src/shared/mocks/`.

| Role | Owned folder | Assigned features | Independent testing method |
| --- | --- | --- | --- |
| Person 1: Frontend and extension | `src/frontend/` + `manifest.json` (also Vite and Tailwind config) | Hotkeys (capture, undo), text capture, Side Panel UI, DocList, PreviewDiff, CitationToggle, DuplicateAlert | Load the unpacked extension; stub the message bus to return mock JSON matching `types.ts`; click through every screen state, including duplicate warning and undo |
| Person 2: AI / LLM engine | `src/ai/` | ranker, parser, duplicateCheck, placementEngine, prompts, Claude client | Run each module locally against sample .txt/.json docs in `ai/fixtures/`; assert outputs validate against `types.ts` shapes; check placement on 10+ varied snippets |
| Person 3: Backend and integrations | `src/backend/` | OAuth, Drive listing, Docs/Sheets read, surgical write, undoManager, storage | Use hardcoded snippets and hardcoded `PlacementPlan`s against a real test Doc and test Sheet; confirm formatting is untouched and undo restores the exact prior state |

Each role below is a ready-to-start task list, in build order. Tick tasks off as you go; “Done when” is the bar for your independent test.

### Frontend Engineering (Person 1)

**Owns:** `src/frontend/`, `manifest.json`, `vite.config.ts`, `tailwind.config.js`. **Branch:** `branch-frontend`.

**Phase 1: Extension shell**

- [ ] Set up Vite + React + TypeScript + Tailwind with three build entries: service worker, content script, Side Panel.
- [ ] Write `manifest.json`: permissions (sidePanel, storage, identity, activeTab, scripting), host permissions for Google APIs, and two commands: capture and undo.
- [ ] Load the unpacked build in Chrome and confirm the Side Panel opens from the toolbar.

**Phase 2: Capture**

- [ ] `background.ts`: listen for the capture hotkey, open the Side Panel for the active tab, request the selection.
- [ ] `captureSelection.ts`: return selected text, page URL and page title as a `CapturedSnippet`.
- [ ] Handle empty selection and restricted pages (chrome://, Web Store) with a clear message.

**Phase 3: Side Panel UI**

- [ ] `App.tsx` flow states: idle → captured → choosing doc → preview → inserted → undone, plus loading and error.
- [ ] `SnippetCard`: captured text and source.
- [ ] `DocList`: ranked Docs/Sheets with icon, score hint and pin button.
- [ ] `PreviewDiff`: before/after view of the insertion with Approve, Edit (inline text edit) and Undo.
- [ ] `CitationToggle`: on/off switch, state saved through the backend storage message.
- [ ] `DuplicateAlert`: shows the matching existing text with “Insert anyway” and “Cancel”.
- [ ] `StatusToast`: success, error and undo confirmations.

**Phase 4: Wiring**

- [ ] `useMessageBus.ts`: typed send/receive using only the action names in `messages.ts`.
- [ ] Undo hotkey in `background.ts` sends the undo message and shows the result.
- [ ] Mock mode flag: answers every request from `src/shared/mocks/` so the UI runs without AI or backend.

**Done when:** in mock mode, every screen state renders and every button sends the right message, including duplicate warning, citation on/off and undo.

### AI / LLM Integration (Person 2)

**Owns:** `src/ai/`. **Branch:** `branch-ai`.

**Phase 1: Claude client**

- [ ] `claudeClient.ts`: one function that sends a prompt plus a JSON schema and returns parsed, validated JSON; retry once on invalid output.
- [ ] Read the API key from config, never hardcode it; agree with P3 on where it is stored.

**Phase 2: Smart doc ranking**

- [ ] `ranker.ts`: score each `DocSummary` against the snippet with keyword overlap (title + summary) first.
- [ ] Add Gemini API embeddings similarity on top and blend the scores; pinned docs always rank first.
- [ ] Return `RankedDoc[]` sorted, each with a short reason string for the UI.

**Phase 3: Parsing and duplicates**

- [ ] `parser.ts`: turn a raw Doc read into sections (heading, paragraphs, list style, start/end index) and a raw Sheet read into columns (headers, sample rows).
- [ ] `duplicateCheck.ts`: fast local similarity pass, then a Claude judgment only for close matches; return `DuplicateResult` with the matching text and location.

**Phase 4: Placement and formatting**

- [ ] `prompts/placement.ts`: prompt + schema asking for target section, exact index, formatted text and reason.
- [ ] `placementEngine.ts`: build the prompt from `ParsedDoc` + snippet, match bullets, heading level and tone for Docs, map fields to columns for Sheets, append the citation when the toggle is on.
- [ ] Output a `PlacementPlan` the backend can execute without further interpretation.
- [ ] `index.ts`: expose only `rankDocs`, `parseDoc`, `checkDuplicate` and `planPlacement`.

**Done when:** every function runs on the files in `ai/fixtures/`, every output validates against `types.ts`, and placement looks right on at least 10 varied snippets (lists, prose, tables, Sheets).

### Backend and Google Integrations (Person 3)

**Owns:** `src/backend/`, `.env.example`. **Branch:** `branch-backend`.

**Phase 1: Auth**

- [ ] Create the Google Cloud project, enable Docs, Sheets and Drive APIs, set up the OAuth consent screen and Chrome extension client ID.
- [ ] `auth.ts`: sign in with chrome.identity, cache the token, refresh or re-prompt on expiry.

**Phase 2: Read**

- [ ] `driveList.ts`: list recent Docs and Sheets plus pinned ones as `DocSummary` (id, title, type, short text sample).
- [ ] `docsReader.ts`: fetch full Doc structure and revision ID.
- [ ] `sheetsReader.ts`: fetch sheet names, headers and a few sample rows.

**Phase 3: Surgical write**

- [ ] `docsWriter.ts`: convert a `PlacementPlan` into one batchUpdate (insert text, apply bullets or heading style, add citation link) that touches nothing outside the insert range.
- [ ] `sheetsWriter.ts`: convert a plan into one values.append on the chosen sheet and columns.
- [ ] Return `InsertResult` with the inserted range and new revision ID.

**Phase 4: Undo and storage**

- [ ] `undoManager.ts`: save an `UndoEntry` (doc id, range, revision before/after) on every write; on undo, confirm the doc is still at the saved revision, then delete the inserted range or row.
- [ ] Warn instead of undoing if the doc was edited after the insert.
- [ ] `storage.ts`: get/set pinned docs, citation toggle and undo stack (keep the last 20).
- [ ] `index.ts`: expose only list, read, write, undo and storage functions.

**Done when:** hardcoded snippets and plans insert correctly into a real test Doc and test Sheet with surrounding formatting unchanged, and undo restores the exact previous state.

## 6. Parallel collaboration protocol (one shared Claude account)

All three people draw from one account’s usage limit, so the rules below are as much about saving tokens as about avoiding conflicts.

**Setup (once, about 30 minutes)**

1. One person creates the GitHub repo `smart-clipper`, commits the locked folder structure and `src/shared/` on `main`, and adds the other two as collaborators.
2. Each person clones the repo and creates their branch from `main`: `branch-frontend` (P1), `branch-ai` (P2), `branch-backend` (P3).
3. In Claude, create one Claude Project named “Splice”. Upload `types.ts`, `messages.ts` and this blueprint to its Project Knowledge so every chat sees the same contract without re-pasting it.
4. Inside that Project, start three chats and rename them immediately: “P1 Frontend”, “P2 AI”, “P3 Backend”. Only ever work in your own chat.
5. Open each chat with one line: your role, your folder, and “only write files inside this folder; never change `src/shared/`”.

**Daily rules**

- Edit only your own folder. If you need a contract change, post it in the team chat, agree, change it once on `main`, re-upload `types.ts` to Project Knowledge, and everyone pulls.
- Pull `main` into your branch at the start of each session: `git pull origin main`.
- Commit small and often with a folder prefix, such as “ai: add ranker scoring”.
- Never push to `main` directly and never merge another person’s branch.

**Token-saving rules**

- Paste only the one file you’re working on, never the whole repo; Project Knowledge already holds the contract.
- Ask for one file or one function per message; ask for a diff or the changed section, not the full file again.
- Start a fresh chat (same name plus “v2”) once a chat gets long; long chats re-read their whole history on every message.
- Don’t run two people’s heavy requests at the same moment; agree on a quick turn order when the limit is close.
- Use mocks and fixtures for testing instead of asking Claude to simulate the other folders.

## 7. Integration milestone checklist

Start only when all three people have passed their independent tests from section 5. Merge in the order backend → AI → frontend, so each layer lands on top of the one it calls.

- [ ] **Contract freeze.** All three confirm their branch uses the current `main` version of `src/shared/` unchanged; each branch builds with no type errors.
- [ ] **Merge `branch-backend` into `main`.** Re-run the real test Doc and Sheet write and undo from `main`.
- [ ] **Merge `branch-ai` into `main`.** Swap the AI fixtures for live backend reads; confirm ranking, parsing and placement on the real test Doc and Sheet.
- [ ] **Merge `branch-frontend` into `main`.** Remove the mock message-bus stub so the panel talks to the real AI and backend modules.
- [ ] **End-to-end run.** On a clean Chrome profile: highlight → hotkey → ranked list → duplicate warning → preview with citation → Approve → Undo, on one Doc and one Sheet, with formatting intact.

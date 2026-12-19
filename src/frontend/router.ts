// P1: service-worker message router. Sends each bus action to the public API of
// src/ai or src/backend (or to mocks in mock mode). Only index.ts of each folder is imported.
import * as ai from "@ai/index";
import * as backend from "@backend/index";
import { MOCK_MODE } from "@shared/constants";
import type { Action, RequestOf, ResponseOf } from "@shared/messages";
import type { DocKind } from "@shared/types";
import { mockSend } from "./mock/mockBus";

type Handlers = { [A in Exclude<Action, "CAPTURE_SNIPPET">]: (req: RequestOf<A>) => Promise<ResponseOf<A>> };

// setPin / setCitationToggle land with the backend's phase 4 (branch-backend). Until that is
// merged into main, these calls fail with a clear message instead of a type error.
type StorageApi = typeof backend.storage & {
  setPin?: (docId: string, pinned: boolean) => Promise<string[]>;
  setCitationToggle?: (enabled: boolean) => Promise<boolean>;
};
const storage = backend.storage as StorageApi;
function need<T>(fn: T | undefined, name: string): T {
  if (!fn) throw new Error(`Backend ${name} isn't available yet.`);
  return fn;
}

// PARSE_DOC only carries a docId, so remember each doc's kind from LIST_DOCS.
// Kept in storage.session because the service worker can be stopped between messages.
const KINDS_KEY = "splice.frontend.docKinds";
async function rememberKinds(docs: { docId: string; kind: DocKind }[]) {
  const kinds = Object.fromEntries(docs.map((d) => [d.docId, d.kind]));
  const prev = (await chrome.storage.session.get(KINDS_KEY))[KINDS_KEY] ?? {};
  await chrome.storage.session.set({ [KINDS_KEY]: { ...prev, ...kinds } });
}
async function kindOf(docId: string): Promise<DocKind> {
  const kinds = ((await chrome.storage.session.get(KINDS_KEY))[KINDS_KEY] ?? {}) as Record<string, DocKind>;
  return kinds[docId] ?? "doc";
}

const real: Handlers = {
  LIST_DOCS: async () => {
    const docs = await backend.listDocs();
    await rememberKinds(docs);
    return docs;
  },
  RANK_DOCS: ({ snippet, docs }) => ai.rankDocs(snippet, docs),
  PARSE_DOC: async ({ docId }) => {
    const raw = (await kindOf(docId)) === "sheet" ? await backend.readSheet(docId) : await backend.readDoc(docId);
    return ai.parseDoc(raw);
  },
  CHECK_DUPLICATE: ({ snippet, doc }) => ai.checkDuplicate(snippet, doc),
  PLAN_PLACEMENT: ({ snippet, doc, includeCitation }) => ai.planPlacement(snippet, doc, includeCitation),
  INSERT: ({ plan }) => (plan.kind === "sheet" ? backend.writeSheet(plan) : backend.writeDoc(plan)),
  UNDO_LAST: () => backend.undoLast(),
  GET_PINS: () => storage.getPins(),
  SET_PIN: ({ docId, pinned }) => need(storage.setPin, "setPin")(docId, pinned),
  GET_CITATION_TOGGLE: () => storage.getCitationToggle(),
  SET_CITATION_TOGGLE: ({ enabled }) => need(storage.setCitationToggle, "setCitationToggle")(enabled),
};

export function route<A extends Exclude<Action, "CAPTURE_SNIPPET">>(action: A, req: RequestOf<A>): Promise<ResponseOf<A>> {
  if (MOCK_MODE) return mockSend(action, req);
  const handler = real[action] as ((r: RequestOf<A>) => Promise<ResponseOf<A>>) | undefined;
  if (!handler) return Promise.reject(new Error(`Unknown action: ${String(action)}`));
  return Promise.resolve().then(() => handler(req)); // sync throws become rejections
}

export function isRoutable(action: unknown): action is Exclude<Action, "CAPTURE_SNIPPET"> {
  return typeof action === "string" && action in real;
}

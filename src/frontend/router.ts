// P1: service-worker message router. Sends each bus action to the public API of
// src/ai or src/backend (or to mocks in mock mode). Only index.ts of each folder is imported.
import * as ai from "@ai/index";
import * as backend from "@backend/index";
import { MOCK_MODE } from "@shared/constants";
import type { Action, RequestOf, ResponseOf } from "@shared/messages";
import type { DocKind } from "@shared/types";
import { mockCreateDoc, mockSend } from "./mock/mockBus";
import { CREATE_DOC, type CreateDocReq, type CreateDocRes } from "./pending/createDoc";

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

// Google calls in the backend never open the sign-in window themselves. Requests reach the
// router only from a user action (capture hotkey, a click), so on AuthError we show Google's
// sign-in once and retry.
function withSignIn<Req, Res>(fn: (req: Req) => Promise<Res>): (req: Req) => Promise<Res> {
  return async (req) => {
    try {
      return await fn(req);
    } catch (e) {
      if (!(e instanceof backend.AuthError)) throw e;
      await backend.getToken(true);
      return fn(req);
    }
  };
}

/** Turns known errors into messages a user can act on. */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof backend.AuthError) return `Couldn't sign in to Google (${msg}). Click Try again to sign in.`;
  if (/API key is not set/i.test(msg)) return "The Gemini API key is missing. Add VITE_GEMINI_API_KEY to .env and rebuild the extension.";
  if (e instanceof backend.GoogleApiError && e.status === 403) return `Google refused access to this file (${msg}).`;
  if (e instanceof backend.GoogleApiError && e.status === 404) return "That file wasn't found. It may have been deleted or you lost access.";
  return msg;
}

const real: Handlers = {
  LIST_DOCS: withSignIn(async () => {
    const docs = await backend.listDocs();
    await rememberKinds(docs);
    return docs;
  }),
  CREATE_DOC: (req) => routeCreateDoc(req),
  RANK_DOCS: ({ snippet, docs }) => ai.rankDocs(snippet, docs),
  PARSE_DOC: withSignIn(async ({ docId }) => {
    const raw = (await kindOf(docId)) === "sheet" ? await backend.readSheet(docId) : await backend.readDoc(docId);
    return ai.parseDoc(raw);
  }),
  CHECK_DUPLICATE: ({ snippet, doc }) => ai.checkDuplicate(snippet, doc),
  PLAN_PLACEMENT: ({ snippet, doc, includeCitation }) => ai.planPlacement(snippet, doc, includeCitation),
  INSERT: withSignIn(({ plan }) => (plan.kind === "sheet" ? backend.writeSheet(plan) : backend.writeDoc(plan))),
  UNDO_LAST: withSignIn(() => backend.undoLast()),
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

/** TEMPORARY: CREATE_DOC until it is in messages.ts and backend.createDoc exists on main. */
type BackendWithCreate = typeof backend & { createDoc?: (title: string, kind: DocKind) => Promise<CreateDocRes> };
export function isCreateDoc(action: unknown): boolean {
  return action === CREATE_DOC;
}
export async function routeCreateDoc(req: CreateDocReq): Promise<CreateDocRes> {
  if (MOCK_MODE) return mockCreateDoc(req);
  const create = need((backend as BackendWithCreate).createDoc, "createDoc");
  const doc = await withSignIn(() => create(req.title, req.kind))(undefined);
  await rememberKinds([doc]);
  return doc;
}

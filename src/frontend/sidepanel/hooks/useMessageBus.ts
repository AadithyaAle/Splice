// P1: typed send/receive with the service worker, using only action names from messages.ts.
// In mock mode (VITE_MOCK_MODE=true) every request is answered from mocks instead.
import { useMemo } from "react";
import { MOCK_MODE } from "@shared/constants";
import type { Action, RequestOf, ResponseOf } from "@shared/messages";
import type { MessageResponse } from "@shared/types";
import { mockSend } from "../../mock/mockBus";
import { CREATE_DOC, type CreateDocReq, type CreateDocRes } from "../../pending/createDoc";

const TIMEOUT_MS = 90_000;

export async function sendMessage<A extends Action>(action: A, payload: RequestOf<A>): Promise<ResponseOf<A>> {
  if (MOCK_MODE) return mockSend(action, payload);
  const requestId = crypto.randomUUID();
  // Never leave the panel spinning forever (for example a sign-in window left open).
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Splice didn't get an answer for ${action} within ${TIMEOUT_MS / 1000}s.`)), TIMEOUT_MS),
  );
  const res = (await Promise.race([chrome.runtime.sendMessage({ action, requestId, payload }), timeout])) as MessageResponse<ResponseOf<A>>;
  if (!res?.ok) throw new Error(res?.error ?? `Request ${action} failed`);
  return res.data as ResponseOf<A>;
}

/** TEMPORARY: CREATE_DOC isn't in messages.ts yet (see ../../pending/createDoc.ts). */
export function createDoc(req: CreateDocReq): Promise<CreateDocRes> {
  return sendMessage(CREATE_DOC as unknown as Action, req as never) as unknown as Promise<CreateDocRes>;
}

export function useMessageBus() {
  return useMemo(() => ({ send: sendMessage, createDoc }), []);
}

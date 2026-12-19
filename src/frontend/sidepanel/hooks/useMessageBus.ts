// P1: typed send/receive with the service worker, using only action names from messages.ts.
// In mock mode (VITE_MOCK_MODE=true) every request is answered from mocks instead.
import { useMemo } from "react";
import { MOCK_MODE } from "@shared/constants";
import type { Action, RequestOf, ResponseOf } from "@shared/messages";
import type { MessageResponse } from "@shared/types";
import { mockSend } from "../../mock/mockBus";

export async function sendMessage<A extends Action>(action: A, payload: RequestOf<A>): Promise<ResponseOf<A>> {
  if (MOCK_MODE) return mockSend(action, payload);
  const requestId = crypto.randomUUID();
  const res: MessageResponse<ResponseOf<A>> = await chrome.runtime.sendMessage({ action, requestId, payload });
  if (!res?.ok) throw new Error(res?.error ?? `Request ${action} failed`);
  return res.data as ResponseOf<A>;
}

export function useMessageBus() {
  return useMemo(() => ({ send: sendMessage }), []);
}

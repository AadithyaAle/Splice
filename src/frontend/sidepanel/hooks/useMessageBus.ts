// P1: typed send/receive with the service worker, using only action names from messages.ts.
import type { Action, RequestOf, ResponseOf } from "@shared/messages";
import type { MessageResponse } from "@shared/types";

export function useMessageBus() {
  async function send<A extends Action>(action: A, payload: RequestOf<A>): Promise<ResponseOf<A>> {
    const requestId = crypto.randomUUID();
    const res: MessageResponse<ResponseOf<A>> = await chrome.runtime.sendMessage({ action, requestId, payload });
    if (!res?.ok) throw new Error(res?.error ?? `Request ${action} failed`);
    return res.data as ResponseOf<A>;
  }
  return { send };
}

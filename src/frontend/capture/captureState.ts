// P1: the latest capture result, shared between the service worker and the Side Panel
// through chrome.storage.session (cleared when the browser closes).
import type { CapturedSnippet } from "@shared/types";

export const LAST_CAPTURE_KEY = "splice.frontend.lastCapture";

export type CaptureErrorCode = "empty-selection" | "restricted-page" | "no-tab" | "failed";

export type CaptureState =
  | { ok: true; snippet: CapturedSnippet; truncated: boolean; at: string }
  | { ok: false; code: CaptureErrorCode; message: string; at: string };

export async function readLastCapture(): Promise<CaptureState | null> {
  const got = await chrome.storage.session.get(LAST_CAPTURE_KEY);
  return (got[LAST_CAPTURE_KEY] as CaptureState | undefined) ?? null;
}

export function writeLastCapture(state: CaptureState): Promise<void> {
  return chrome.storage.session.set({ [LAST_CAPTURE_KEY]: state });
}

export function onCaptureChange(cb: (state: CaptureState | null) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "session" && LAST_CAPTURE_KEY in changes) cb((changes[LAST_CAPTURE_KEY].newValue as CaptureState) ?? null);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

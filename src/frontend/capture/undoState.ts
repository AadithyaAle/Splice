// P1: result of the last undo run from the hotkey, so an open Side Panel can show it.
import type { InsertResult } from "@shared/types";

export const LAST_UNDO_KEY = "splice.frontend.lastUndo";
export type UndoNotice = { result: InsertResult; at: string };

export function writeLastUndo(result: InsertResult): Promise<void> {
  return chrome.storage.session.set({ [LAST_UNDO_KEY]: { result, at: new Date().toISOString() } satisfies UndoNotice });
}

export function onUndoNotice(cb: (n: UndoNotice) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "session" && changes[LAST_UNDO_KEY]?.newValue) cb(changes[LAST_UNDO_KEY].newValue as UndoNotice);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

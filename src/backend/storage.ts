// P3: chrome.storage.local wrapper: pins, citation toggle, undo stack (last 20).
import { STORAGE_KEYS } from "@shared/constants";
import type { UndoEntry } from "@shared/types";

export async function getPins(): Promise<string[]> {
  const r = await chrome.storage.local.get(STORAGE_KEYS.PINNED_DOCS);
  return (r[STORAGE_KEYS.PINNED_DOCS] as string[] | undefined) ?? [];
}
export async function getCitationToggle(): Promise<boolean> {
  const r = await chrome.storage.local.get(STORAGE_KEYS.CITATION_TOGGLE);
  return Boolean(r[STORAGE_KEYS.CITATION_TOGGLE]);
}
export async function getUndoStack(): Promise<UndoEntry[]> {
  const r = await chrome.storage.local.get(STORAGE_KEYS.UNDO_STACK);
  return (r[STORAGE_KEYS.UNDO_STACK] as UndoEntry[] | undefined) ?? [];
}
// TODO(P3): setPin, setCitationToggle, pushUndo (trim to LIMITS.UNDO_STACK_SIZE).

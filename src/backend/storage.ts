// P3: chrome.storage.local wrapper: pins, citation toggle, undo stack (last 20).
import { LIMITS, STORAGE_KEYS } from "@shared/constants";
import type { UndoEntry } from "@shared/types";

async function read<T>(key: string, fallback: T): Promise<T> {
  const r = await chrome.storage.local.get(key);
  return (r[key] as T | undefined) ?? fallback;
}
async function write<T>(key: string, value: T): Promise<T> {
  await chrome.storage.local.set({ [key]: value });
  return value;
}

// Pins ---------------------------------------------------------------------

export function getPins(): Promise<string[]> {
  return read<string[]>(STORAGE_KEYS.PINNED_DOCS, []);
}
/** Pins or unpins a doc; returns the new pin list (matches SET_PIN's response). */
export async function setPin(docId: string, pinned: boolean): Promise<string[]> {
  const pins = (await getPins()).filter((id) => id !== docId);
  return write(STORAGE_KEYS.PINNED_DOCS, pinned ? [docId, ...pins] : pins);
}

// Citation toggle ----------------------------------------------------------

export async function getCitationToggle(): Promise<boolean> {
  return Boolean(await read(STORAGE_KEYS.CITATION_TOGGLE, false));
}
export function setCitationToggle(enabled: boolean): Promise<boolean> {
  return write(STORAGE_KEYS.CITATION_TOGGLE, enabled);
}

// Undo stack (newest first) ------------------------------------------------

export function getUndoStack(): Promise<UndoEntry[]> {
  return read<UndoEntry[]>(STORAGE_KEYS.UNDO_STACK, []);
}
export async function pushUndo(entry: UndoEntry): Promise<void> {
  const stack = await getUndoStack();
  await write(STORAGE_KEYS.UNDO_STACK, [entry, ...stack].slice(0, LIMITS.UNDO_STACK_SIZE));
}
export async function peekUndo(): Promise<UndoEntry | undefined> {
  return (await getUndoStack())[0];
}
export async function removeUndo(entryId: string): Promise<void> {
  const stack = await getUndoStack();
  await write(STORAGE_KEYS.UNDO_STACK, stack.filter((e) => e.entryId !== entryId));
}

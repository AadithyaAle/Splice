// LOCKED: storage keys, limits and hotkey ids.

export const STORAGE_KEYS = {
  PINNED_DOCS: "splice.pinnedDocs",
  CITATION_TOGGLE: "splice.citationToggle",
  UNDO_STACK: "splice.undoStack",
} as const;

export const COMMANDS = {
  CAPTURE: "capture-selection",
  UNDO: "undo-last-insert",
} as const;

export const LIMITS = {
  UNDO_STACK_SIZE: 20,
  MAX_SNIPPET_CHARS: 10_000,
  MAX_DOCS_TO_RANK: 25,
  DUPLICATE_THRESHOLD: 0.85,
  LLM_RETRIES: 1,
} as const;

export const MOCK_MODE = import.meta.env?.VITE_MOCK_MODE === "true";

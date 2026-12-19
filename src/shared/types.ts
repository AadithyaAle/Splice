// LOCKED: the data contract shared by frontend, ai and backend.
// Change only on main after all three agree, then re-upload to Project Knowledge.

export type DocKind = "doc" | "sheet";

/** Stage 1. Produced by frontend when the capture hotkey fires. */
export interface CapturedSnippet {
  id: string;
  text: string;
  pageUrl: string;
  pageTitle: string;
  capturedAt: string; // ISO 8601
}

/** Stage 2. Produced by backend (driveList). */
export interface DocSummary {
  docId: string;
  title: string;
  kind: DocKind;
  textSample: string; // short excerpt or header row used for ranking
  lastModified: string; // ISO 8601
  pinned: boolean;
  url: string;
}

/** Stage 2. Produced by ai (ranker). */
export interface RankedDoc extends DocSummary {
  score: number; // 0..1, higher is better
  reason: string; // short, shown in the UI
}

/** Raw read handed from backend to ai.parser. Shape of `raw` follows the Google API response. */
export interface RawDocRead {
  docId: string;
  kind: DocKind;
  revisionId: string;
  raw: unknown;
}

export type ListStyle = "none" | "bullet" | "numbered";

export interface DocSection {
  sectionId: string;
  heading: string | null;
  headingLevel: number | null; // 1..6, null for body text before the first heading
  startIndex: number; // Docs API index
  endIndex: number;
  listStyle: ListStyle;
  text: string;
}

export interface SheetColumn {
  sheetName: string;
  columnIndex: number; // 0-based
  header: string;
  sampleValues: string[];
}

/** Stage 3. Produced by ai (parser). Exactly one of sections / columns is filled. */
export interface ParsedDoc {
  docId: string;
  kind: DocKind;
  title: string;
  revisionId: string;
  sections?: DocSection[];
  columns?: SheetColumn[];
}

/** Stage 3. Produced by ai (duplicateCheck). */
export interface DuplicateResult {
  isDuplicate: boolean;
  similarity: number; // 0..1
  matchText?: string;
  matchLocation?: { sectionId?: string; startIndex?: number; sheetName?: string; row?: number };
}

export interface Citation {
  url: string;
  title: string;
}

export type TextStyle = "paragraph" | "bullet" | "numbered" | `heading${1 | 2 | 3 | 4 | 5 | 6}`;

/** Stage 4. Produced by ai (placementEngine). Backend executes it without further interpretation. */
export interface PlacementPlan {
  planId: string;
  snippetId: string;
  docId: string;
  kind: DocKind;
  baseRevisionId: string;
  reason: string;
  citation?: Citation; // present only when the citation toggle is on
  /** For kind = "doc" */
  doc?: {
    sectionId: string;
    insertIndex: number;
    formattedText: string;
    style: TextStyle;
  };
  /** For kind = "sheet" */
  sheet?: {
    sheetName: string;
    row: Record<string, string>; // header -> value
  };
}

export type InsertStatus = "inserted" | "reverted" | "conflict" | "error";

/** Stage 5 and 6. Produced by backend. */
export interface InsertResult {
  status: InsertStatus;
  docId: string;
  planId: string;
  revisionBefore: string;
  revisionAfter?: string;
  insertedRange?: { startIndex: number; endIndex: number } | { sheetName: string; rowIndex: number };
  message?: string;
}

/** Stored by backend (undoManager) for every write; last 20 kept. */
export interface UndoEntry {
  entryId: string;
  docId: string;
  kind: DocKind;
  planId: string;
  revisionBefore: string;
  revisionAfter: string;
  insertedRange: { startIndex: number; endIndex: number } | { sheetName: string; rowIndex: number };
  createdAt: string; // ISO 8601
}

/** Message bus envelope. Action names and payloads live in messages.ts. */
export interface Message<A extends string = string, P = unknown> {
  action: A;
  requestId: string;
  payload: P;
}

export interface MessageResponse<R = unknown> {
  requestId: string;
  ok: boolean;
  data?: R;
  error?: string;
}

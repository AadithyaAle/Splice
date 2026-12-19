// P3: records revisions and applies inverse ops.
//
// Every successful writeDoc / writeSheet calls recordUndo(). undoLast() takes the newest entry and:
//   1. checks the file is still at entry.revisionAfter (nobody edited it since the insert),
//   2. removes exactly what was inserted, in one request guarded by that revision,
//   3. drops the entry from the stack.
// If the file was edited after the insert, nothing is deleted: the result is "conflict" with a
// message, and the entry is dropped so the next undo can reach older inserts.
import type { DocKind, InsertResult, UndoEntry } from "@shared/types";
import { GoogleApiError, googleFetch } from "./auth";
import { DOCS, SHEETS, driveVersion, quoteSheet, url } from "./googleApi";
import { peekUndo, pushUndo, removeUndo } from "./storage";

export async function recordUndo(entry: UndoEntry): Promise<void> {
  await pushUndo(entry);
}

/** Builds and stores the undo entry for a successful insert. Called by the writers. */
export async function recordInsert(result: InsertResult, kind: DocKind): Promise<void> {
  if (result.status !== "inserted" || !result.insertedRange || !result.revisionAfter) return;
  // The insert already happened: a storage failure must not turn it into an error result.
  await recordUndo({
    entryId: globalThis.crypto?.randomUUID?.() ?? `undo_${Date.now().toString(36)}`,
    docId: result.docId,
    kind,
    planId: result.planId,
    revisionBefore: result.revisionBefore,
    revisionAfter: result.revisionAfter,
    insertedRange: result.insertedRange,
    createdAt: new Date().toISOString(),
  }).catch((err) => console.warn("[splice/backend] could not save undo entry:", err));
}

export async function undoLast(): Promise<InsertResult> {
  const entry = await peekUndo();
  if (!entry) {
    return { status: "error", docId: "", planId: "", revisionBefore: "", message: "Nothing to undo." };
  }
  const result = entry.kind === "sheet" ? await undoSheet(entry) : await undoDoc(entry);
  // Keep the entry only on a transient error (network, auth) so the user can retry.
  if (result.status !== "error") await removeUndo(entry.entryId);
  return result;
}

function base(entry: UndoEntry) {
  return { docId: entry.docId, planId: entry.planId, revisionBefore: entry.revisionAfter };
}

const EDITED = "The file was edited after the insert, so Splice left it unchanged. Remove the text by hand if needed.";

// ---------------------------------------------------------------------------
// Docs
// ---------------------------------------------------------------------------

interface DocEl {
  startIndex?: number;
  endIndex?: number;
  paragraph?: {
    bullet?: unknown;
    paragraphStyle?: { namedStyleType?: string };
    elements?: { startIndex?: number; textRun?: { content?: string } }[];
  };
}

async function undoDoc(entry: UndoEntry): Promise<InsertResult> {
  const range = entry.insertedRange;
  if (!("startIndex" in range)) return { ...base(entry), status: "error", message: "Bad undo entry." };
  const { startIndex: s, endIndex: e } = range;

  try {
    const doc = await googleFetch<{ revisionId?: string; body?: { content?: DocEl[] } }>(
      url(`${DOCS}/${entry.docId}`, {
        fields:
          "revisionId,body.content(startIndex,endIndex,paragraph(bullet,paragraphStyle.namedStyleType,elements(startIndex,textRun.content)))",
      }),
    );
    if (doc.revisionId !== entry.revisionAfter) return { ...base(entry), status: "conflict", message: EDITED };

    const content = doc.body?.content ?? [];
    const bodyEnd = content.at(-1)?.endIndex ?? 0;
    const requests = undoRequests(s, e, content, bodyEnd);

    const res = await googleFetch<{ writeControl?: { requiredRevisionId?: string } }>(
      `${DOCS}/${entry.docId}:batchUpdate`,
      { method: "POST", body: JSON.stringify({ requests, writeControl: { requiredRevisionId: entry.revisionAfter } }) },
    );
    return { ...base(entry), status: "reverted", revisionAfter: res.writeControl?.requiredRevisionId, insertedRange: range };
  } catch (err) {
    if (err instanceof GoogleApiError && err.status === 400 && /revision/i.test(err.message)) {
      return { ...base(entry), status: "conflict", message: EDITED };
    }
    return { ...base(entry), status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Exported for unit tests. A paragraph's style lives on its closing newline, so for an insert of
 * "\nText" the right thing to delete is "Text" plus the newline after it: the leading newline
 * then closes the previous paragraph again, carrying the style it had before. The body's last
 * newline can't be deleted, so at the very end of the doc we delete "\nText" instead and copy the
 * previous paragraph's style back.
 */
export function undoRequests(s: number, e: number, content: DocEl[], bodyEnd: number): object[] {
  const startsWithNewline = charAt(content, s) === "\n";
  if (!startsWithNewline) return [del(s, e)];
  if (e + 1 < bodyEnd) return [del(s + 1, e + 1)];

  const prev = paraAt(content, s); // paragraph closed by the leading newline
  const inserted = paraAt(content, s + 1);
  const requests: object[] = [del(s, e)];
  const target = { startIndex: Math.max(1, s - 1), endIndex: Math.max(2, s) };
  const style = prev?.paragraph?.paragraphStyle?.namedStyleType;
  if (style) {
    requests.push({ updateParagraphStyle: { range: target, paragraphStyle: { namedStyleType: style }, fields: "namedStyleType" } });
  }
  if (inserted?.paragraph?.bullet && !prev?.paragraph?.bullet) requests.push({ deleteParagraphBullets: { range: target } });
  return requests;
}

function del(startIndex: number, endIndex: number) {
  return { deleteContentRange: { range: { startIndex, endIndex } } };
}

function paraAt(content: DocEl[], i: number): DocEl | undefined {
  return content.find((el) => el.paragraph && (el.startIndex ?? 0) <= i && i < (el.endIndex ?? 0));
}

function charAt(content: DocEl[], i: number): string | undefined {
  const p = paraAt(content, i);
  for (const el of p?.paragraph?.elements ?? []) {
    const text = el.textRun?.content ?? "";
    const off = i - (el.startIndex ?? 0);
    if (off >= 0 && off < text.length) return text[off];
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

async function undoSheet(entry: UndoEntry): Promise<InsertResult> {
  const range = entry.insertedRange;
  if (!("sheetName" in range)) return { ...base(entry), status: "error", message: "Bad undo entry." };
  const { sheetName, rowIndex } = range;
  const tab = quoteSheet(sheetName);

  try {
    // Drive's version can also move for reasons other than edits, so if it differs, fall back to
    // checking that the appended row is still the last row with data (appends always go last).
    if ((await driveVersion(entry.docId)) !== entry.revisionAfter) {
      const after = await googleFetch<{ values?: unknown[][] }>(
        url(`${SHEETS}/${entry.docId}/values/${encodeURIComponent(`${tab}!A${rowIndex}:ZZ`)}`),
      );
      const rows = after.values ?? [];
      const ownRowPresent = (rows[0] ?? []).some((c) => String(c ?? "").trim());
      const rowsBelow = rows.slice(1).some((r) => r.some((c) => String(c ?? "").trim()));
      if (!ownRowPresent || rowsBelow) return { ...base(entry), status: "conflict", message: EDITED };
    }

    const meta = await googleFetch<{ sheets?: { properties?: { sheetId?: number; title?: string } }[] }>(
      url(`${SHEETS}/${entry.docId}`, { fields: "sheets.properties(sheetId,title)" }),
    );
    const sheetId = meta.sheets?.find((s) => s.properties?.title === sheetName)?.properties?.sheetId;
    if (sheetId === undefined) return { ...base(entry), status: "conflict", message: `Tab "${sheetName}" no longer exists.` };

    await googleFetch(`${SHEETS}/${entry.docId}:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({
        requests: [{ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: rowIndex - 1, endIndex: rowIndex } } }],
      }),
    });
    return { ...base(entry), status: "reverted", revisionAfter: await driveVersion(entry.docId), insertedRange: range };
  } catch (err) {
    return { ...base(entry), status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

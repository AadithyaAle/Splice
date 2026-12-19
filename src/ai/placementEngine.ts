// P2: picks the insertion point and formats the text → PlacementPlan.
//
// How the backend executes a plan (no further interpretation needed):
//   Docs:  insertText { location: { index: doc.insertIndex }, text: doc.formattedText }, then set the
//          inserted paragraph(s) to doc.style (bullets / numbering / heading / normal text).
//          formattedText starts with "\n" when appending after existing text (or ends with "\n" right
//          after a table), has no list
//          markers, and already ends with the citation when one was requested.
//   Sheets: values.append one row to sheet.sheetName, ordering sheet.row by the sheet's headers.
//          sheet.row has exactly one key per header ("" when empty).
import type { CapturedSnippet, Citation, DocSection, ParsedDoc, PlacementPlan, TextStyle } from "@shared/types";
import { generateJson } from "./geminiClient";
import {
  buildDocPlacementPrompt,
  buildSheetPlacementPrompt,
  DOC_PLACEMENT_SCHEMA,
  PLACEMENT_SYSTEM_DOC,
  PLACEMENT_SYSTEM_SHEET,
  SHEET_PLACEMENT_SCHEMA,
  type DocPlacementReply,
  type SheetPlacementReply,
} from "./prompts/placement";

export async function planPlacement(snippet: CapturedSnippet, doc: ParsedDoc, includeCitation: boolean): Promise<PlacementPlan> {
  const citation: Citation | undefined = includeCitation ? { url: snippet.pageUrl, title: snippet.pageTitle || snippet.pageUrl } : undefined;
  const base = {
    planId: newId(),
    snippetId: snippet.id,
    docId: doc.docId,
    kind: doc.kind,
    baseRevisionId: doc.revisionId,
    ...(citation && { citation }),
  };
  return doc.kind === "sheet" ? { ...base, ...(await planSheet(snippet, doc, citation)) } : { ...base, ...(await planDoc(snippet, doc, citation)) };
}

// ---------------------------------------------------------------------------
// Docs
// ---------------------------------------------------------------------------

async function planDoc(snippet: CapturedSnippet, doc: ParsedDoc, citation?: Citation): Promise<Pick<PlacementPlan, "doc" | "reason">> {
  const sections = doc.sections ?? [];

  if (sections.length === 0) {
    const text = cleanText(snippet.text);
    return {
      reason: "The document is empty, so the snippet goes at the top.",
      doc: { sectionId: "", insertIndex: 1, formattedText: withCitation(text, citation), style: "paragraph" },
    };
  }

  let reply: DocPlacementReply;
  try {
    reply = await generateJson<DocPlacementReply>(buildDocPlacementPrompt(snippet, doc), DOC_PLACEMENT_SCHEMA, {
      system: PLACEMENT_SYSTEM_DOC,
      validate: (r) =>
        !sections.some((s) => s.sectionId === r.sectionId)
          ? `sectionId must be one of ${sections.map((s) => s.sectionId).join(", ")}`
          : !cleanText(r.formattedText)
            ? "formattedText is empty"
            : null,
    });
  } catch (err) {
    // Gemini unavailable: still give the user something to approve or edit.
    const last = sections.at(-1)!;
    console.warn("[splice/ai] placement fell back to end of document:", err instanceof Error ? err.message : err);
    reply = { sectionId: last.sectionId, style: styleFromList(last), formattedText: snippet.text, reason: "AI placement unavailable; added to the end of the document." };
  }

  const section = sections.find((s) => s.sectionId === reply.sectionId)!;
  const style = normaliseStyle(reply.style, section);
  const lines = cleanText(reply.formattedText)
    .split("\n")
    .map((l) => stripMarker(l).trim())
    .filter(Boolean);
  const body = withCitation(lines.join("\n"), citation);

  // endIndex is just past the section's last newline. Normally insert before that newline, starting a
  // new paragraph, so the text lands inside the section instead of in the next heading. If the section
  // ends with a table, endIndex - 1 is inside the last cell, so insert at endIndex instead (the start of
  // the next paragraph; Docs always keeps a paragraph after a table) and end the text with "\n".
  const endsWithTable = section.text.split("\n").at(-1)?.startsWith("| ") ?? false;
  return {
    reason: reply.reason.trim() || `Added to ${section.heading ? `"${section.heading}"` : "the top of the document"}.`,
    doc: {
      sectionId: section.sectionId,
      insertIndex: endsWithTable ? section.endIndex : Math.max(1, section.endIndex - 1),
      formattedText: endsWithTable ? `${body}\n` : `\n${body}`,
      style,
    },
  };
}

const STYLES: TextStyle[] = ["paragraph", "bullet", "numbered", "heading1", "heading2", "heading3", "heading4", "heading5", "heading6"];

function normaliseStyle(style: string, section: DocSection): TextStyle {
  const s = STYLES.includes(style as TextStyle) ? (style as TextStyle) : styleFromList(section);
  // Keep lists consistent: inside a bullet list, a "paragraph" reply is almost always meant as a bullet.
  if (s === "paragraph" && section.listStyle !== "none") return styleFromList(section);
  return s;
}

function styleFromList(section: DocSection): TextStyle {
  return section.listStyle === "bullet" ? "bullet" : section.listStyle === "numbered" ? "numbered" : "paragraph";
}

function withCitation(text: string, citation?: Citation): string {
  if (!citation) return text;
  const source = citation.title && citation.title !== citation.url ? `${citation.title}, ${citation.url}` : citation.url;
  return `${text} (Source: ${source})`;
}

const stripMarker = (line: string) => line.replace(/^\s*(?:[-*•‣◦]|\d+[.)])\s+/, "");
const cleanText = (t: string) => t.replace(/\r\n?/g, "\n").replace(/\n{2,}/g, "\n").trim();

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

async function planSheet(snippet: CapturedSnippet, doc: ParsedDoc, citation?: Citation): Promise<Pick<PlacementPlan, "sheet" | "reason">> {
  const columns = doc.columns ?? [];
  const sheetNames = [...new Set(columns.map((c) => c.sheetName))];
  if (sheetNames.length === 0) throw new Error("This sheet has no header row, so there is nowhere to add the snippet.");

  let reply: SheetPlacementReply;
  try {
    reply = await generateJson<SheetPlacementReply>(buildSheetPlacementPrompt(snippet, doc), SHEET_PLACEMENT_SCHEMA, {
      system: PLACEMENT_SYSTEM_SHEET,
      validate: (r) => (!sheetNames.includes(r.sheetName) ? `sheetName must be one of ${sheetNames.join(", ")}` : null),
    });
  } catch (err) {
    console.warn("[splice/ai] sheet placement fell back to heuristics:", err instanceof Error ? err.message : err);
    reply = { sheetName: sheetNames[0], cells: [], reason: "AI placement unavailable; filled what could be matched." };
  }

  const headers = columns.filter((c) => c.sheetName === reply.sheetName).map((c) => c.header);
  const given = new Map(reply.cells.map((c) => [c.header.trim().toLowerCase(), c.value.trim()]));
  const modelFilled = headers.some((h) => given.get(h.toLowerCase()));
  const row: Record<string, string> = {};
  for (const h of headers) row[h] = given.get(h.toLowerCase()) ?? "";

  // Deterministic fill-ins the model may have skipped.
  const find = (re: RegExp) => headers.find((h) => re.test(h) && !row[h]);
  const urlCol = find(/\b(url|link|source)\b/i);
  if (urlCol && (citation || /\b(url|link)\b/i.test(urlCol))) row[urlCol] = snippet.pageUrl;
  const titleCol = find(/\b(title|page|article)\b/i);
  if (titleCol) row[titleCol] = snippet.pageTitle;
  const dateCol = find(/\b(date|added|captured|saved)\b/i);
  if (dateCol && snippet.capturedAt) row[dateCol] = snippet.capturedAt.slice(0, 10);
  if (!modelFilled) {
    // No model output: put the snippet itself in a notes-like column, else the first empty one.
    const textCol = find(/\b(note|notes|text|quote|snippet|summary|content|description)\b/i) ?? headers.find((h) => !row[h]);
    if (textCol) row[textCol] = snippet.text.trim();
  }

  return { reason: reply.reason.trim() || `New row in "${reply.sheetName}".`, sheet: { sheetName: reply.sheetName, row } };
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `plan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// P2: placement + formatting prompt and JSON schema.
// The model picks WHERE (a section or a sheet) and HOW (style + rewritten text).
// Exact Docs indexes and the citation are computed in code, never by the model.
import type { CapturedSnippet, ParsedDoc } from "@shared/types";
import type { JsonSchema } from "../geminiClient";

/** Keep prompts small for the free tier. */
const MAX_SECTIONS = 40;
const MAX_SECTION_CHARS = 600;
const MAX_SNIPPET_CHARS = 4000;

export const PLACEMENT_SYSTEM_DOC = `You place a snippet of web text into the best spot of the user's Google Doc and rewrite it to fit.
Rules:
- Pick the single section whose topic best matches the snippet. If none fits, pick the last section.
- Match that section's style: if it is a bullet or numbered list, write one concise list item (or a few if the snippet has several distinct points); if it is prose, write a short paragraph in the same tone.
- Keep every fact from the snippet. Do not add facts, opinions or sources.
- Do not include list markers like "-", "*" or "1." in the text; the document adds them. Separate multiple items with a newline.
- Use "heading1".."heading6" only if the snippet itself is a title. Otherwise use "paragraph", "bullet" or "numbered".
- Reply with JSON only.`;

export const PLACEMENT_SYSTEM_SHEET = `You add a snippet of web text as one new row in the user's Google Sheet.
Rules:
- Pick the sheet whose columns best fit the snippet.
- Fill each column from the snippet or its page info, matching the style of the sample values (date format, capitalisation, short labels).
- Put the page URL in a URL, link or source column and the page title in a title column when those exist.
- Leave a column as "" if nothing fits. Do not invent data.
- Reply with JSON only.`;

function snippetBlock(s: CapturedSnippet): string {
  return `SNIPPET:\n${s.text.slice(0, MAX_SNIPPET_CHARS)}\n\nPAGE TITLE: ${s.pageTitle}\nPAGE URL: ${s.pageUrl}\nCAPTURED: ${s.capturedAt}`;
}

export function buildDocPlacementPrompt(snippet: CapturedSnippet, doc: ParsedDoc): string {
  const sections = (doc.sections ?? []).slice(-MAX_SECTIONS).map((s) => {
    const head = s.heading ? `${"#".repeat(s.headingLevel ?? 1)} ${s.heading}` : "(top of document, no heading)";
    const body = s.text.length > MAX_SECTION_CHARS ? `${s.text.slice(0, MAX_SECTION_CHARS)}…` : s.text || "(empty)";
    return `[${s.sectionId}] ${head}\nstyle: ${s.listStyle}\n${body}`;
  });
  return `${snippetBlock(snippet)}\n\nDOCUMENT "${doc.title}" SECTIONS:\n${sections.join("\n\n")}`;
}

export function buildSheetPlacementPrompt(snippet: CapturedSnippet, doc: ParsedDoc): string {
  const bySheet = new Map<string, string[]>();
  for (const c of doc.columns ?? []) {
    const samples = c.sampleValues.filter(Boolean).slice(-3).map((v) => JSON.stringify(v.slice(0, 80)));
    bySheet.set(c.sheetName, [...(bySheet.get(c.sheetName) ?? []), `- "${c.header}" e.g. ${samples.join(", ") || "(no samples)"}`]);
  }
  const sheets = [...bySheet].map(([name, cols]) => `SHEET "${name}" COLUMNS:\n${cols.join("\n")}`);
  return `${snippetBlock(snippet)}\n\nSPREADSHEET "${doc.title}"\n${sheets.join("\n\n")}`;
}

export interface DocPlacementReply {
  sectionId: string;
  style: string;
  formattedText: string;
  reason: string;
}

export const DOC_PLACEMENT_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    sectionId: { type: "string", description: "id of the chosen section, e.g. s3" },
    style: { type: "string", enum: ["paragraph", "bullet", "numbered", "heading1", "heading2", "heading3", "heading4", "heading5", "heading6"] },
    formattedText: { type: "string", description: "The rewritten snippet, without list markers." },
    reason: { type: "string", description: "One short sentence shown to the user." },
  },
  required: ["sectionId", "style", "formattedText", "reason"],
};

export interface SheetPlacementReply {
  sheetName: string;
  cells: { header: string; value: string }[];
  reason: string;
}

// Gemini structured output needs fixed keys, so the row is a list of {header, value} pairs.
export const SHEET_PLACEMENT_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    sheetName: { type: "string" },
    cells: {
      type: "array",
      items: {
        type: "object",
        properties: { header: { type: "string" }, value: { type: "string" } },
        required: ["header", "value"],
      },
    },
    reason: { type: "string", description: "One short sentence shown to the user." },
  },
  required: ["sheetName", "cells", "reason"],
};

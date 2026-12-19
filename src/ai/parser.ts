// P2: raw Doc/Sheet read → ParsedDoc sections or columns.
//
// Accepts the Google API responses the backend already gets:
//   Docs:   documents.get (body.content with paragraphs, lists, tables)
//   Sheets: spreadsheets.get with includeGridData, OR values.batchGet ({ valueRanges }), OR
//           a plain { title, sheets: [{ title, values: string[][] }] }.
// Row 1 of each sheet is treated as the header row.
import type { DocSection, ListStyle, ParsedDoc, RawDocRead, SheetColumn } from "@shared/types";

/** How many data rows per column to keep as samples for placement and duplicate checks. */
export const SAMPLE_ROWS = 20;

export function parseDoc(read: RawDocRead): ParsedDoc {
  return read.kind === "sheet" ? parseSheet(read) : parseGoogleDoc(read);
}

// ---------------------------------------------------------------------------
// Google Docs
// ---------------------------------------------------------------------------

interface GDocElement {
  startIndex?: number;
  endIndex?: number;
  paragraph?: {
    elements?: { textRun?: { content?: string } }[];
    paragraphStyle?: { namedStyleType?: string };
    bullet?: { listId?: string; nestingLevel?: number };
  };
  table?: { tableRows?: { tableCells?: { content?: GDocElement[] }[] }[] };
}

interface GDoc {
  title?: string;
  revisionId?: string;
  body?: { content?: GDocElement[] };
  lists?: Record<string, { listProperties?: { nestingLevels?: { glyphType?: string; glyphSymbol?: string }[] } }>;
}

interface Para {
  start: number;
  end: number;
  text: string;
  headingLevel: number | null;
  list: ListStyle;
  nesting: number;
  isTableRow?: boolean;
}

function parseGoogleDoc(read: RawDocRead): ParsedDoc {
  const doc = (read.raw ?? {}) as GDoc;
  const paras = flatten(doc.body?.content ?? [], doc);

  const sections: DocSection[] = [];
  let current: { heading: Para | null; body: Para[] } | null = null;
  const close = () => {
    if (!current) return;
    const { heading, body } = current;
    if (!heading && body.every((p) => !p.text.trim())) return; // skip an empty preamble
    const first = heading ?? body[0];
    const last = body.at(-1) ?? heading!;
    sections.push({
      sectionId: `s${sections.length + 1}`,
      heading: heading?.text.trim() ?? null,
      headingLevel: heading?.headingLevel ?? null,
      startIndex: first.start,
      endIndex: last.end,
      listStyle: dominantListStyle(body),
      text: renderLines(body),
    });
  };

  for (const p of paras) {
    if (p.headingLevel !== null) {
      close();
      current = { heading: p, body: [] };
    } else {
      current ??= { heading: null, body: [] };
      current.body.push(p);
    }
  }
  close();

  return {
    docId: read.docId,
    kind: "doc",
    title: doc.title ?? "",
    revisionId: read.revisionId || doc.revisionId || "",
    sections,
  };
}

/** Paragraphs in document order. Tables become one line per row ("| a | b |"); placement relies on that marker. */
function flatten(content: GDocElement[], doc: GDoc): Para[] {
  const out: Para[] = [];
  for (const el of content) {
    const start = el.startIndex ?? 0;
    const end = el.endIndex ?? start;
    if (el.paragraph) {
      const p = el.paragraph;
      const text = (p.elements ?? []).map((e) => e.textRun?.content ?? "").join("").replace(/\n$/, "");
      out.push({
        start,
        end,
        text,
        headingLevel: headingLevel(p.paragraphStyle?.namedStyleType),
        list: p.bullet ? listStyleOf(doc, p.bullet.listId, p.bullet.nestingLevel ?? 0) : "none",
        nesting: p.bullet?.nestingLevel ?? 0,
      });
    } else if (el.table) {
      for (const row of el.table.tableRows ?? []) {
        const cells = (row.tableCells ?? []).map((c) => flatten(c.content ?? [], doc).map((p) => p.text).join(" ").trim());
        out.push({ start, end, text: `| ${cells.join(" | ")} |`, headingLevel: null, list: "none", nesting: 0, isTableRow: true });
      }
    }
  }
  return out;
}

function headingLevel(style?: string): number | null {
  const m = style?.match(/^HEADING_([1-6])$/);
  return m ? Number(m[1]) : null;
}

const NUMBERED_GLYPHS = /DECIMAL|ALPHA|ROMAN|ZERO_DECIMAL/;

function listStyleOf(doc: GDoc, listId: string | undefined, level: number): ListStyle {
  const glyph = listId ? doc.lists?.[listId]?.listProperties?.nestingLevels?.[level] : undefined;
  if (glyph?.glyphType && NUMBERED_GLYPHS.test(glyph.glyphType)) return "numbered";
  return "bullet";
}

function dominantListStyle(body: Para[]): ListStyle {
  const counts: Record<ListStyle, number> = { none: 0, bullet: 0, numbered: 0 };
  for (const p of body) if (p.text.trim() && !p.isTableRow) counts[p.list]++;
  const best = (Object.keys(counts) as ListStyle[]).sort((a, b) => counts[b] - counts[a])[0];
  return counts[best] > 0 ? best : "none";
}

/** Body text with list markers, so placement can copy the doc's style ("- item", "1. item"). */
function renderLines(body: Para[]): string {
  const lines: string[] = [];
  let n = 0;
  for (const p of body) {
    const text = p.text.trim();
    if (!text) continue;
    n = p.list === "numbered" ? n + 1 : 0;
    const indent = "  ".repeat(p.nesting);
    lines.push(p.list === "bullet" ? `${indent}- ${text}` : p.list === "numbered" ? `${indent}${n}. ${text}` : text);
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Google Sheets
// ---------------------------------------------------------------------------

interface GridSheet {
  properties?: { title?: string };
  data?: { rowData?: { values?: { formattedValue?: string }[] }[] }[];
  title?: string;
  values?: unknown[][];
}

interface RawSheet {
  properties?: { title?: string };
  title?: string;
  sheets?: GridSheet[];
  valueRanges?: { range?: string; values?: unknown[][] }[];
}

function parseSheet(read: RawDocRead): ParsedDoc {
  const raw = (read.raw ?? {}) as RawSheet;
  const grids: { name: string; rows: string[][] }[] = [];

  if (raw.valueRanges) {
    for (const vr of raw.valueRanges) {
      grids.push({ name: sheetNameFromRange(vr.range), rows: toStrings(vr.values ?? []) });
    }
  }
  for (const s of raw.sheets ?? []) {
    const name = s.properties?.title ?? s.title ?? "Sheet1";
    if (s.values) grids.push({ name, rows: toStrings(s.values) });
    else if (s.data) {
      const rows = (s.data[0]?.rowData ?? []).map((r) => (r.values ?? []).map((v) => v.formattedValue ?? ""));
      grids.push({ name, rows });
    }
  }

  const columns: SheetColumn[] = [];
  for (const { name, rows } of grids) {
    const header = rows[0] ?? [];
    const data = rows.slice(1).filter((r) => r.some((c) => c.trim()));
    header.forEach((h, i) => {
      if (!h.trim()) return;
      columns.push({
        sheetName: name,
        columnIndex: i,
        header: h.trim(),
        sampleValues: data.slice(-SAMPLE_ROWS).map((r) => (r[i] ?? "").trim()),
      });
    });
  }

  return {
    docId: read.docId,
    kind: "sheet",
    title: raw.properties?.title ?? raw.title ?? "",
    revisionId: read.revisionId,
    columns,
  };
}

function sheetNameFromRange(range?: string): string {
  if (!range) return "Sheet1";
  const name = range.includes("!") ? range.slice(0, range.lastIndexOf("!")) : range;
  return name.replace(/^'(.*)'$/, "$1").replace(/''/g, "'");
}

function toStrings(values: unknown[][]): string[][] {
  return values.map((r) => r.map((c) => (c === null || c === undefined ? "" : String(c))));
}

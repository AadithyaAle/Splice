// P3: reads sheet names, headers and rows.
// raw = { properties, sheets } from spreadsheets.get plus { valueRanges } from values.batchGet,
// both unchanged. P2's parser reads valueRanges for the cell values.
// Sheets has no revision id, so the Drive file "version" stands in for it.
import type { RawDocRead } from "@shared/types";
import { googleFetch } from "./auth";
import { SHEETS, driveVersion, quoteSheet, url } from "./googleApi";

interface SpreadsheetMeta {
  spreadsheetId: string;
  properties?: { title?: string };
  sheets?: { properties?: { sheetId?: number; title?: string; gridProperties?: { rowCount?: number } } }[];
}

export async function readSheet(docId: string): Promise<RawDocRead> {
  const meta = await googleFetch<SpreadsheetMeta>(
    url(`${SHEETS}/${docId}`, { fields: "spreadsheetId,properties.title,sheets.properties" }),
  );
  const names = (meta.sheets ?? []).map((s) => s.properties?.title).filter((t): t is string => !!t);

  const [values, revisionId] = await Promise.all([
    names.length
      ? googleFetch<{ valueRanges?: { range?: string; values?: unknown[][] }[] }>(
          url(`${SHEETS}/${docId}/values:batchGet`, { ranges: names.map(quoteSheet) }),
        )
      : Promise.resolve({ valueRanges: [] }),
    driveVersion(docId),
  ]);

  return {
    docId,
    kind: "sheet",
    revisionId,
    raw: { properties: meta.properties, sheets: meta.sheets, valueRanges: values.valueRanges ?? [] },
  };
}

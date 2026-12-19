// P3: PlacementPlan → one Sheets values.append.
//
// Orders plan.sheet.row by the sheet's current header row and appends it as a new row.
// valueInputOption RAW: web text such as "=SUM(...)" is stored as text, never run as a formula.
// insertedRange.rowIndex is the 1-based row number as shown in Sheets.
import type { InsertResult, PlacementPlan } from "@shared/types";
import { googleFetch } from "./auth";
import { SHEETS, driveVersion, quoteSheet, url } from "./googleApi";
import { recordInsert } from "./undoManager";

export async function writeSheet(plan: PlacementPlan): Promise<InsertResult> {
  const fail = (status: "conflict" | "error", message: string): InsertResult => ({
    status,
    docId: plan.docId,
    planId: plan.planId,
    revisionBefore: plan.baseRevisionId,
    message,
  });

  if (plan.kind !== "sheet" || !plan.sheet) return fail("error", "Plan has no sheet placement.");
  const { sheetName, row } = plan.sheet;
  const tab = quoteSheet(sheetName);

  try {
    const headerRes = await googleFetch<{ values?: unknown[][] }>(url(`${SHEETS}/${plan.docId}/values/${encodeURIComponent(`${tab}!1:1`)}`));
    const headers = (headerRes.values?.[0] ?? []).map((h) => String(h ?? "").trim());
    if (!headers.some(Boolean)) return fail("conflict", `"${sheetName}" has no header row.`);

    // Match plan keys to headers case-insensitively; a header renamed since the preview is a conflict.
    const byKey = new Map(Object.entries(row).map(([k, v]) => [k.trim().toLowerCase(), v]));
    const matched = headers.filter((h) => h && byKey.has(h.toLowerCase())).length;
    if (matched === 0) return fail("conflict", "The sheet's columns changed after the preview. Refresh and try again.");
    const values = [headers.map((h) => (h ? (byKey.get(h.toLowerCase()) ?? "") : ""))];

    const res = await googleFetch<{ updates?: { updatedRange?: string } }>(
      url(`${SHEETS}/${plan.docId}/values/${encodeURIComponent(`${tab}!A1`)}:append`, {
        valueInputOption: "RAW",
        insertDataOption: "INSERT_ROWS",
      }),
      { method: "POST", body: JSON.stringify({ values }) },
    );

    const rowIndex = rowFromRange(res.updates?.updatedRange);
    if (rowIndex === null) return fail("error", "Row was appended but its position is unknown, so it can't be undone.");

    const result: InsertResult = {
      status: "inserted",
      docId: plan.docId,
      planId: plan.planId,
      revisionBefore: plan.baseRevisionId,
      revisionAfter: await driveVersion(plan.docId),
      insertedRange: { sheetName, rowIndex },
    };
    await recordInsert(result, "sheet");
    return result;
  } catch (err) {
    return fail("error", err instanceof Error ? err.message : String(err));
  }
}

/** "'My Sheet'!A12:E12" → 12 */
export function rowFromRange(range?: string): number | null {
  const m = range?.match(/![A-Z]+(\d+)/);
  return m ? Number(m[1]) : null;
}

// P3: PlacementPlan → one Docs batchUpdate.
//
// Executes P2's plan as given: insertText(formattedText) at doc.insertIndex, then styles only the
// inserted paragraph(s). Nothing outside the inserted range is touched.
//
// Conflict safety: the doc's current revision must equal plan.baseRevisionId (checked up front and
// enforced by Google with writeControl.requiredRevisionId). If someone edited the doc after the
// preview, the result is status "conflict" and the caller should re-plan.
import type { InsertResult, PlacementPlan, TextStyle } from "@shared/types";
import { GoogleApiError, googleFetch } from "./auth";
import { DOCS, url } from "./googleApi";
import { recordInsert } from "./undoManager";

interface ParaInfo {
  startIndex?: number;
  endIndex?: number;
  paragraph?: { bullet?: unknown };
}

interface DocState {
  revisionId?: string;
  body?: { content?: ParaInfo[] };
}

export async function writeDoc(plan: PlacementPlan): Promise<InsertResult> {
  const fail = (status: "conflict" | "error", message: string): InsertResult => ({
    status,
    docId: plan.docId,
    planId: plan.planId,
    revisionBefore: plan.baseRevisionId,
    message,
  });

  if (plan.kind !== "doc" || !plan.doc) return fail("error", "Plan has no doc placement.");
  const { insertIndex, formattedText } = plan.doc;
  if (!formattedText) return fail("error", "Nothing to insert.");

  try {
    const state = await googleFetch<DocState>(
      url(`${DOCS}/${plan.docId}`, {
        fields: "revisionId,body.content(startIndex,endIndex,paragraph(bullet))",
      }),
    );
    if (state.revisionId !== plan.baseRevisionId) {
      return fail("conflict", "The document changed after the preview. Refresh the preview and try again.");
    }

    // The new paragraph copies the style of the paragraph it is split from, including list membership.
    const host = (state.body?.content ?? []).find(
      (el) => el.paragraph && (el.startIndex ?? 0) <= insertIndex && insertIndex < (el.endIndex ?? 0),
    );
    const hostIsList = Boolean(host?.paragraph?.bullet);

    const requests = buildRequests(plan, hostIsList);
    const res = await googleFetch<{ writeControl?: { requiredRevisionId?: string } }>(
      `${DOCS}/${plan.docId}:batchUpdate`,
      {
        method: "POST",
        body: JSON.stringify({ requests, writeControl: { requiredRevisionId: plan.baseRevisionId } }),
      },
    );

    const result: InsertResult = {
      status: "inserted",
      docId: plan.docId,
      planId: plan.planId,
      revisionBefore: plan.baseRevisionId,
      revisionAfter: res.writeControl?.requiredRevisionId,
      insertedRange: { startIndex: insertIndex, endIndex: insertIndex + formattedText.length },
    };
    await recordInsert(result, "doc");
    return result;
  } catch (err) {
    if (err instanceof GoogleApiError && err.status === 400 && /revision/i.test(err.message)) {
      return fail("conflict", "The document changed while inserting. Refresh the preview and try again.");
    }
    return fail("error", err instanceof Error ? err.message : String(err));
  }
}

/** Exported for unit tests: the exact batchUpdate requests for a plan. */
export function buildRequests(plan: PlacementPlan, hostIsList: boolean): object[] {
  const { insertIndex, formattedText, style } = plan.doc!;
  // Docs indexes count UTF-16 code units, the same as JS string length.
  const len = formattedText.length;
  const lead = formattedText.startsWith("\n") ? 1 : 0;
  const trail = formattedText.endsWith("\n") && len > lead ? 1 : 0;
  const content = { startIndex: insertIndex + lead, endIndex: insertIndex + len - trail };
  const range = (r: { startIndex: number; endIndex: number }) => ({ range: r });

  const requests: object[] = [{ insertText: { location: { index: insertIndex }, text: formattedText } }];
  if (content.endIndex <= content.startIndex) return requests;

  // Paragraph style: headings get their named style; everything else is normal text.
  requests.push({
    updateParagraphStyle: {
      ...range(content),
      paragraphStyle: { namedStyleType: namedStyle(style) },
      fields: "namedStyleType",
    },
  });

  // Lists: keep an inherited list (so numbering continues), create one only when needed.
  const wantList = style === "bullet" || style === "numbered";
  if (wantList && !hostIsList) {
    requests.push({
      createParagraphBullets: {
        ...range(content),
        bulletPreset: style === "numbered" ? "NUMBERED_DECIMAL_ALPHA_ROMAN" : "BULLET_DISC_CIRCLE_SQUARE",
      },
    });
  } else if (!wantList && hostIsList) {
    requests.push({ deleteParagraphBullets: range(content) });
  }

  // Drop character styles copied from neighbouring text (a bold heading, a link) so the
  // snippet takes the paragraph's own style.
  requests.push({
    updateTextStyle: {
      ...range(content),
      textStyle: {},
      fields: "bold,italic,underline,strikethrough,link",
    },
  });

  // Citation: make the URL inside "(Source: ...)" a real link.
  const citeUrl = plan.citation?.url;
  if (citeUrl) {
    const at = formattedText.lastIndexOf(citeUrl);
    if (at >= 0) {
      requests.push({
        updateTextStyle: {
          range: { startIndex: insertIndex + at, endIndex: insertIndex + at + citeUrl.length },
          textStyle: { link: { url: citeUrl } },
          fields: "link",
        },
      });
    }
  }
  return requests;
}

function namedStyle(style: TextStyle): string {
  const m = style.match(/^heading([1-6])$/);
  return m ? `HEADING_${m[1]}` : "NORMAL_TEXT";
}

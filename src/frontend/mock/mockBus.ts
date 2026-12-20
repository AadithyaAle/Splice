// P1: mock-mode answers for every bus action, so the panel runs with no AI or backend.
// Uses src/shared/mocks/ plus a sheet sample defined here (frontend-only).
// Dev switches (panel URL query): ?dup=1 forces a duplicate warning, ?fail=INSERT makes that action fail,
// ?undo=conflict makes undo report a conflict.
import { mocks } from "@shared/mocks";
import type { Action, RequestOf, ResponseOf } from "@shared/messages";
import type { DocSummary, InsertResult, ParsedDoc, PlacementPlan } from "@shared/types";
import { CREATE_DOC, type CreateDocReq } from "../pending/createDoc";

const params = new URLSearchParams(typeof location !== "undefined" ? location.search : "");
let pins = new Set(mocks.docSummaries.filter((d) => d.pinned).map((d) => d.docId));
let citation = true;
const created = new Map<string, DocSummary>(); // docs made with CREATE_DOC in this session

export function mockCreateDoc({ title, kind }: CreateDocReq): DocSummary {
  const docId = `new_${created.size + 1}`;
  const doc: DocSummary = { docId, title, kind, textSample: "", lastModified: new Date().toISOString(), pinned: false, url: `https://docs.google.com/document/d/${docId}` };
  created.set(docId, doc);
  return doc;
}

const sheetParsed: ParsedDoc = {
  docId: "sheet_sources",
  kind: "sheet",
  title: "Sources tracker",
  revisionId: "rev_s1",
  columns: [
    { sheetName: "Sheet1", columnIndex: 0, header: "Title", sampleValues: ["Attention is all you need"] },
    { sheetName: "Sheet1", columnIndex: 1, header: "URL", sampleValues: ["https://arxiv.org/abs/1706.03762"] },
    { sheetName: "Sheet1", columnIndex: 2, header: "Topic", sampleValues: ["Transformers"] },
    { sheetName: "Sheet1", columnIndex: 3, header: "Date", sampleValues: ["2026-12-01"] },
  ],
};

function sheetPlan(includeCitation: boolean): PlacementPlan {
  const s = mocks.capturedSnippet;
  return {
    planId: "plan_s1",
    snippetId: s.id,
    docId: "sheet_sources",
    kind: "sheet",
    baseRevisionId: "rev_s1",
    reason: "Mapped the page to a new source row.",
    citation: includeCitation ? { url: s.pageUrl, title: s.pageTitle } : undefined,
    sheet: { sheetName: "Sheet1", row: { Title: s.pageTitle, URL: s.pageUrl, Topic: "RAG", Date: "2026-12-19" } },
  };
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function mockSend<A extends Action>(action: A, payload: RequestOf<A>): Promise<ResponseOf<A>> {
  await delay(250);
  if (params.get("fail") === action) throw new Error(`Mock failure for ${action}`);
  if ((action as string) === CREATE_DOC) return mockCreateDoc(payload as unknown as CreateDocReq) as unknown as ResponseOf<A>;
  const p = payload as any;
  const out = ((): unknown => {
    switch (action) {
      case "CAPTURE_SNIPPET":
        return { ...mocks.capturedSnippet, capturedAt: new Date().toISOString() };
      case "LIST_DOCS":
        if (params.get("empty")) return [];
        return [...created.values(), ...mocks.docSummaries].map((d) => ({ ...d, pinned: pins.has(d.docId) }));
      case "RANK_DOCS":
        if (params.get("empty")) return [];
        return [...[...created.values()].map((d) => ({ ...d, score: 0.2, reason: "Created with Splice" })), ...mocks.rankedDocs].map((d) => ({ ...d, pinned: pins.has(d.docId) }));
      case "PARSE_DOC": {
        const fresh = created.get(p.docId);
        if (fresh) return { docId: fresh.docId, kind: "doc", title: fresh.title, revisionId: "rev_new", sections: [] } satisfies ParsedDoc;
        return p.docId === "sheet_sources" ? sheetParsed : mocks.parsedDoc;
      }
      case "CHECK_DUPLICATE":
        return params.get("dup")
          ? { isDuplicate: true, similarity: 0.91, matchText: "- Combines search with generation", matchLocation: { sectionId: "s2" } }
          : mocks.duplicateResult;
      case "PLAN_PLACEMENT": {
        if (p.doc.kind === "sheet") return sheetPlan(p.includeCitation);
        if (!p.doc.sections?.length) {
          const s = p.snippet;
          const cite = p.includeCitation ? ` (Source: ${s.pageTitle}, ${s.pageUrl})` : "";
          return {
            planId: "plan_new", snippetId: s.id, docId: p.doc.docId, kind: "doc", baseRevisionId: p.doc.revisionId,
            reason: "New doc, so the snippet starts it off.",
            ...(p.includeCitation && { citation: { url: s.pageUrl, title: s.pageTitle } }),
            doc: { sectionId: "", insertIndex: 1, formattedText: s.text + cite, style: "paragraph" },
          } satisfies PlacementPlan;
        }
        const plan = structuredClone(mocks.placementPlan);
        if (!p.includeCitation) delete plan.citation;
        else if (plan.doc && plan.citation) plan.doc.formattedText += ` (Source: ${plan.citation.title}, ${plan.citation.url})`;
        return plan;
      }
      case "INSERT": {
        const plan = p.plan as PlacementPlan;
        const r: InsertResult = plan.kind === "sheet"
          ? { status: "inserted", docId: plan.docId, planId: plan.planId, revisionBefore: plan.baseRevisionId, revisionAfter: "rev_s2", insertedRange: { sheetName: "Sheet1", rowIndex: 3 } }
          : { ...mocks.insertResult, docId: plan.docId, planId: plan.planId };
        return r;
      }
      case "UNDO_LAST":
        return params.get("undo") === "conflict"
          ? { ...mocks.insertResult, status: "conflict", message: "The doc was edited after the insert, so it wasn't undone." }
          : { ...mocks.insertResult, status: "reverted" };
      case "GET_PINS":
        return [...pins];
      case "SET_PIN":
        p.pinned ? pins.add(p.docId) : pins.delete(p.docId);
        return [...pins];
      case "GET_CITATION_TOGGLE":
        return citation;
      case "SET_CITATION_TOGGLE":
        citation = p.enabled;
        return citation;
    }
  })();
  return structuredClone(out) as ResponseOf<A>;
}

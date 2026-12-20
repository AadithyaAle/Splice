// P3: creates a new, empty Google Doc (or Sheet) for the "Create doc" option in the panel.
// Returns it as a DocSummary so the panel can select it straight away.
import type { DocKind, DocSummary } from "@shared/types";
import { googleFetch } from "./auth";
import { DOCS, SHEETS } from "./googleApi";

export async function createDoc(title: string, kind: DocKind = "doc"): Promise<DocSummary> {
  const name = title.trim() || "Untitled Splice doc";

  if (kind === "sheet") {
    const s = await googleFetch<{ spreadsheetId: string; spreadsheetUrl?: string; properties?: { title?: string } }>(SHEETS, {
      method: "POST",
      body: JSON.stringify({ properties: { title: name } }),
    });
    return summary(s.spreadsheetId, s.properties?.title ?? name, "sheet",
      s.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${s.spreadsheetId}/edit`);
  }

  const d = await googleFetch<{ documentId: string; title?: string }>(DOCS, {
    method: "POST",
    body: JSON.stringify({ title: name }),
  });
  return summary(d.documentId, d.title ?? name, "doc", `https://docs.google.com/document/d/${d.documentId}/edit`);
}

function summary(docId: string, title: string, kind: DocKind, url: string): DocSummary {
  return { docId, title, kind, textSample: "", lastModified: new Date().toISOString(), pinned: false, url };
}

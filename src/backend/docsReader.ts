// P3: reads a Doc's full structure and revision id.
// raw = the documents.get response, unchanged (P2's parser reads it directly).
import type { RawDocRead } from "@shared/types";
import { googleFetch } from "./auth";
import { DOCS } from "./googleApi";

export async function readDoc(docId: string): Promise<RawDocRead> {
  const raw = await googleFetch<{ revisionId?: string }>(`${DOCS}/${docId}`);
  return { docId, kind: "doc", revisionId: raw.revisionId ?? "", raw };
}

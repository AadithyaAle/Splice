// P2: keyword scoring + Gemini embeddings → RankedDoc[]. Pinned docs always first.
import type { CapturedSnippet, DocSummary, RankedDoc } from "@shared/types";

export async function rankDocs(_snippet: CapturedSnippet, _docs: DocSummary[]): Promise<RankedDoc[]> {
  throw new Error("TODO(P2)");
}

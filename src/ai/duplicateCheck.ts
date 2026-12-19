// P2: fast local similarity, then a Gemini judgment only for close matches → DuplicateResult.
import type { CapturedSnippet, DuplicateResult, ParsedDoc } from "@shared/types";

export async function checkDuplicate(_snippet: CapturedSnippet, _doc: ParsedDoc): Promise<DuplicateResult> {
  throw new Error("TODO(P2)");
}

// P2: picks the insertion point and formats the text → PlacementPlan.
import type { CapturedSnippet, ParsedDoc, PlacementPlan } from "@shared/types";

export async function planPlacement(
  _snippet: CapturedSnippet,
  _doc: ParsedDoc,
  _includeCitation: boolean,
): Promise<PlacementPlan> {
  throw new Error("TODO(P2)");
}

// Typed access to the sample JSON, for mock mode and tests.
import type { CapturedSnippet, DocSummary, DuplicateResult, InsertResult, ParsedDoc, PlacementPlan, RankedDoc, UndoEntry } from "../types";
import capturedSnippet from "./capturedSnippet.json";
import docSummaries from "./docSummaries.json";
import rankedDocs from "./rankedDocs.json";
import parsedDoc from "./parsedDoc.json";
import duplicateResult from "./duplicateResult.json";
import placementPlan from "./placementPlan.json";
import insertResult from "./insertResult.json";
import undoEntry from "./undoEntry.json";

export const mocks = {
  capturedSnippet: capturedSnippet as CapturedSnippet,
  docSummaries: docSummaries as DocSummary[],
  rankedDocs: rankedDocs as RankedDoc[],
  parsedDoc: parsedDoc as ParsedDoc,
  duplicateResult: duplicateResult as DuplicateResult,
  placementPlan: placementPlan as PlacementPlan,
  insertResult: insertResult as InsertResult,
  undoEntry: undoEntry as UndoEntry,
};

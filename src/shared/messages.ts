// LOCKED: message-bus action names and the payload/response map.
import type {
  CapturedSnippet,
  DocKind,
  DocSummary,
  DuplicateResult,
  InsertResult,
  Message,
  ParsedDoc,
  PlacementPlan,
  RankedDoc,
} from "./types";

export const Actions = {
  CAPTURE_SNIPPET: "CAPTURE_SNIPPET",
  LIST_DOCS: "LIST_DOCS",
  CREATE_DOC: "CREATE_DOC",
  RANK_DOCS: "RANK_DOCS",
  PARSE_DOC: "PARSE_DOC",
  CHECK_DUPLICATE: "CHECK_DUPLICATE",
  PLAN_PLACEMENT: "PLAN_PLACEMENT",
  INSERT: "INSERT",
  UNDO_LAST: "UNDO_LAST",
  GET_PINS: "GET_PINS",
  SET_PIN: "SET_PIN",
  GET_CITATION_TOGGLE: "GET_CITATION_TOGGLE",
  SET_CITATION_TOGGLE: "SET_CITATION_TOGGLE",
} as const;

export type Action = (typeof Actions)[keyof typeof Actions];

/** request payload and response data for each action */
export interface MessageMap {
  CAPTURE_SNIPPET: { req: { tabId?: number }; res: CapturedSnippet };
  LIST_DOCS: { req: Record<string, never>; res: DocSummary[] };
  CREATE_DOC: { req: { title: string; kind: DocKind }; res: DocSummary };
  RANK_DOCS: { req: { snippet: CapturedSnippet; docs: DocSummary[] }; res: RankedDoc[] };
  PARSE_DOC: { req: { docId: string }; res: ParsedDoc };
  CHECK_DUPLICATE: { req: { snippet: CapturedSnippet; doc: ParsedDoc }; res: DuplicateResult };
  PLAN_PLACEMENT: {
    req: { snippet: CapturedSnippet; doc: ParsedDoc; includeCitation: boolean };
    res: PlacementPlan;
  };
  INSERT: { req: { plan: PlacementPlan }; res: InsertResult };
  UNDO_LAST: { req: Record<string, never>; res: InsertResult };
  GET_PINS: { req: Record<string, never>; res: string[] };
  SET_PIN: { req: { docId: string; pinned: boolean }; res: string[] };
  GET_CITATION_TOGGLE: { req: Record<string, never>; res: boolean };
  SET_CITATION_TOGGLE: { req: { enabled: boolean }; res: boolean };
}

export type RequestOf<A extends Action> = MessageMap[A]["req"];
export type ResponseOf<A extends Action> = MessageMap[A]["res"];
export type BusMessage<A extends Action = Action> = Message<A, RequestOf<A>>;

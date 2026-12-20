// P1: TEMPORARY until CREATE_DOC is added to src/shared/messages.ts (proposed 2026-12-20).
// Proposed contract: CREATE_DOC: { req: { title: string; kind: DocKind }; res: DocSummary }.
// Once it lands on main, delete this file and use send("CREATE_DOC", ...) directly.
import type { DocKind, DocSummary } from "@shared/types";

export const CREATE_DOC = "CREATE_DOC" as const;
export type CreateDocReq = { title: string; kind: DocKind };
export type CreateDocRes = DocSummary;

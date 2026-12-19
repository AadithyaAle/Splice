// P3: records revisions and applies inverse ops.
import type { InsertResult, UndoEntry } from "@shared/types";
export async function recordUndo(_entry: UndoEntry): Promise<void> {
  throw new Error("TODO(P3)");
}
export async function undoLast(): Promise<InsertResult> {
  throw new Error("TODO(P3)");
}

// P2: duplicate-judgment prompt and JSON schema.
// Only called when the local similarity pass finds a close (but not certain) match.
import type { JsonSchema } from "../geminiClient";

export const DUPLICATE_SYSTEM = `You check whether a snippet of text the user wants to save is already in their document.
Rules:
- A duplicate means the document already states the same facts or claim, even if worded differently.
- Related or overlapping topics are NOT duplicates if the snippet adds new information.
- Judge only from the candidates given. Do not use outside knowledge.
- Reply with JSON only.`;

export interface DuplicateCandidate {
  index: number;
  where: string; // e.g. 'section "RAG"' or 'sheet "Sources", row values'
  text: string;
}

export function buildDuplicatePrompt(snippet: string, candidates: DuplicateCandidate[]): string {
  const list = candidates.map((c) => `[${c.index}] (${c.where})\n${c.text}`).join("\n\n");
  return `SNIPPET:\n${snippet}\n\nCANDIDATES FROM THE DOCUMENT:\n${list}\n\nIs the snippet already in the document? If yes, give the index of the matching candidate.`;
}

export interface DuplicateJudgment {
  isDuplicate: boolean;
  matchIndex: number; // -1 when not a duplicate
  confidence: number; // 0..1
}

export const DUPLICATE_SCHEMA: JsonSchema = {
  type: "object",
  properties: {
    isDuplicate: { type: "boolean" },
    matchIndex: { type: "integer", description: "Index of the matching candidate, or -1 if not a duplicate." },
    confidence: { type: "number", description: "0 to 1: how sure you are." },
  },
  required: ["isDuplicate", "matchIndex", "confidence"],
};

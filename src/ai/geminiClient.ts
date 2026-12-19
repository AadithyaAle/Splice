// P2: Gemini API calls with structured JSON output (via @google/genai).
// API key comes from config (VITE_GEMINI_API_KEY), never hardcoded.
import { GoogleGenAI } from "@google/genai";

const apiKey = import.meta.env?.VITE_GEMINI_API_KEY as string | undefined;
export const GEMINI_MODEL = (import.meta.env?.VITE_GEMINI_MODEL as string | undefined) ?? "gemini-2.5-flash";
export const GEMINI_EMBEDDING_MODEL =
  (import.meta.env?.VITE_GEMINI_EMBEDDING_MODEL as string | undefined) ?? "gemini-embedding-001";

let client: GoogleGenAI | null = null;
export function getGemini(): GoogleGenAI {
  if (!apiKey) throw new Error("VITE_GEMINI_API_KEY is not set");
  client ??= new GoogleGenAI({ apiKey });
  return client;
}

/** Send a prompt plus a JSON schema and return parsed JSON. TODO(P2): validate and retry once on invalid output. */
export async function generateJson<T>(_prompt: string, _schema: object): Promise<T> {
  throw new Error("TODO(P2): implement generateJson with responseMimeType application/json + responseSchema");
}

/** Embed texts for ranking and duplicate checks. */
export async function embed(_texts: string[]): Promise<number[][]> {
  throw new Error("TODO(P2): implement embed with GEMINI_EMBEDDING_MODEL");
}

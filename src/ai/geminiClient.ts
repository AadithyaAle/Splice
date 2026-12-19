// P2: the only place in src/ai that talks to the Gemini API (via @google/genai).
// Every other AI module calls generateJson() or embed(); none of them import the SDK directly.
//
// Config: the API key and model names come from config, never from code.
//   1. configureGemini({ apiKey, model, ... }) at runtime (e.g. a key the user saved in chrome.storage), else
//   2. Vite env: VITE_GEMINI_API_KEY, VITE_GEMINI_MODEL, VITE_GEMINI_EMBEDDING_MODEL (see .env.example).
import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { LIMITS } from "@shared/constants";

/**
 * Free-tier models only (Arini, 2026-12-19: every model we use must be on the Gemini API free tier).
 * DEFAULT_MODEL is the team's choice. FALLBACK_MODEL and the embedding model are listed as
 * "Free of charge" on https://ai.google.dev/gemini-api/docs/pricing. If DEFAULT_MODEL is not
 * found (404), out of quota (429) or overloaded (5xx), the call goes once to FALLBACK_MODEL.
 */
export const DEFAULT_MODEL = "gemini-helium";
export const FALLBACK_MODEL = "gemini-3.1-flash-lite";
export const DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
export const FREE_TIER_MODELS: readonly string[] = [DEFAULT_MODEL, FALLBACK_MODEL, DEFAULT_EMBEDDING_MODEL];

export interface GeminiConfig {
  apiKey?: string;
  model?: string;
  embeddingModel?: string;
}

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
let config: Required<GeminiConfig> = {
  apiKey: env.VITE_GEMINI_API_KEY ?? "",
  model: env.VITE_GEMINI_MODEL || DEFAULT_MODEL,
  embeddingModel: env.VITE_GEMINI_EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL,
};
let client: GoogleGenAI | null = null;
warnIfNotFreeTier();

function warnIfNotFreeTier(): void {
  for (const m of [config.model, config.embeddingModel]) {
    if (!FREE_TIER_MODELS.includes(m)) console.warn(`[splice/ai] ${m} is not on the free-tier list in geminiClient.ts`);
  }
}

/** Override any config value at runtime. Resets the cached SDK client. */
export function configureGemini(next: GeminiConfig): void {
  config = {
    apiKey: next.apiKey ?? config.apiKey,
    model: next.model || config.model,
    embeddingModel: next.embeddingModel || config.embeddingModel,
  };
  client = null;
  warnIfNotFreeTier();
}

export function getGeminiConfig(): Readonly<Omit<Required<GeminiConfig>, "apiKey">> & { hasApiKey: boolean } {
  return { model: config.model, embeddingModel: config.embeddingModel, hasApiKey: Boolean(config.apiKey) };
}

/** Test hook: swap in a fake SDK client (also clears the request budget). Pass null to go back to the real one. */
export function setGeminiClientForTests(fake: GoogleGenAI | null): void {
  client = fake;
  recentRequests.length = 0;
}

function getClient(): GoogleGenAI {
  if (client) return client;
  if (!config.apiKey) throw new GeminiError("config", "Gemini API key is not set (VITE_GEMINI_API_KEY or configureGemini).");
  client = new GoogleGenAI({ apiKey: config.apiKey });
  return client;
}

export type GeminiErrorKind = "config" | "api" | "rate_limit" | "invalid_output" | "blocked";

export class GeminiError extends Error {
  constructor(
    public kind: GeminiErrorKind,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

// ---------------------------------------------------------------------------
// Structured JSON generation
// ---------------------------------------------------------------------------

/** The subset of JSON Schema we use in prompts/*.ts and check locally. */
export interface JsonSchema {
  type?: "object" | "array" | "string" | "number" | "integer" | "boolean" | "null";
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: readonly (string | number | boolean)[];
  description?: string;
  [extra: string]: unknown;
}

export interface GenerateJsonOptions<T> {
  /** System instruction: the role and rules. Keep the prompt itself for the per-call data. */
  system?: string;
  /** Extra check beyond the schema (e.g. "insertIndex is inside the section"). Return an error string to retry. */
  validate?: (value: T) => string | null;
  /** Gemini 3 thinking depth. Default "low" to save tokens; raise only where quality needs it. */
  thinkingLevel?: "minimal" | "low" | "medium" | "high";
  maxOutputTokens?: number;
  /** Override the configured model for this call only. */
  model?: string;
}

/**
 * Send a prompt plus a JSON schema and return parsed, validated JSON.
 * Retries LIMITS.LLM_RETRIES time(s) on invalid output, telling the model what was wrong.
 * Each attempt is one request, plus one to FALLBACK_MODEL if gemini-helium fails: worst case 4, usually 1.
 */
export async function generateJson<T>(prompt: string, schema: JsonSchema, opts: GenerateJsonOptions<T> = {}): Promise<T> {
  let feedback = "";
  let lastProblem = "";

  for (let attempt = 0; attempt <= LIMITS.LLM_RETRIES; attempt++) {
    const text = await callModel(feedback ? `${prompt}\n\n${feedback}` : prompt, schema, opts);

    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      lastProblem = "Response was not valid JSON.";
      feedback = `Your previous reply was not valid JSON. Reply with JSON only, matching the schema.`;
      continue;
    }

    const problem = validateSchema(value, schema) ?? opts.validate?.(value as T) ?? null;
    if (!problem) return value as T;
    lastProblem = problem;
    feedback = `Your previous reply was rejected: ${problem}. Fix it and reply with JSON only, matching the schema.`;
  }

  throw new GeminiError("invalid_output", `Gemini returned invalid output: ${lastProblem}`);
}

/** Our replies are small JSON objects; this caps runaway output. */
const DEFAULT_MAX_OUTPUT_TOKENS = 1024;

const THINKING = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
} as const;

async function callModel<T>(prompt: string, schema: JsonSchema, opts: GenerateJsonOptions<T>): Promise<string> {
  const model = opts.model ?? config.model;
  const request = (m: string) => () =>
    getClient().models.generateContent({
      model: m,
      contents: prompt,
      config: {
        systemInstruction: opts.system,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        maxOutputTokens: opts.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
        thinkingConfig: { thinkingLevel: THINKING[opts.thinkingLevel ?? "low"] },
      },
    });

  let response;
  try {
    response = await guarded(request(model));
  } catch (err) {
    // Missing (404), out of quota (429) or overloaded (5xx; gemini-helium often returns 503 "high demand",
    // seen live 2026-12-19): one request to the free-tier fallback, no retries on the same model.
    const status = err instanceof GeminiError && err.details instanceof ApiError ? err.details.status : undefined;
    const tryFallback = status === 404 || status === 429 || (status !== undefined && status >= 500);
    if (!tryFallback || model === FALLBACK_MODEL) throw err;
    console.warn(`[splice/ai] ${model} failed (${status}), using ${FALLBACK_MODEL}`);
    if (status === 404 && model === config.model) config = { ...config, model: FALLBACK_MODEL };
    response = await guarded(request(FALLBACK_MODEL));
  }
  const text = response.text;
  if (!text) {
    const reason = response.promptFeedback?.blockReason ?? response.candidates?.[0]?.finishReason ?? "empty response";
    throw new GeminiError("blocked", `Gemini returned no text (${reason}).`, response.promptFeedback);
  }
  return text;
}

// ---------------------------------------------------------------------------
// Embeddings
// ---------------------------------------------------------------------------

export interface EmbedOptions {
  /** "RETRIEVAL_QUERY" for the snippet, "RETRIEVAL_DOCUMENT" for doc text, "SEMANTIC_SIMILARITY" for duplicates. */
  taskType?: "RETRIEVAL_QUERY" | "RETRIEVAL_DOCUMENT" | "SEMANTIC_SIMILARITY";
  /** Smaller vectors are faster to compare. 768 is plenty for ranking. */
  outputDimensionality?: number;
}

const EMBED_BATCH = 100;

/** Embed texts in batches. Returns one vector per input, in order. */
export async function embed(texts: string[], opts: EmbedOptions = {}): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH);
    const response = await guarded(() =>
      getClient().models.embedContent({
        model: config.embeddingModel,
        contents: batch,
        config: { taskType: opts.taskType, outputDimensionality: opts.outputDimensionality ?? 768 },
      }),
    );
    const vectors = response.embeddings?.map((e) => e.values ?? []) ?? [];
    if (vectors.length !== batch.length) {
      throw new GeminiError("invalid_output", `Expected ${batch.length} embeddings, got ${vectors.length}.`);
    }
    out.push(...vectors);
  }
  return out;
}

/** Cosine similarity of two vectors, 0 when either is empty. */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Request budget (Arini, 2026-12-19: keep requests and tokens low).
 * - At most MAX_REQUESTS_PER_MINUTE calls leave this client per minute; extra calls fail locally
 *   with a rate_limit error instead of hitting the API.
 * - No automatic retry on 429 / 5xx: on the free tier a 429 means quota, and retrying only burns more.
 */
export const MAX_REQUESTS_PER_MINUTE = 10; // across both models; gemini-helium itself allows 5/min on the free tier
const recentRequests: number[] = [];

function takeBudget(): void {
  const now = Date.now();
  while (recentRequests.length && now - recentRequests[0] > 60_000) recentRequests.shift();
  if (recentRequests.length >= MAX_REQUESTS_PER_MINUTE) {
    throw new GeminiError("rate_limit", `Local limit of ${MAX_REQUESTS_PER_MINUTE} Gemini requests per minute reached.`);
  }
  recentRequests.push(now);
}

/** Test hook: clear the request budget. */
export function resetRequestBudget(): void {
  recentRequests.length = 0;
}

/** One API call, counted against the budget; errors mapped to GeminiError. */
async function guarded<R>(fn: () => Promise<R>): Promise<R> {
  takeBudget();
  try {
    return await fn();
  } catch (err) {
    if (err instanceof GeminiError) throw err;
    const status = err instanceof ApiError ? err.status : undefined;
    const message = err instanceof Error ? err.message : String(err);
    throw new GeminiError(status === 429 ? "rate_limit" : "api", `Gemini API error${status ? ` ${status}` : ""}: ${message}`, err);
  }
}

/** Minimal JSON Schema check (type, required, properties, items, enum). Returns the first problem found, or null. */
export function validateSchema(value: unknown, schema: JsonSchema, path = "$"): string | null {
  if (schema.enum && !schema.enum.includes(value as never)) return `${path} must be one of ${schema.enum.join(", ")}`;

  switch (schema.type) {
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return `${path} must be an object`;
      const obj = value as Record<string, unknown>;
      for (const key of schema.required ?? []) if (!(key in obj)) return `${path}.${key} is required`;
      for (const [key, sub] of Object.entries(schema.properties ?? {})) {
        if (key in obj) {
          const p = validateSchema(obj[key], sub, `${path}.${key}`);
          if (p) return p;
        }
      }
      return null;
    }
    case "array": {
      if (!Array.isArray(value)) return `${path} must be an array`;
      if (schema.items) {
        for (let i = 0; i < value.length; i++) {
          const p = validateSchema(value[i], schema.items, `${path}[${i}]`);
          if (p) return p;
        }
      }
      return null;
    }
    case "string":
      return typeof value === "string" ? null : `${path} must be a string`;
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? null : `${path} must be a number`;
    case "integer":
      return Number.isInteger(value) ? null : `${path} must be an integer`;
    case "boolean":
      return typeof value === "boolean" ? null : `${path} must be a boolean`;
    case "null":
      return value === null ? null : `${path} must be null`;
    default:
      return null;
  }
}

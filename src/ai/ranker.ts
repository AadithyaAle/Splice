// P2: keyword scoring + Gemini embeddings → RankedDoc[]. Pinned docs always first.
//
// Score = 0.6 * embedding similarity + 0.3 * keyword overlap + 0.1 * recency.
// If embeddings fail, are slow, or there is no API key, it falls back to keywords + recency only,
// so ranking always returns something.
import type { CapturedSnippet, DocSummary, RankedDoc } from "@shared/types";
import { LIMITS } from "@shared/constants";
import { cosineSimilarity, embed } from "./geminiClient";

export interface RankOptions {
  /** Skip the embeddings call (e.g. offline, or to save quota). Default false. */
  keywordsOnly?: boolean;
  /** Give up on embeddings after this long and use keywords only. Default 4000 ms. */
  embeddingTimeoutMs?: number;
  /** "Now" for the recency score; injectable for tests. */
  now?: Date;
}

const WEIGHTS = { embedding: 0.6, keyword: 0.3, recency: 0.1 } as const;
const FALLBACK_WEIGHTS = { keyword: 0.85, recency: 0.15 } as const;
const RECENCY_WINDOW_DAYS = 30;

export async function rankDocs(snippet: CapturedSnippet, docs: DocSummary[], opts: RankOptions = {}): Promise<RankedDoc[]> {
  if (docs.length === 0) return [];
  const now = opts.now ?? new Date();
  const query = `${snippet.pageTitle}\n${snippet.text}`.slice(0, LIMITS.MAX_SNIPPET_CHARS);
  const queryTerms = terms(query);

  // Keyword pass over everything, then keep the best candidates for the (paid-for-in-quota) embedding pass.
  const scored = docs.map((doc) => ({ doc, kw: keywordScore(queryTerms, doc), recency: recencyScore(doc.lastModified, now) }));
  const candidates = [...scored]
    .sort((a, b) => Number(b.doc.pinned) - Number(a.doc.pinned) || b.kw.score + b.recency * 0.1 - (a.kw.score + a.recency * 0.1))
    .slice(0, LIMITS.MAX_DOCS_TO_RANK);

  const sims = opts.keywordsOnly ? null : await embeddingSimilarities(query, candidates.map((c) => c.doc), opts.embeddingTimeoutMs ?? 4000);

  const ranked: RankedDoc[] = candidates.map(({ doc, kw, recency }, i) => {
    const sim = sims?.[i];
    const score =
      sim === undefined
        ? FALLBACK_WEIGHTS.keyword * kw.score + FALLBACK_WEIGHTS.recency * recency
        : WEIGHTS.embedding * sim + WEIGHTS.keyword * kw.score + WEIGHTS.recency * recency;
    return { ...doc, score: round(clamp01(score)), reason: reasonFor(doc, kw.matched, sim, recency) };
  });

  return ranked.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.score - a.score);
}

// ---------------------------------------------------------------------------
// Keyword score
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(
  "the and for are but not you all any can had her was one our out has have this that with from they will would there their what about which when your into than then them these some its also been more most other such only over very just like how who why may use using used per via".split(
    " ",
  ),
);

/** Lowercased content words, 3+ chars, no stopwords, light plural stripping. */
export function terms(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (raw.length < 3 || STOPWORDS.has(raw) || /^\d+$/.test(raw)) continue;
    out.add(raw.length > 4 && raw.endsWith("s") && !raw.endsWith("ss") ? raw.slice(0, -1) : raw);
  }
  return out;
}

const TITLE_HIT = 1;
const SAMPLE_HIT = 0.6;
/** Enough matched terms to count as a full keyword match. */
const SATURATION = 6;

export function keywordScore(queryTerms: Set<string>, doc: DocSummary): { score: number; matched: string[] } {
  if (queryTerms.size === 0) return { score: 0, matched: [] };
  const title = terms(doc.title);
  const sample = terms(doc.textSample);
  let total = 0;
  const matched: { term: string; w: number }[] = [];
  for (const t of queryTerms) {
    const w = title.has(t) ? TITLE_HIT : sample.has(t) ? SAMPLE_HIT : 0;
    if (w) {
      total += w;
      matched.push({ term: t, w });
    }
  }
  const denom = Math.min(SATURATION, queryTerms.size);
  return {
    score: clamp01(total / denom),
    matched: matched.sort((a, b) => b.w - a.w).map((m) => m.term),
  };
}

function recencyScore(iso: string, now: Date): number {
  const ageDays = (now.getTime() - new Date(iso).getTime()) / 86_400_000;
  if (!Number.isFinite(ageDays)) return 0;
  return clamp01(1 - Math.max(0, ageDays) / RECENCY_WINDOW_DAYS);
}

// ---------------------------------------------------------------------------
// Embedding similarity (cached per doc version to save free-tier quota)
// ---------------------------------------------------------------------------

const docVectorCache = new Map<string, number[]>();
const cacheKey = (d: DocSummary) => `${d.docId}@${d.lastModified}`;

/** Cosine similarities rescaled to 0..1, or null if embeddings are unavailable. */
async function embeddingSimilarities(query: string, docs: DocSummary[], timeoutMs: number): Promise<number[] | null> {
  const work = async () => {
    const missing = docs.filter((d) => !docVectorCache.has(cacheKey(d)));
    const [queryVecs, docVecs] = await Promise.all([
      embed([query], { taskType: "RETRIEVAL_QUERY" }),
      missing.length ? embed(missing.map((d) => `${d.title}\n${d.textSample}`), { taskType: "RETRIEVAL_DOCUMENT" }) : Promise.resolve([]),
    ]);
    missing.forEach((d, i) => docVectorCache.set(cacheKey(d), docVecs[i]));
    return docs.map((d) => rescaleCosine(cosineSimilarity(queryVecs[0], docVectorCache.get(cacheKey(d)) ?? [])));
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work(), new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), timeoutMs)))]);
  } catch (err) {
    console.warn("[splice/ai] embeddings unavailable, ranking by keywords only:", err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Gemini embedding cosines for unrelated text sit around 0.3-0.5; spread the useful range over 0..1. */
function rescaleCosine(c: number): number {
  return clamp01((c - 0.35) / 0.5);
}

/** Test hook. */
export function clearRankerCache(): void {
  docVectorCache.clear();
}

// ---------------------------------------------------------------------------
// Reason string for the UI
// ---------------------------------------------------------------------------

function reasonFor(doc: DocSummary, matched: string[], sim: number | undefined, recency: number): string {
  const parts: string[] = [];
  if (doc.pinned) parts.push("Pinned");
  if (matched.length) parts.push(`mentions ${matched.slice(0, 3).map((t) => `"${t}"`).join(", ")}`);
  else if (sim !== undefined && sim >= 0.5) parts.push("similar topic");
  if (recency >= 0.9) parts.push("edited recently");
  if (parts.length === 0) parts.push(doc.kind === "sheet" ? "Recent sheet" : "Recent doc");
  const text = parts.join("; ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const round = (n: number) => Math.round(n * 100) / 100;

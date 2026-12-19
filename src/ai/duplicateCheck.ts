// P2: fast local similarity, then a Gemini judgment only for close matches → DuplicateResult.
//
// 1. Split the doc into candidate units (headings, lines, 2-3 line windows, whole sections; sheet rows and cells).
// 2. Score each unit locally: exact containment, 3-word shingle overlap, content-word overlap.
// 3. best >= LIMITS.DUPLICATE_THRESHOLD → duplicate, no API call.
//    best >= ASK_MODEL_FROM            → ask Gemini about the top few candidates.
//    otherwise                          → not a duplicate, no API call.
import type { CapturedSnippet, DuplicateResult, ParsedDoc } from "@shared/types";
import { LIMITS } from "@shared/constants";
import { generateJson } from "./geminiClient";
import { buildDuplicatePrompt, DUPLICATE_SCHEMA, DUPLICATE_SYSTEM, type DuplicateJudgment } from "./prompts/duplicate";
import { terms } from "./ranker";

/** Below this local score the snippet is clearly new; no model call. */
export const ASK_MODEL_FROM = 0.45;
const MAX_CANDIDATES_FOR_MODEL = 3;

interface Unit {
  text: string;
  where: string;
  location: NonNullable<DuplicateResult["matchLocation"]>;
}

export interface DuplicateOptions {
  /** Skip the Gemini judgment and use the local score only. Default false. */
  localOnly?: boolean;
}

export async function checkDuplicate(snippet: CapturedSnippet, doc: ParsedDoc, opts: DuplicateOptions = {}): Promise<DuplicateResult> {
  const units = unitsOf(doc);
  if (!snippet.text.trim() || units.length === 0) return { isDuplicate: false, similarity: 0 };

  const scored = units
    .map((u) => ({ u, score: similarity(snippet.text, u.text) }))
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  const result = (isDuplicate: boolean, sim: number, unit = best.u): DuplicateResult =>
    isDuplicate
      ? { isDuplicate, similarity: round(sim), matchText: unit.text, matchLocation: unit.location }
      : { isDuplicate, similarity: round(sim) };

  if (best.score >= LIMITS.DUPLICATE_THRESHOLD) return result(true, best.score);
  if (best.score < ASK_MODEL_FROM || opts.localOnly) return result(false, best.score);

  // Close call: let Gemini decide, showing it a few distinct candidates.
  const candidates: { u: Unit; score: number }[] = [];
  for (const c of scored) {
    if (candidates.length >= MAX_CANDIDATES_FOR_MODEL || c.score < ASK_MODEL_FROM) break;
    if (!candidates.some((k) => k.u.text.includes(c.u.text) || c.u.text.includes(k.u.text))) candidates.push(c);
  }
  try {
    const judgment = await generateJson<DuplicateJudgment>(
      buildDuplicatePrompt(
        snippet.text,
        candidates.map((c, index) => ({ index, where: c.u.where, text: c.u.text })),
      ),
      DUPLICATE_SCHEMA,
      {
        system: DUPLICATE_SYSTEM,
        thinkingLevel: "low",
        validate: (j) =>
          j.isDuplicate && (j.matchIndex < 0 || j.matchIndex >= candidates.length) ? `matchIndex must be 0..${candidates.length - 1}` : null,
      },
    );
    if (!judgment.isDuplicate) return result(false, best.score);
    const match = candidates[judgment.matchIndex];
    return result(true, Math.max(match.score, clamp01(judgment.confidence)), match.u);
  } catch (err) {
    console.warn("[splice/ai] duplicate judgment failed, using local score:", err instanceof Error ? err.message : err);
    return result(false, best.score);
  }
}

// ---------------------------------------------------------------------------
// Candidate units
// ---------------------------------------------------------------------------

function unitsOf(doc: ParsedDoc): Unit[] {
  const units: Unit[] = [];
  for (const s of doc.sections ?? []) {
    const where = s.heading ? `section "${s.heading}"` : "top of document";
    const location = { sectionId: s.sectionId, startIndex: s.startIndex };
    // The heading itself, so highlighting text that is already a heading is caught.
    if (s.heading) units.push({ text: s.heading, where, location });
    const lines = s.text.split("\n").map(stripListMarker).filter(Boolean);
    lines.forEach((_, i) => {
      for (const n of [1, 2, 3]) if (i + n <= lines.length) units.push({ text: lines.slice(i, i + n).join(" "), where, location });
    });
    if (lines.length > 3) units.push({ text: lines.join(" "), where, location });
  }

  const bySheet = new Map<string, NonNullable<ParsedDoc["columns"]>>();
  for (const c of doc.columns ?? []) bySheet.set(c.sheetName, [...(bySheet.get(c.sheetName) ?? []), c]);
  for (const [sheetName, cols] of bySheet) {
    const rows = Math.max(0, ...cols.map((c) => c.sampleValues.length));
    for (let r = 0; r < rows; r++) {
      const cells = cols.map((c) => c.sampleValues[r] ?? "").filter(Boolean);
      const where = `sheet "${sheetName}"`;
      if (cells.length) units.push({ text: cells.join(" | "), where, location: { sheetName } });
      for (const cell of cells) if (cell.split(/\s+/).length >= 4) units.push({ text: cell, where, location: { sheetName } });
    }
  }
  return units;
}

const stripListMarker = (line: string) => line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "");

// ---------------------------------------------------------------------------
// Local similarity
// ---------------------------------------------------------------------------

const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function shingles(ws: string[], n = 3): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + n <= ws.length; i++) out.add(ws.slice(i, i + n).join(" "));
  return out;
}

/** 0..1: how much of the snippet is already said by the unit. */
export function similarity(snippet: string, unit: string): number {
  const sw = words(snippet);
  const uw = words(unit);
  if (sw.length === 0 || uw.length === 0) return 0;

  const sNorm = sw.join(" ");
  const uNorm = uw.join(" ");
  if (uNorm.includes(sNorm) || (uw.length >= 4 && sNorm.includes(uNorm) && uw.length / sw.length >= 0.8)) return 1;

  // Share of the snippet's 3-word phrases that appear in the unit (word order matters).
  const ss = shingles(sw);
  const us = shingles(uw);
  let shared = 0;
  for (const s of ss) if (us.has(s)) shared++;
  const containment = ss.size ? shared / ss.size : 0;

  // Content-word overlap (Dice), for light rewording. Scaled down so it alone can't prove a duplicate.
  const st = terms(snippet);
  const ut = terms(unit);
  let common = 0;
  for (const t of st) if (ut.has(t)) common++;
  const dice = st.size + ut.size ? (2 * common) / (st.size + ut.size) : 0;

  return clamp01(Math.max(containment, 0.8 * dice));
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const round = (n: number) => Math.round(n * 100) / 100;

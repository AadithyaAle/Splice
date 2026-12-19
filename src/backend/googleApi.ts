// P3: Google API endpoints and small helpers shared by the backend readers and writers.
import { googleFetch } from "./auth";

export const DRIVE = "https://www.googleapis.com/drive/v3";
export const DOCS = "https://docs.googleapis.com/v1/documents";
export const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

export const MIME = {
  doc: "application/vnd.google-apps.document",
  sheet: "application/vnd.google-apps.spreadsheet",
} as const;

/** Builds a URL with query params, skipping undefined values. Repeated keys via arrays. */
export function url(base: string, params: Record<string, string | number | boolean | string[] | undefined> = {}): string {
  const u = new URL(base);
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) v.forEach((item) => u.searchParams.append(k, item));
    else u.searchParams.set(k, String(v));
  }
  return u.toString();
}

/** Drive "version" of a file: increases on every change. Used as the Sheets revision id. */
export async function driveVersion(fileId: string): Promise<string> {
  const f = await googleFetch<{ version?: string }>(url(`${DRIVE}/files/${fileId}`, { fields: "version" }));
  return f.version ?? "";
}

/** Runs fn over items with at most `limit` in flight. Keeps order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** A1-notation sheet name, quoted when needed ("My Sheet" → 'My Sheet'). */
export function quoteSheet(name: string): string {
  return /^[A-Za-z0-9_]+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
}

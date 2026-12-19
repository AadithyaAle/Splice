// P3: lists recent and pinned Docs/Sheets as DocSummary, pinned first.
import { LIMITS } from "@shared/constants";
import type { DocKind, DocSummary } from "@shared/types";
import { googleFetch } from "./auth";
import { DOCS, DRIVE, MIME, SHEETS, mapLimit, url } from "./googleApi";
import { getPins } from "./storage";

const SAMPLE_CHARS = 300;
const FILE_FIELDS = "id,name,mimeType,modifiedTime,webViewLink";

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  webViewLink: string;
}

export async function listDocs(): Promise<DocSummary[]> {
  const pins = await getPins();
  const recent = await listRecent(LIMITS.MAX_DOCS_TO_RANK);

  // Pinned files that are not in the recent list are fetched one by one; deleted or unshared ones are dropped.
  const recentIds = new Set(recent.map((f) => f.id));
  const missingPins = pins.filter((id) => !recentIds.has(id));
  const pinnedExtra = (await mapLimit(missingPins, 5, getFile)).filter((f): f is DriveFile => f !== null);

  const pinSet = new Set(pins);
  const files = [...pinnedExtra, ...recent]
    .sort((a, b) => Number(pinSet.has(b.id)) - Number(pinSet.has(a.id)))
    .slice(0, LIMITS.MAX_DOCS_TO_RANK + pinnedExtra.length);

  return mapLimit(files, 5, async (f) => {
    const kind: DocKind = f.mimeType === MIME.sheet ? "sheet" : "doc";
    return {
      docId: f.id,
      title: f.name,
      kind,
      textSample: await textSample(f.id, kind),
      lastModified: f.modifiedTime,
      pinned: pinSet.has(f.id),
      url: f.webViewLink,
    };
  });
}

async function listRecent(limit: number): Promise<DriveFile[]> {
  const res = await googleFetch<{ files?: DriveFile[] }>(
    url(`${DRIVE}/files`, {
      q: `(mimeType='${MIME.doc}' or mimeType='${MIME.sheet}') and trashed=false`,
      orderBy: "modifiedTime desc",
      pageSize: limit,
      fields: `files(${FILE_FIELDS})`,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    }),
  );
  return res.files ?? [];
}

async function getFile(id: string): Promise<DriveFile | null> {
  try {
    const f = await googleFetch<DriveFile & { trashed?: boolean }>(
      url(`${DRIVE}/files/${id}`, { fields: `${FILE_FIELDS},trashed`, supportsAllDrives: true }),
    );
    return f.trashed ? null : f;
  } catch {
    return null;
  }
}

/** First ~300 chars of a Doc, or the top rows of a Sheet's first tab. Empty string if unreadable. */
async function textSample(id: string, kind: DocKind): Promise<string> {
  try {
    if (kind === "sheet") {
      const res = await googleFetch<{ values?: unknown[][] }>(url(`${SHEETS}/${id}/values/A1:J4`));
      return (res.values ?? []).map((r) => r.join(" | ")).join("\n").slice(0, SAMPLE_CHARS);
    }
    const doc = await googleFetch<{
      body?: { content?: { paragraph?: { elements?: { textRun?: { content?: string } }[] } }[] };
    }>(url(`${DOCS}/${id}`, { fields: "body.content(paragraph(elements(textRun(content))))" }));
    let text = "";
    for (const el of doc.body?.content ?? []) {
      for (const e of el.paragraph?.elements ?? []) text += e.textRun?.content ?? "";
      if (text.length >= SAMPLE_CHARS) break;
    }
    return text.replace(/\s+/g, " ").trim().slice(0, SAMPLE_CHARS);
  } catch {
    return "";
  }
}

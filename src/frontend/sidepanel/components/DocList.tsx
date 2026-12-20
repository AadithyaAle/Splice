// P1: ranked Docs/Sheets with icon, score hint and pin button. Pinned docs stay on top.
// Ends with "Create a new doc" for when nothing fits.
import { useState } from "react";
import type { RankedDoc } from "@shared/types";

function scoreHint(score: number) {
  if (score >= 0.75) return { label: "Best match", cls: "bg-green-100 text-green-800" };
  if (score >= 0.45) return { label: "Good match", cls: "bg-blue-100 text-blue-800" };
  return { label: "Weak match", cls: "bg-gray-100 text-gray-600" };
}

export function sortDocs(docs: RankedDoc[]): RankedDoc[] {
  return [...docs].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.score - a.score);
}

type Props = {
  docs: RankedDoc[];
  onPick: (d: RankedDoc) => void;
  onTogglePin: (d: RankedDoc) => void;
  onCreate: (title: string) => void;
  suggestedTitle: string;
};

export default function DocList({ docs, onPick, onTogglePin, onCreate, suggestedTitle }: Props) {
  return (
    <div className="space-y-2">
      {docs.length ? <Docs docs={docs} onPick={onPick} onTogglePin={onTogglePin} /> : <p className="text-sm text-gray-500" data-testid="no-docs">No Docs or Sheets in your Drive yet. Start one below.</p>}
      <CreateDoc onCreate={onCreate} suggestedTitle={suggestedTitle} startOpen={!docs.length} />
    </div>
  );
}

function CreateDoc({ onCreate, suggestedTitle, startOpen }: { onCreate: (title: string) => void; suggestedTitle: string; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [title, setTitle] = useState(suggestedTitle);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2 rounded-lg border border-dashed border-gray-300 p-2 text-left text-blue-700 hover:border-blue-400 hover:bg-blue-50" data-testid="create-doc">
        <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded bg-blue-50 text-lg font-semibold">+</span>
        Create a new doc
      </button>
    );
  }
  const clean = title.trim();
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (clean) onCreate(clean); }}
      className="space-y-2 rounded-lg border border-blue-300 bg-white p-3"
      data-testid="create-doc-form"
    >
      <label className="block text-xs font-medium text-gray-600" htmlFor="new-doc-title">New Google Doc title</label>
      <input id="new-doc-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="w-full rounded border border-gray-300 px-2 py-1 focus:border-blue-500 focus:outline-none" data-testid="create-doc-title" />
      <div className="flex gap-2">
        <button type="submit" disabled={!clean} className="rounded bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-700 disabled:opacity-50" data-testid="create-doc-submit">Create and add</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded border border-gray-300 bg-white px-3 py-1 hover:bg-gray-50">Cancel</button>
      </div>
    </form>
  );
}

function Docs({ docs, onPick, onTogglePin }: { docs: RankedDoc[]; onPick: (d: RankedDoc) => void; onTogglePin: (d: RankedDoc) => void }) {
  return (
    <ul className="space-y-2" data-testid="doc-list">
      {sortDocs(docs).map((d) => {
        const hint = scoreHint(d.score);
        return (
          <li key={d.docId} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white p-2 hover:border-blue-400">
            <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded text-xs font-bold text-white ${d.kind === "sheet" ? "bg-green-600" : "bg-blue-600"}`}>
              {d.kind === "sheet" ? "S" : "D"}
            </span>
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onPick(d)} data-testid={`pick-${d.docId}`}>
              <span className="block truncate font-medium text-gray-900">{d.title}</span>
              <span className="flex items-center gap-1 text-xs text-gray-500">
                <span className={`rounded px-1 ${hint.cls}`}>{hint.label}</span>
                <span className="truncate">{d.reason}</span>
              </span>
            </button>
            <a href={d.url} target="_blank" rel="noreferrer" title={`Open ${d.title} in a new tab`} aria-label={`Open ${d.title} in a new tab`} className="shrink-0 rounded p-1 text-gray-400 hover:text-blue-700" data-testid={`open-${d.docId}`}>↗</a>
            <button
              type="button"
              onClick={() => onTogglePin(d)}
              aria-pressed={d.pinned}
              title={d.pinned ? "Unpin" : "Pin to top"}
              data-testid={`pin-${d.docId}`}
              className={`shrink-0 rounded p-1 text-lg leading-none ${d.pinned ? "text-amber-500" : "text-gray-300 hover:text-gray-500"}`}
            >
              {d.pinned ? "★" : "☆"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

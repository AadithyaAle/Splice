// P1: ranked Docs/Sheets with icon, score hint and pin button. Pinned docs stay on top.
import type { RankedDoc } from "@shared/types";

function scoreHint(score: number) {
  if (score >= 0.75) return { label: "Best match", cls: "bg-green-100 text-green-800" };
  if (score >= 0.45) return { label: "Good match", cls: "bg-blue-100 text-blue-800" };
  return { label: "Weak match", cls: "bg-gray-100 text-gray-600" };
}

export function sortDocs(docs: RankedDoc[]): RankedDoc[] {
  return [...docs].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.score - a.score);
}

export default function DocList({ docs, onPick, onTogglePin }: { docs: RankedDoc[]; onPick: (d: RankedDoc) => void; onTogglePin: (d: RankedDoc) => void }) {
  if (!docs.length) return <p className="text-sm text-gray-500">No Docs or Sheets found in your Drive.</p>;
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

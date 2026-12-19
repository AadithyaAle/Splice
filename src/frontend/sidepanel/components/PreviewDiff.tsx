// P1: before/after view of the insertion with Approve, Edit (inline) and Undo.
// formattedText is shown verbatim: the AI already appended any citation, without list markers.
import { useEffect, useState } from "react";
import type { ParsedDoc, PlacementPlan, TextStyle } from "@shared/types";

function prefix(style: TextStyle) {
  if (style === "bullet") return "- ";
  if (style === "numbered") return "1. ";
  if (style.startsWith("heading")) return "#".repeat(Number(style.slice(7))) + " ";
  return "";
}

type Props = {
  plan: PlacementPlan;
  doc: ParsedDoc;
  mode: "preview" | "inserted";
  busy?: boolean;
  onApprove: (plan: PlacementPlan) => void;
  onUndo: () => void;
  onBack: () => void;
  docUrl?: string;
};

export default function PreviewDiff({ plan, doc, mode, busy, onApprove, onUndo, onBack, docUrl }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(plan);
  useEffect(() => setDraft(plan), [plan]);
  const locked = mode === "inserted" || busy;

  return (
    <section className="space-y-3" data-testid="preview-diff">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="truncate font-medium text-gray-900">{doc.title}</h2>
        <span className="flex shrink-0 gap-3 text-xs">
          {docUrl && <a href={docUrl} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline" data-testid="open-doc">Open {doc.kind === "sheet" ? "sheet" : "doc"} ↗</a>}
          {mode === "preview" && <button type="button" onClick={onBack} className="text-blue-700 hover:underline" data-testid="back">Change doc</button>}
        </span>
      </div>
      <p className="text-xs text-gray-500">{plan.reason}</p>

      {draft.kind === "doc" && draft.doc ? <DocDiff doc={doc} plan={draft} editing={editing} onEdit={(t) => setDraft({ ...draft, doc: { ...draft.doc!, formattedText: t } })} /> : null}
      {draft.kind === "sheet" && draft.sheet ? <SheetDiff doc={doc} plan={draft} editing={editing} onEdit={(row) => setDraft({ ...draft, sheet: { ...draft.sheet!, row } })} /> : null}

      <div className="flex gap-2">
        {mode === "preview" ? (
          <>
            <button type="button" disabled={locked} onClick={() => { setEditing(false); onApprove(draft); }} className="flex-1 rounded bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50" data-testid="approve">
              {busy ? "Inserting…" : "Approve"}
            </button>
            <button type="button" disabled={locked} onClick={() => setEditing((e) => !e)} className="rounded border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50 disabled:opacity-50" data-testid="edit">
              {editing ? "Done" : "Edit"}
            </button>
          </>
        ) : (
          <span className="flex-1 self-center text-sm font-medium text-green-700">Inserted</span>
        )}
        <button type="button" disabled={mode !== "inserted" || busy} onClick={onUndo} className="rounded border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50 disabled:opacity-50" data-testid="undo">
          Undo
        </button>
      </div>
    </section>
  );
}

function DocDiff({ doc, plan, editing, onEdit }: { doc: ParsedDoc; plan: PlacementPlan; editing: boolean; onEdit: (t: string) => void }) {
  const d = plan.doc!;
  const section = doc.sections?.find((s) => s.sectionId === d.sectionId);
  const heading = section?.heading ? `${"#".repeat(section.headingLevel ?? 2)} ${section.heading}` : null;
  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 bg-white font-mono text-xs">
      {heading && <div className="bg-gray-50 px-2 py-1 font-semibold text-gray-700">{heading}</div>}
      {section?.text.split("\n").map((line, i) => <div key={i} className="px-2 py-0.5 whitespace-pre-wrap text-gray-600">{line}</div>)}
      <div className="border-l-4 border-green-500 bg-green-50 px-2 py-1 whitespace-pre-wrap text-green-900" data-testid="diff-added">
        {editing ? (
          <textarea value={d.formattedText} onChange={(e) => onEdit(e.target.value)} rows={3} className="w-full rounded border border-green-300 bg-white p-1 font-mono" data-testid="edit-text" />
        ) : (
          <>{prefix(d.style)}{d.formattedText}</>
        )}
      </div>
    </div>
  );
}

function SheetDiff({ doc, plan, editing, onEdit }: { doc: ParsedDoc; plan: PlacementPlan; editing: boolean; onEdit: (row: Record<string, string>) => void }) {
  const s = plan.sheet!;
  const cols = (doc.columns ?? []).filter((c) => c.sheetName === s.sheetName);
  const headers = cols.length ? cols.map((c) => c.header) : Object.keys(s.row);
  const sampleRows = Math.max(0, ...cols.map((c) => c.sampleValues.length));
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
      <table className="w-full text-xs">
        <thead className="bg-gray-50 text-left text-gray-700"><tr>{headers.map((h) => <th key={h} className="px-2 py-1">{h}</th>)}</tr></thead>
        <tbody>
          {Array.from({ length: sampleRows }, (_, r) => (
            <tr key={r} className="text-gray-600">{cols.map((c) => <td key={c.header} className="max-w-40 truncate px-2 py-1">{c.sampleValues[r] ?? ""}</td>)}</tr>
          ))}
          <tr className="bg-green-50 text-green-900" data-testid="diff-added">
            {headers.map((h) => (
              <td key={h} className="px-2 py-1">
                {editing
                  ? <input value={s.row[h] ?? ""} onChange={(e) => onEdit({ ...s.row, [h]: e.target.value })} className="w-full rounded border border-green-300 bg-white px-1" data-testid={`edit-cell-${h}`} />
                  : <span className="block max-w-40 truncate">{s.row[h] ?? ""}</span>}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="px-2 py-1 text-xs text-gray-500">New row in “{s.sheetName}”{plan.citation ? ` · source: ${plan.citation.title}` : ""}</p>
    </div>
  );
}

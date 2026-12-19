// P1: similar-text warning with a preview of the existing match.
import type { DuplicateResult } from "@shared/types";

export default function DuplicateAlert({ result, onInsertAnyway, onCancel }: { result: DuplicateResult; onInsertAnyway: () => void; onCancel: () => void }) {
  return (
    <section role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm" data-testid="duplicate-alert">
      <p className="font-medium text-amber-900">This looks like it's already in the doc ({Math.round(result.similarity * 100)}% similar).</p>
      {result.matchText && <blockquote className="mt-2 border-l-2 border-amber-400 pl-2 whitespace-pre-wrap text-gray-700">{result.matchText}</blockquote>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onInsertAnyway} className="rounded bg-amber-600 px-3 py-1 font-medium text-white hover:bg-amber-700" data-testid="insert-anyway">Insert anyway</button>
        <button type="button" onClick={onCancel} className="rounded border border-gray-300 bg-white px-3 py-1 hover:bg-gray-50" data-testid="dup-cancel">Cancel</button>
      </div>
    </section>
  );
}

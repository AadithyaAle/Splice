// P1: shows the captured text and its source.
import type { CapturedSnippet } from "@shared/types";

export default function SnippetCard({ snippet, truncated }: { snippet: CapturedSnippet; truncated?: boolean }) {
  let host = snippet.pageUrl;
  try { host = new URL(snippet.pageUrl).hostname; } catch {}
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm" data-testid="snippet-card">
      <p className="line-clamp-6 whitespace-pre-wrap text-gray-900">{snippet.text}</p>
      <a href={snippet.pageUrl} target="_blank" rel="noreferrer" className="mt-2 block truncate text-xs text-blue-700 hover:underline" title={snippet.pageUrl}>
        {snippet.pageTitle || host} · {host}
      </a>
      {truncated && <p className="mt-1 text-xs text-amber-700">Long selection, trimmed to the first part.</p>}
    </section>
  );
}

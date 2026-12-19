// P1: flow state. idle → captured → choosing doc → preview → inserted → undone (+ loading, error).
import { useEffect, useState } from "react";
import { onCaptureChange, readLastCapture, type CaptureState } from "../capture/captureState";

export type FlowState = "idle" | "captured" | "choosing" | "preview" | "inserted" | "undone" | "loading" | "error";

export default function App() {
  // TODO(P1, phase 3): replace with SnippetCard, DocList, PreviewDiff, CitationToggle, DuplicateAlert, StatusToast.
  const [capture, setCapture] = useState<CaptureState | null>(null);

  useEffect(() => {
    readLastCapture().then(setCapture).catch(console.error);
    return onCaptureChange(setCapture);
  }, []);

  if (!capture) return <main className="p-4 text-sm">Splice: highlight text and press the hotkey.</main>;
  if (!capture.ok)
    return <main className="p-4 text-sm text-red-700" data-testid="capture-error">{capture.message}</main>;
  return (
    <main className="p-4 text-sm space-y-2" data-testid="capture-ok">
      <p className="whitespace-pre-wrap">{capture.snippet.text}</p>
      <p className="text-gray-500 truncate">{capture.snippet.pageTitle} · {capture.snippet.pageUrl}</p>
      {capture.truncated && <p className="text-amber-700">Long selection, trimmed to the first part.</p>}
    </main>
  );
}

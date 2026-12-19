// P1: flow state. idle → captured → choosing doc → preview → inserted → undone (+ loading, error).
export type FlowState = "idle" | "captured" | "choosing" | "preview" | "inserted" | "undone" | "loading" | "error";

export default function App() {
  // TODO(P1): wire SnippetCard, DocList, PreviewDiff, CitationToggle, DuplicateAlert, StatusToast.
  return <main className="p-4 text-sm">Splice: highlight text and press the hotkey.</main>;
}

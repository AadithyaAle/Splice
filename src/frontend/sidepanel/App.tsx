// P1: flow state. idle → captured → choosing doc → preview → inserted → undone (+ loading, error).
import { useCallback, useEffect, useRef, useState } from "react";
import { MOCK_MODE } from "@shared/constants";
import type { CapturedSnippet, DuplicateResult, ParsedDoc, PlacementPlan, RankedDoc } from "@shared/types";
import { onCaptureChange, readLastCapture, writeLastCapture, type CaptureState } from "../capture/captureState";
import { onUndoNotice } from "../capture/undoState";
import { useMessageBus } from "./hooks/useMessageBus";
import SnippetCard from "./components/SnippetCard";
import CitationToggle from "./components/CitationToggle";
import DocList from "./components/DocList";
import DuplicateAlert from "./components/DuplicateAlert";
import PreviewDiff from "./components/PreviewDiff";
import StatusToast, { type Toast } from "./components/StatusToast";

const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
const DEFAULT_KEYS = { capture: isMac ? "⌘+Shift+S" : "Ctrl+Shift+S", undo: isMac ? "⌘+Shift+U" : "Alt+Shift+U" };

function Keys({ combo }: { combo: string }) {
  // Chrome reports e.g. "Ctrl+Shift+S" or "⇧⌘S"; split on + when present.
  const keys = combo.includes("+") ? combo.split("+") : [combo];
  return <span className="whitespace-nowrap">{keys.map((k, i) => <span key={i}>{i > 0 && "+"}<kbd className="rounded border border-gray-300 bg-white px-1 font-sans text-xs shadow-sm">{k}</kbd></span>)}</span>;
}

/** The shortcuts Chrome actually assigned. Empty string = not assigned (a conflict). */
function useShortcuts() {
  const [keys, setKeys] = useState<{ capture: string | null; undo: string | null }>({ capture: null, undo: null });
  useEffect(() => {
    if (MOCK_MODE && !chrome.commands) { setKeys(DEFAULT_KEYS); return; }
    chrome.commands.getAll().then((cmds) => {
      const get = (n: string) => cmds.find((c) => c.name === n)?.shortcut ?? "";
      setKeys({ capture: get("capture-selection"), undo: get("undo-last-insert") });
    }).catch(() => setKeys(DEFAULT_KEYS));
  }, []);
  return keys;
}

/** Opens a Doc or Sheet in a new tab. Returns false if Chrome refused. */
async function openDoc(url: string): Promise<boolean> {
  try { await chrome.tabs.create({ url, active: true }); return true; }
  catch { return false; }
}

function Welcome() {
  const keys = useShortcuts();
  const missing = keys.capture === "";
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm" data-testid="idle">
      <h2 className="text-lg font-semibold text-gray-900">Your research, filed where it belongs.</h2>
      <p className="mt-1 text-gray-600">
        Splice moves the good bits of the web into your Google Docs and Sheets, in the right section and in the right format. No tab juggling, no hunting for the right heading.
      </p>
      {missing && (
        <div role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900" data-testid="shortcut-missing">
          <p className="font-medium">The capture shortcut isn't set.</p>
          <p className="mt-1 text-sm">Chrome didn't assign it, usually because another extension already uses that key. Pick a shortcut for "Send highlighted text to Splice", or right-click selected text and choose <strong>Send to Splice</strong>.</p>
          <button type="button" onClick={() => chrome.tabs.create({ url: "chrome://extensions/shortcuts" })} className="mt-2 rounded bg-amber-600 px-3 py-1 text-sm font-medium text-white hover:bg-amber-700" data-testid="open-shortcuts">Set shortcut</button>
        </div>
      )}
      <ol className="mt-4 space-y-3">
        <li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">1</span><span><strong>Highlight</strong> anything worth keeping on a web page.</span></li>
        <li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">2</span><span><strong>Press</strong> {keys.capture ? <Keys combo={keys.capture} /> : "your shortcut"}, or right-click and choose <strong>Send to Splice</strong>. Splice suggests the Doc or Sheet it fits best.</span></li>
        <li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">3</span><span><strong>Preview, approve</strong>, and see it in your doc.{keys.undo ? <> Second thoughts? <Keys combo={keys.undo} /> takes it back.</> : null}</span></li>
      </ol>
      <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-500">Copy and paste can finally take the day off.</p>
    </section>
  );
}

export type FlowState = "idle" | "captured" | "choosing" | "preview" | "inserted" | "undone" | "loading" | "error";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function App() {
  const { send, createDoc } = useMessageBus();
  const [state, setState] = useState<FlowState>("idle");
  const [loadingText, setLoadingText] = useState("");
  const [error, setError] = useState<{ text: string; retry?: () => void } | null>(null);
  const [capture, setCapture] = useState<CaptureState | null>(null);
  const [docs, setDocs] = useState<RankedDoc[]>([]);
  const [listed, setListed] = useState(false); // the doc list has loaded for this capture
  const [parsed, setParsed] = useState<ParsedDoc | null>(null);
  const [duplicate, setDuplicate] = useState<DuplicateResult | null>(null);
  const [plan, setPlan] = useState<PlacementPlan | null>(null);
  const [picked, setPicked] = useState<RankedDoc | null>(null);
  const [citationOn, setCitationOn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const run = useRef(0); // ignores results from a flow the user has since replaced

  const snippet: CapturedSnippet | null = capture?.ok ? capture.snippet : null;
  const showToast = useCallback((kind: Toast["kind"], text: string) => setToast({ kind, text, id: Date.now() }), []);
  const dismissToast = useCallback(() => setToast(null), []);

  const fail = (text: string, retry?: () => void) => { setError({ text, retry }); setState("error"); };
  const loading = (text: string) => { setLoadingText(text); setState("loading"); };

  // Capture arrives from the service worker through chrome.storage.session.
  useEffect(() => {
    readLastCapture().then(setCapture).catch(console.error);
    send("GET_CITATION_TOGGLE", {}).then(setCitationOn).catch(() => {});
    return onCaptureChange(setCapture);
  }, [send]);

  const loadDocs = useCallback(async (s: CapturedSnippet) => {
    const my = ++run.current;
    setState("captured");
    setLoadingText("Finding the best Docs and Sheets…");
    try {
      const list = await send("LIST_DOCS", {});
      const ranked = await send("RANK_DOCS", { snippet: s, docs: list });
      if (my !== run.current) return;
      setDocs(ranked);
      setListed(true);
      setState("choosing");
    } catch (e) {
      if (my === run.current) fail(`Couldn't load your Docs and Sheets. ${errMsg(e)}`, () => loadDocs(s));
    }
  }, [send]);

  // New capture → reset the flow and start ranking.
  useEffect(() => {
    setPlan(null); setParsed(null); setDuplicate(null); setError(null); setListed(false);
    if (!capture) { setState("idle"); return; }
    if (!capture.ok) { run.current++; setState("idle"); return; }
    void loadDocs(capture.snippet);
  }, [capture, loadDocs]);

  const pickDoc = async (d: RankedDoc) => {
    if (!snippet) return;
    const my = ++run.current;
    try {
      loading(`Reading “${d.title}”…`);
      const doc = await send("PARSE_DOC", { docId: d.docId });
      if (my !== run.current) return;
      setParsed(doc);
      setPicked(d);
      loading("Checking for duplicates and finding the right spot…");
      const [dup, p] = await Promise.all([
        send("CHECK_DUPLICATE", { snippet, doc }),
        send("PLAN_PLACEMENT", { snippet, doc, includeCitation: citationOn }),
      ]);
      if (my !== run.current) return;
      setDuplicate(dup.isDuplicate ? dup : null);
      setPlan(p);
      setState("preview");
    } catch (e) {
      if (my === run.current) fail(`Couldn't prepare the preview. ${errMsg(e)}`, () => pickDoc(d));
    }
  };

  const createAndPick = async (title: string) => {
    const my = ++run.current;
    loading(`Creating “${title}”…`);
    try {
      const doc = await createDoc({ title, kind: "doc" });
      if (my !== run.current) return;
      const ranked: RankedDoc = { ...doc, score: 1, reason: "New doc" };
      setDocs((all) => [ranked, ...all.filter((d) => d.docId !== doc.docId)]);
      await pickDoc(ranked);
    } catch (e) {
      if (my === run.current) fail(`Couldn't create the doc. ${errMsg(e)}`, () => createAndPick(title));
    }
  };

  const togglePin = async (d: RankedDoc) => {
    const next = !d.pinned;
    setDocs((all) => all.map((x) => (x.docId === d.docId ? { ...x, pinned: next } : x)));
    try {
      const pins = await send("SET_PIN", { docId: d.docId, pinned: next });
      setDocs((all) => all.map((x) => ({ ...x, pinned: pins.includes(x.docId) })));
    } catch (e) {
      setDocs((all) => all.map((x) => (x.docId === d.docId ? { ...x, pinned: d.pinned } : x)));
      showToast("error", `Couldn't update the pin. ${errMsg(e)}`);
    }
  };

  const changeCitation = async (enabled: boolean) => {
    setCitationOn(enabled);
    send("SET_CITATION_TOGGLE", { enabled })
      .catch((e) => showToast("error", `Couldn't save the citation setting. ${errMsg(e)}`));
    // The citation is baked into the plan's text by the AI, so ask for a fresh plan.
    if (plan && snippet && parsed && state === "preview") {
      const my = ++run.current;
      setBusy(true);
      try {
        const p = await send("PLAN_PLACEMENT", { snippet, doc: parsed, includeCitation: enabled });
        if (my === run.current) setPlan(p);
      } catch (e) {
        if (my === run.current) { setCitationOn(!enabled); showToast("error", `Couldn't update the preview. ${errMsg(e)}`); }
      } finally { if (my === run.current) setBusy(false); }
    }
  };

  const approve = async (p: PlacementPlan) => {
    setBusy(true);
    try {
      const r = await send("INSERT", { plan: p });
      if (r.status === "inserted") {
        setPlan(p); setState("inserted");
        const opened = picked ? await openDoc(picked.url) : false;
        showToast("success", opened ? "Inserted. Opened the doc in a new tab so you can see it." : "Inserted. Press Undo to take it back.");
      }
      else showToast(r.status === "conflict" ? "warning" : "error", r.message ?? `Insert ${r.status}.`);
    } catch (e) {
      showToast("error", `Insert failed. ${errMsg(e)}`);
    } finally { setBusy(false); }
  };

  const undo = async () => {
    setBusy(true);
    try {
      const r = await send("UNDO_LAST", {});
      if (r.status === "reverted") { setState("undone"); showToast("undo", "Insert undone."); }
      else showToast(r.status === "conflict" ? "warning" : "error", r.message ?? `Undo ${r.status}.`);
    } catch (e) {
      showToast("error", `Undo failed. ${errMsg(e)}`);
    } finally { setBusy(false); }
  };

  // Undo run from the hotkey (Alt+Shift+U) while the panel is open.
  useEffect(() => onUndoNotice(({ result: r }) => {
    if (r.status === "reverted") { setState((st) => (st === "inserted" ? "undone" : st)); showToast("undo", "Insert undone."); }
    else showToast(r.status === "conflict" ? "warning" : "error", r.message ?? `Undo ${r.status}.`);
  }), [showToast]);

  const backToDocs = () => { run.current++; setBusy(false); setPlan(null); setParsed(null); setPicked(null); setDuplicate(null); setError(null); setState("choosing"); };
  const canGoBack = listed && (state === "preview" || state === "inserted" || state === "undone" || state === "error" || (state === "loading" && !!snippet));
  const useSample = async () => setCapture(await (async () => {
    const s = await send("CAPTURE_SNIPPET", {});
    const st: CaptureState = { ok: true, snippet: s, truncated: false, at: new Date().toISOString() };
    await writeLastCapture(st).catch(() => {});
    return st;
  })());

  return (
    <div className="min-h-screen bg-gray-50 p-3 pb-20 text-sm text-gray-800" data-state={state}>
      <header className="mb-3 flex items-center justify-between">
        <h1 className="text-base font-semibold text-gray-900">Splice</h1>
        {MOCK_MODE && <span className="rounded bg-purple-100 px-1.5 text-xs text-purple-800">mock mode</span>}
      </header>

      <div className="space-y-3">
        {state === "idle" && (
          <>
            {capture && !capture.ok && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800" data-testid="capture-error">{capture.message}</p>
            )}
            <Welcome />
            {MOCK_MODE && <button type="button" onClick={useSample} className="text-blue-700 hover:underline" data-testid="use-sample">Use sample snippet</button>}
          </>
        )}

        {snippet && state !== "idle" && <SnippetCard snippet={snippet} truncated={capture?.ok && capture.truncated} />}
        {snippet && state !== "idle" && <CitationToggle enabled={citationOn} onChange={changeCitation} disabled={state === "inserted" || busy} />}

        {canGoBack && (
          <button type="button" onClick={backToDocs} disabled={busy} className="flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline disabled:opacity-50" data-testid="back-to-docs">
            <span aria-hidden>←</span> Choose another doc
          </button>
        )}

        {(state === "loading" || state === "captured") && (
          <p className="flex items-center gap-2 text-gray-600" data-testid="loading">
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            {loadingText}
          </p>
        )}

        {state === "choosing" && (
          <>
            <h2 className="font-medium text-gray-900">Where should it go?</h2>
            <DocList docs={docs} onPick={pickDoc} onTogglePin={togglePin} onCreate={createAndPick} suggestedTitle={snippet?.pageTitle ? `Notes: ${snippet.pageTitle}`.slice(0, 120) : "Splice notes"} />
          </>
        )}

        {state === "preview" && duplicate && parsed && plan && (
          <DuplicateAlert result={duplicate} onInsertAnyway={() => setDuplicate(null)} onCancel={backToDocs} />
        )}

        {(state === "preview" || state === "inserted") && !duplicate && parsed && plan && (
          <PreviewDiff plan={plan} doc={parsed} mode={state} busy={busy} onApprove={approve} onUndo={undo} docUrl={picked?.url} />
        )}

        {state === "undone" && (
          <section className="rounded-lg border border-gray-200 bg-white p-3" data-testid="undone">
            <p>The insert was undone and the doc is back to how it was.</p>
          </section>
        )}

        {state === "error" && error && (
          <section role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800" data-testid="error">
            <p>{error.text}</p>
            {error.retry && <button type="button" onClick={error.retry} className="mt-2 font-medium hover:underline" data-testid="retry">Try again</button>}
          </section>
        )}
      </div>

      <StatusToast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

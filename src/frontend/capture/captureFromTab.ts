// P1: service-worker side of capture. Injects captureSelection into a tab and
// turns every outcome into a CaptureState with a user-facing message.
import { LIMITS } from "@shared/constants";
import { captureSelection } from "../content/captureSelection";
import type { CaptureState } from "./captureState";

const RESTRICTED_PREFIXES = [
  "chrome://",
  "chrome-extension://",
  "edge://",
  "about:",
  "devtools://",
  "view-source:",
  "chrome-search://",
  "https://chromewebstore.google.com",
  "https://chrome.google.com/webstore",
];

export function isRestrictedUrl(url: string | undefined): boolean {
  if (!url) return false; // unknown URL: let executeScript decide
  return RESTRICTED_PREFIXES.some((p) => url.startsWith(p));
}

const now = () => new Date().toISOString();

/**
 * fallbackText: the selection Chrome already gave us (context menu). Used when the page
 * can't be scripted, so right-click capture still works there.
 */
export async function captureFromTab(tab: chrome.tabs.Tab | undefined, fallbackText?: string): Promise<CaptureState> {
  const fromFallback = (): CaptureState | null => {
    const text = fallbackText?.trim();
    if (!text) return null;
    return {
      ok: true,
      snippet: { id: crypto.randomUUID(), text: text.slice(0, LIMITS.MAX_SNIPPET_CHARS), pageUrl: tab?.url ?? "", pageTitle: tab?.title ?? "", capturedAt: now() },
      truncated: text.length > LIMITS.MAX_SNIPPET_CHARS,
      at: now(),
    };
  };

  if (!tab?.id) return { ok: false, code: "no-tab", message: "No active tab to capture from.", at: now() };

  if (isRestrictedUrl(tab.url)) {
    const fb = fromFallback();
    if (fb) return fb;
    return {
      ok: false,
      code: "restricted-page",
      message: "Chrome doesn't let extensions read this page. Try a regular web page.",
      at: now(),
    };
  }

  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: captureSelection });
    const snippet = res?.result ?? null;
    if (!snippet) {
      const fb = fromFallback();
      if (fb) return fb;
      return { ok: false, code: "empty-selection", message: "Highlight some text first, then press the hotkey.", at: now() };
    }
    const truncated = snippet.text.length > LIMITS.MAX_SNIPPET_CHARS;
    if (truncated) snippet.text = snippet.text.slice(0, LIMITS.MAX_SNIPPET_CHARS);
    return { ok: true, snippet, truncated, at: now() };
  } catch (err) {
    const fb = fromFallback();
    if (fb) return fb;
    const msg = String((err as Error)?.message ?? err);
    // Pages Chrome blocks (PDF viewer, other extensions, file:// without access) land here.
    if (/cannot access|cannot be scripted|extensions gallery|permission/i.test(msg)) {
      return {
        ok: false,
        code: "restricted-page",
        message: "Chrome doesn't let extensions read this page. Try a regular web page.",
        at: now(),
      };
    }
    return { ok: false, code: "failed", message: `Couldn't read the selection: ${msg}`, at: now() };
  }
}

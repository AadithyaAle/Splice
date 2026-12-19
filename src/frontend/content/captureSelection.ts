// P1: runs inside the page via chrome.scripting.executeScript({ func }).
// Must stay self-contained: no imports at runtime, no outer variables.
import type { CapturedSnippet } from "@shared/types";

export function captureSelection(): CapturedSnippet | null {
  const text = window.getSelection()?.toString().trim() ?? "";
  if (!text) return null;
  return {
    id: crypto.randomUUID(),
    text,
    pageUrl: location.href,
    pageTitle: document.title,
    capturedAt: new Date().toISOString(),
  };
}

// P1: reads the selection, page URL and title and returns a CapturedSnippet.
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

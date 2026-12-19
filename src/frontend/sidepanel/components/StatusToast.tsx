// P1: success, error and undo confirmations. Auto-dismisses after a few seconds.
import { useEffect } from "react";

export type Toast = { kind: "success" | "error" | "undo" | "warning"; text: string; id: number };

const STYLES: Record<Toast["kind"], string> = {
  success: "bg-green-700",
  undo: "bg-gray-800",
  warning: "bg-amber-600",
  error: "bg-red-700",
};

export default function StatusToast({ toast, onDismiss }: { toast: Toast | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDismiss, toast.kind === "error" || toast.kind === "warning" ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [toast, onDismiss]);
  if (!toast) return null;
  return (
    <div role="status" aria-live="polite" data-testid={`toast-${toast.kind}`} className={`fixed inset-x-3 bottom-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm text-white shadow-lg ${STYLES[toast.kind]}`}>
      <span className="flex-1">{toast.text}</span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="opacity-80 hover:opacity-100">✕</button>
    </div>
  );
}

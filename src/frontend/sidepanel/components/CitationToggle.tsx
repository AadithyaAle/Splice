// P1: URL + title on/off switch. Parent persists the value via SET_CITATION_TOGGLE.
export default function CitationToggle({ enabled, onChange, disabled }: { enabled: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-gray-700">
      <span>Add source citation</span>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={disabled}
        onClick={() => onChange(!enabled)}
        data-testid="citation-toggle"
        className={`relative h-5 w-9 rounded-full transition-colors disabled:opacity-50 ${enabled ? "bg-blue-600" : "bg-gray-300"}`}
      >
        <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-4" : ""}`} />
      </button>
    </label>
  );
}

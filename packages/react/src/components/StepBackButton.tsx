'use client';

/**
 * The way back from a step a flow shows inline, in its own card's place: an inline
 * card has nothing to close, so the header leads back to where the flow was.
 */
export function StepBackButton({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <button type="button" className="pollar-back-btn pollar-step-back" onClick={onBack} aria-label={label}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
        <path d="M10 3 5 8l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

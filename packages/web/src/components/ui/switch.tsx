/** Toggle switch. A real checkbox underneath (so labels, keyboard and tests
 * work unchanged), drawn as a track and knob. On is the accent fill; off is the dark track with a 1px ring, because in
 * 14 of the 19 themes the two fills alone differ by less than 3:1 (WCAG non-text contrast) and the off fill is too near
 * the card. The ring is the track's own border, so the knob offsets take it off. */
export function Switch({ checked, onChange, testId, label, disabled }: { checked: boolean; onChange: (checked: boolean) => void; testId?: string; label: string; disabled?: boolean }) {
  return (
    <input
      type="checkbox"
      role="switch"
      aria-label={label}
      data-testid={testId}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
      className="relative h-[1.25rem] w-[2.25rem] shrink-0 cursor-pointer disabled:cursor-default disabled:opacity-[0.55] appearance-none rounded-full border border-overlay-1 bg-overlay-0 [transition:background_0.12s_ease] before:absolute before:top-[calc(0.15rem-1px)] before:left-[calc(0.15rem-1px)] before:h-[0.95rem] before:w-[0.95rem] before:rounded-full before:bg-fg before:content-[''] before:[transition:transform_0.12s_ease] checked:border-accent checked:bg-accent checked:before:translate-x-[1rem] checked:before:bg-panel-bg focus-visible:[outline:2px_solid_var(--accent)] focus-visible:[outline-offset:2px]"
    />
  );
}

/** One question with a few answers next to each other. */
export function Pick<T extends string>({ label, value, options, onPick, hint }: { label: string; value: T; options: [T, string][]; onPick(v: T): void; hint?: string }) {
  return (
    <div class="pick">
      <h3>{label}</h3>
      <div class="choice" role="group" aria-label={label}>
        {options.map(([k, l]) => (
          <button key={k} aria-pressed={value === k} onClick={() => onPick(k)}>
            {l}
          </button>
        ))}
      </div>
      {hint && <p class="small soft">{hint}</p>}
    </div>
  );
}

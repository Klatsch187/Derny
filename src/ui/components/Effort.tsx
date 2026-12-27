export const EFFORT = ['', 'nothing', 'very easy', 'easy', 'moderate', 'somewhat hard', 'hard', 'hard', 'very hard', 'very hard', 'all out'];

/** How hard it felt, from 1 to 10. */
export function EffortPicker({ value, onPick }: { value: number | undefined; onPick(n: number): void }) {
  return (
    <>
      <div class="effort" role="group" aria-label="Effort from 1 to 10">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" aria-pressed={value === n} aria-label={`${n}, ${EFFORT[n]}`} onClick={() => onPick(n)}>
            {n}
          </button>
        ))}
      </div>
      <p class="effort-ends small soft">
        {value ? (
          EFFORT[value]
        ) : (
          <>
            <span>easy</span>
            <span>all out</span>
          </>
        )}
      </p>
    </>
  );
}

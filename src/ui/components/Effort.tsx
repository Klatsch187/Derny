export const EFFORT = ['', 'nothing', 'very easy', 'easy', 'moderate', 'somewhat hard', 'hard', 'hard', 'very hard', 'very hard', 'everything I had'];

/** How hard it felt, from 1 to 10. */
export function EffortPicker({ value, onPick, hint = 'Pick a number, 10 is everything you had.' }: { value: number | undefined; onPick(n: number): void; hint?: string }) {
  return (
    <>
      <div class="effort" role="group" aria-label="Effort from 1 to 10">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" aria-pressed={value === n} aria-label={`${n}, ${EFFORT[n]}`} onClick={() => onPick(n)}>
            {n}
          </button>
        ))}
      </div>
      <p class="soft">{value ? `${value} of 10: ${EFFORT[value]}` : hint}</p>
    </>
  );
}

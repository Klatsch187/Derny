import { useState } from 'preact/hooks';

/** "52:30" → 3150 */
export function readTime(text: string): number | null {
  const m = text.trim().match(/^(\d{1,3})(?:[:.,'′](\d{1,2}))?$/);
  if (!m) return null;
  const s = Number(m[2] ?? 0);
  return s < 60 ? Number(m[1]) * 60 + s : null;
}

export const showTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

/** A field for a time: minutes and seconds, or hours and minutes. All values are in seconds. */
export function TimeField({ label, value, min, max, example, hours = false, onChange }: { label: string; value: number | undefined; min: number; max: number; example: string; hours?: boolean; onChange(v: number | undefined): void }) {
  const k = hours ? 60 : 1;
  const show = (s: number) => showTime(s / k);
  const [text, setText] = useState(value ? show(value) : '');
  const read = (t: string) => {
    const n = readTime(t);
    return n === null ? null : n * k;
  };
  const v = read(text);
  const bad = text.trim() !== '' && (v === null || v < min || v > max);
  return (
    <label class="field">
      <span>{label}</span>
      <span class="with-unit">
        <input
          class="input"
          inputMode="numeric"
          value={text}
          placeholder={example}
          aria-invalid={bad}
          onInput={(e) => {
            setText(e.currentTarget.value);
            const n = read(e.currentTarget.value);
            onChange(n !== null && n >= min && n <= max ? n : undefined);
          }}
        />
        <i>{hours ? 'h' : 'min'}</i>
      </span>
      {bad && (
        <small class="small">
          Like {example}, between {show(min)} and {show(max)}.
        </small>
      )}
    </label>
  );
}

import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** A button that keeps going, faster and faster, while it is held down. */
export function HoldButton({ onStep, label, children, class: cls }: { onStep(): void; label: string; children: ComponentChildren; class?: string }) {
  const latest = useRef(onStep);
  latest.current = onStep;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      class={cls}
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button) return;
        held.current = false;
        let wait = 380;
        const run = () => {
          held.current = true;
          latest.current();
          wait = Math.max(45, wait * 0.72);
          timer.current = setTimeout(run, wait);
        };
        timer.current = setTimeout(run, wait);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (!held.current) latest.current();
        held.current = false;
      }}
    >
      {children}
    </button>
  );
}

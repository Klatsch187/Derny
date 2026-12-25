import { signal } from '@preact/signals';

interface Toast {
  text: string;
  action?: { label: string; run(): void };
}

const current = signal<Toast | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string, action?: Toast['action']) {
  clearTimeout(timer);
  current.value = action ? { text, action } : { text };
  timer = setTimeout(() => (current.value = null), action ? 7000 : 3500);
}

export function clearToast() {
  clearTimeout(timer);
  current.value = null;
}

export function ToastHost() {
  const t = current.value;
  return (
    <div role="status" aria-live="polite">
      {t && (
        <div class="toast">
          {t.text}
          {t.action && (
            <button
              class="link"
              onClick={() => {
                current.value = null;
                t.action!.run();
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

import { IconMinus, IconPlus } from '../icons';
import { HoldButton } from './HoldButton';

/** A value with a button for less and one for more. Holding a button keeps going. */
export function Stepper({ label, value, onStep }: { label: string; value: string; onStep(d: 1 | -1): void }) {
  return (
    <div class="tune">
      <span>{label}</span>
      <HoldButton class="tune-btn" label={`Less: ${label.toLowerCase()}`} onStep={() => onStep(-1)}>
        <IconMinus />
      </HoldButton>
      <b class="num tnum" aria-live="polite">
        {value}
      </b>
      <HoldButton class="tune-btn" label={`More: ${label.toLowerCase()}`} onStep={() => onStep(1)}>
        <IconPlus />
      </HoldButton>
    </div>
  );
}

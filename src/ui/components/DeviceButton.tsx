import { useState } from 'preact/hooks';
import { startDemo, strap, trainer, usingDemo } from '../../lib/store/devices';
import { IconHeart, IconTrainer } from '../icons';
import { Devices } from './Devices';
import { Sheet } from './Sheet';

/** The connection state at a glance, and the way to change it. */
export function DeviceButton() {
  const [open, setOpen] = useState(false);
  const t = trainer.value.state.value;
  const h = strap.value.state.value;
  return (
    <>
      <button class="device-button" onClick={() => setOpen(true)} aria-label={`Devices. Trainer ${t === 'on' ? 'connected' : 'not connected'}, heart rate ${h === 'on' ? 'connected' : 'not connected'}`}>
        <span data-state={t}>
          <IconTrainer />
        </span>
        <span data-state={h}>
          <IconHeart />
        </span>
      </button>
      {open && (
        <Sheet title="Devices" onClose={() => setOpen(false)}>
          <Devices />
          {!usingDemo.value && t === 'off' && (
            <p class="small soft">
              Nothing at hand?{' '}
              <button class="link" onClick={startDemo}>
                Use the demo trainer
              </button>
            </p>
          )}
          <button class="btn" onClick={() => setOpen(false)}>
            Done
          </button>
        </Sheet>
      )}
    </>
  );
}

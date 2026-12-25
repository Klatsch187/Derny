import type { ComponentChildren } from 'preact';
import { bluetoothSupport } from '../../lib/ble/link';
import type { Device } from '../../lib/ble/types';
import { connectStrap, connectTrainer, heartRate, reading, startDemo, stopDemo, strap, trainer, usingDemo } from '../../lib/store/devices';
import { IconHeart, IconTrainer } from '../icons';

const WORDS = {
  off: 'Not connected',
  choosing: 'Pick it in the list your browser shows',
  connecting: 'Connecting',
  on: 'Connected',
  reconnecting: 'Lost it, reconnecting',
} as const;

function Row({ icon, title, device, live, connect }: { icon: ComponentChildren; title: string; device: Device; live: string | null; connect(): void }) {
  const state = device.state.value;
  const on = state === 'on' || state === 'reconnecting';
  const busy = state === 'choosing' || state === 'connecting';
  return (
    <div class="device" data-state={state}>
      <span class="device-icon">{icon}</span>
      <div class="device-text">
        <b>{on ? device.name.value : title}</b>
        <span>{(state === 'on' || state === 'off') && live ? live : WORDS[state]}</span>
      </div>
      {on ? (
        <button class="link small" onClick={() => (usingDemo.value ? stopDemo() : device.disconnect())}>
          Disconnect
        </button>
      ) : (
        <button class="btn btn-ink btn-small" disabled={busy} onClick={connect}>
          Connect
        </button>
      )}
      {device.problem.value && (
        <p class="device-problem" role="alert">
          {device.problem.value}
        </p>
      )}
    </div>
  );
}

const isLinux = () => /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) && /Chrome/.test(navigator.userAgent);
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Trainer and strap, with their state and a way to connect them. */
export function Devices({ only }: { only?: 'strap' }) {
  const support = bluetoothSupport();
  const r = reading.value;
  const s = strap.value;
  if (support !== 'ok' && !usingDemo.value) {
    return (
      <div class="devices">
        <p>
          {support === 'insecure'
            ? 'Bluetooth only works on a secure page. Open Derny over https, or on localhost.'
            : isApple()
              ? "Browsers on iPhone and iPad can't use Bluetooth. Open Derny in the free Bluefy app instead, or in Chrome on a computer."
              : isLinux()
                ? 'Chrome on Linux keeps Bluetooth switched off. Open chrome://flags/#enable-experimental-web-platform-features, enable it and restart Chrome.'
                : "This browser can't use Bluetooth. Open Derny in Chrome on Android, or in Chrome or Edge on Windows or a Mac."}
        </p>
      </div>
    );
  }
  return (
    <div class="devices">
      {only !== 'strap' && (
        <Row
          icon={<IconTrainer />}
          title="KICKR"
          device={trainer.value}
          live={r ? `${r.power ?? 0} W${r.cadence ? `, ${Math.round(r.cadence)} rpm` : ''}` : null}
          connect={() => void connectTrainer()}
        />
      )}
      <Row
        icon={<IconHeart />}
        title="Heart rate"
        device={s}
        live={s.bpm.value ? `${s.bpm.value} bpm${s.battery.value !== null ? `, battery ${s.battery.value}%` : ''}` : heartRate.value && only !== 'strap' ? `${heartRate.value} bpm, passed on by the trainer` : null}
        connect={() => void connectStrap()}
      />
    </div>
  );
}

export { startDemo };

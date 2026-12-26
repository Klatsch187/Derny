import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { bluetoothSupport } from '../../lib/ble/link';
import type { Device, HeartStrap } from '../../lib/ble/types';
import { host } from '../../lib/host';
import { session } from '../../lib/ride/session';
import { connectStrap, connectTrainer, heartRate, reading, rejoinDevices, startDemo, stopDemo, strap, trainer, usingDemo } from '../../lib/store/devices';
import { IconHeart, IconTrainer } from '../icons';

const WORDS = {
  off: 'Not connected',
  choosing: 'Pick it in the list',
  connecting: 'Connecting',
  on: 'Connected',
  reconnecting: 'Lost it, reconnecting',
} as const;

function Row({ icon, title, device, live, wake, off = WORDS.off, help, connect }: { icon: ComponentChildren; title: string; device: Device; live: string | null; wake: string; off?: string; help?: string | null; connect(): void }) {
  const state = device.state.value;
  const looking = device.looking.value;
  const on = state === 'on' || state === 'reconnecting';
  return (
    <div class="device" data-state={state}>
      <span class="device-icon">{icon}</span>
      <div class="device-text">
        <b>{on || state === 'connecting' ? device.name.value : title}</b>
        <span>{looking ? wake : (state === 'on' || state === 'off') && live ? live : state === 'off' ? off : WORDS[state]}</span>
      </div>
      {on || (state === 'connecting' && !looking) ? (
        <button class="link small" onClick={() => (usingDemo.value ? stopDemo() : device.sendAway())}>
          {on ? 'Disconnect' : 'Cancel'}
        </button>
      ) : looking ? (
        <button class="link small" onClick={connect}>
          Choose
        </button>
      ) : (
        <button class="btn btn-ink btn-small" disabled={state === 'choosing'} onClick={connect}>
          Connect
        </button>
      )}
      {device.problem.value ? (
        <p class="device-problem" role="alert">
          {device.problem.value}
        </p>
      ) : (
        help && (
          <p class="device-help" role="status">
            {help}
          </p>
        )
      )}
    </div>
  );
}

/** What to do when a strap or watch is missing in the list, or a watch is connected but sends nothing. */
function heartHelp(s: HeartStrap): string | null {
  const close = 'close the COROS app on this phone completely: Settings > Apps > COROS > Force stop.';
  if (s.silent.value && s.watch.value) return `Hold the back button on the watch and open “Broadcast HR”.${isAndroid() ? ` If it already is, ${close}` : ''}`;
  // The list of the Android app has its own help.
  if (!s.gaveUp.value || host.app) return null;
  return `Not in the list? A strap only wakes up on your skin. A COROS watch only talks to one device at a time, so ${isAndroid() ? close : 'switch off Bluetooth on your phone.'}`;
}

const isAndroid = () => /Android/.test(navigator.userAgent);
const isLinux = () => /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) && /Chrome/.test(navigator.userAgent);
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Trainer and strap, with their state and a way to connect them. Finds the ones used last by itself, where it can. */
export function Devices({ only }: { only?: 'strap' }) {
  useEffect(() => {
    const stop = rejoinDevices(only ? [only] : ['trainer', 'strap']);
    // Once the ride has started, a strap may still show up later.
    return () => stop(!!session.peek());
  }, [only, usingDemo.value]);
  const support = bluetoothSupport();
  const r = reading.value;
  const s = strap.value;
  const passedOn = heartRate.value && only !== 'strap' ? `${heartRate.value} bpm, passed on by the trainer` : null;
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
          wake="Looking for it. Turn the pedals."
          device={trainer.value}
          live={r ? `${r.power ?? 0} W${r.cadence ? `, ${Math.round(r.cadence)} rpm` : ''}` : null}
          connect={() => void connectTrainer()}
        />
      )}
      <Row
        icon={<IconHeart />}
        title="Heart rate"
        wake={s.watch.value ? 'Looking for it. Open “Broadcast HR”.' : 'Looking for it. Put it on.'}
        {...(only ? {} : { off: 'Strap or watch' })}
        help={heartHelp(s)}
        device={s}
        live={s.bpm.value ? `${s.bpm.value} bpm${s.battery.value !== null ? `, battery ${s.battery.value}%` : ''}` : (passedOn ?? (s.silent.value ? 'No heartbeat yet' : null))}
        connect={() => void connectStrap()}
      />
    </div>
  );
}

export { startDemo };

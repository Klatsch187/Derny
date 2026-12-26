import { useEffect, useState } from 'preact/hooks';
import { chooser } from '../../lib/ble/chooser';
import { IconHeart, IconTrainer } from '../icons';
import { Sheet } from './Sheet';

const TEXT = {
  trainer: { title: 'Choose your KICKR', wake: 'Turn the pedals so the KICKR wakes up.', late: 'Nothing yet. Check that the KICKR has power, and close Zwift and the Wahoo app.' },
  strap: {
    title: 'Choose your strap or watch',
    wake: 'Put the strap on, it only wakes up on your skin. On a COROS watch, hold the back button and open “Broadcast HR”.',
    late: 'Nothing yet. Moisten the strap, and close other apps that may be using it. A COROS watch has to be near, with “Broadcast HR” open.',
  },
};

/** The device picker of the Android app. Browsers show their own. */
export function ChooserSheet() {
  const c = chooser.value;
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!c) return;
    const timer = setTimeout(() => setLate(true), 12_000);
    return () => clearTimeout(timer);
  }, [c]);
  if (!c) return null;
  const list = c.found.value;
  const text = TEXT[c.what];
  return (
    <Sheet title={text.title} onClose={c.cancel}>
      {list.length > 0 && (
        <ul class="found">
          {list.map((d) => (
            <li key={d.id}>
              <button class="found-device" onClick={() => c.pick(d.id)}>
                {c.what === 'trainer' ? <IconTrainer /> : <IconHeart />}
                <b>{d.name}</b>
                {d.rssi === null ? <small class="small">paired</small> : <Bars rssi={d.rssi} />}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p class="soft" role="status">
        {list.length ? 'Still looking for more.' : late ? text.late : text.wake}
      </p>
      <button class="btn" onClick={c.cancel}>
        Cancel
      </button>
    </Sheet>
  );
}

/** Signal strength, so the nearer of two straps is easy to tell. */
function Bars({ rssi }: { rssi: number }) {
  const n = rssi > -60 ? 3 : rssi > -78 ? 2 : 1;
  return (
    <svg width="20" height="16" viewBox="0 0 20 16" role="img" aria-label={['', 'weak signal', 'good signal', 'strong signal'][n]}>
      {[1, 2, 3].map((i) => (
        <rect key={i} x={(i - 1) * 7} y={16 - i * 5} width="5" height={i * 5} rx="1.5" fill="currentColor" opacity={i <= n ? 1 : 0.28} />
      ))}
    </svg>
  );
}

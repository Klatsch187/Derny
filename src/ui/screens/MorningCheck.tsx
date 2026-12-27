import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { host } from '../../lib/host';
import { dayKey } from '../../lib/metrics/form';
import { cleanRr, rmssd } from '../../lib/metrics/heart';
import { mean } from '../../lib/metrics/power';
import { heartRate, startDemo, strap, usingDemo } from '../../lib/store/devices';
import { saveBody } from '../../lib/store/state';
import { BodySheet } from '../components/BodySheet';
import { Devices } from '../components/Devices';
import { Velodrome } from '../components/Velodrome';
import { clock } from '../format';
import { useSize } from '../hooks';
import { go } from '../router';
import { toast } from '../toast';

const SETTLE = 15; // s to calm down before counting
const LENGTH = 120; // s measured

interface Beat {
  t: number;
  rr: number;
}

/** Two quiet minutes: one lap around the track, each heartbeat drawn as it comes. */
export function MorningCheck() {
  const [phase, setPhase] = useState<'before' | 'running' | 'done'>('before');
  const [t, setT] = useState(0);
  const beats = useRef<Beat[]>([]);
  const [ref, { width }] = useSize<HTMLDivElement>();
  const [byHand, setByHand] = useState(false);
  const sensor = strap.value;
  const on = sensor.state.value === 'on';
  // Watches send how fast the heart beats, but not when.
  const useless = on && sensor.beats.value === false;
  const unsure = sensor.watch.value && sensor.beats.value === null;
  useEffect(() => {
    if (useless) setPhase((p) => (p === 'running' ? 'before' : p));
  }, [useless]);

  useEffect(() => {
    if (phase !== 'running') return;
    beats.current = [];
    const from = performance.now();
    void host.keepAwake(true);
    const now = () => (performance.now() - from) / 1000;
    const off = strap.peek().onBeats((rr) => {
      if (now() > SETTLE) for (const x of rr) beats.current.push({ t: now() - SETTLE, rr: x });
    });
    const timer = setInterval(() => {
      setT(now());
      if (now() >= SETTLE + LENGTH) setPhase('done');
    }, 200);
    return () => {
      off();
      clearInterval(timer);
      void host.keepAwake(false);
    };
  }, [phase]);

  const result = useMemo(() => {
    const { rr, kept } = cleanRr(beats.current.map((b) => b.rr));
    const hrv = rmssd(rr);
    return { hrv, bpm: rr.length ? 60000 / mean(rr) : null, kept, n: beats.current.length };
  }, [phase, Math.floor(t)]);

  const measured = Math.max(0, t - SETTLE);
  const middle = beats.current.length ? mean(beats.current.map((b) => b.rr)) : 0;
  const trail = beats.current.map((b) => ({ u: Math.min(1, b.t / LENGTH), percent: Math.min(155, Math.max(5, 80 + (b.rr - middle) * 0.6)) }));
  const height = Math.min(430, Math.max(300, width * (width < 520 ? 0.85 : 0.52)));
  const good = result.hrv !== null && result.kept > 0.85;
  const live = heartRate.value;

  return (
    <div class="stack check">
      <h1>Morning check</h1>
      <p class="soft">After waking up, lying still</p>
      <div class="detail-lap" ref={ref} style={{ height: `${height}px` }}>
        {width > 0 && (
          <Velodrome
            segments={[]}
            ftp={100}
            width={width}
            height={height}
            band={Math.min(44, Math.max(28, width * 0.062))}
            margin={4}
            zone={phase === 'before' ? null : 1}
            at={phase === 'running' ? Math.min(1, measured / LENGTH) : null}
            now={phase === 'running' ? (trail.at(-1)?.percent ?? 80) : null}
            trail={phase === 'before' ? [] : trail}
            flood
            plain
          >
            <div class="call">
              {phase === 'before' && useless && (
                <>
                  <p class="call-big num">No HRV</p>
                  <p>Your {sensor.watch.value ? 'watch' : 'sensor'} only sends the heart rate</p>
                  <button class="btn btn-main" onClick={() => setByHand(true)}>
                    Type it in
                  </button>
                </>
              )}
              {phase === 'before' && !useless && (
                <>
                  <p class="call-big num">{on && live ? `${live}` : '2 min'}</p>
                  <p>{on ? (live ? 'bpm' : 'Waiting for your heartbeat') : 'Put on your heart rate strap'}</p>
                  <button class="btn btn-main" disabled={!on || !live || unsure} onClick={() => setPhase('running')}>
                    Start
                  </button>
                </>
              )}
              {phase === 'running' && (
                <>
                  <p class="call-big num tnum">{measured > 0 ? clock(LENGTH - measured) : 'Settle in'}</p>
                  <p class="tnum">{live ? `${live} bpm` : 'No heartbeat, check the strap'}</p>
                  <button class="link" onClick={() => setPhase('before')}>
                    Stop
                  </button>
                </>
              )}
              {phase === 'done' && (
                <>
                  <p class="call-big num">{good ? `${Math.round(result.hrv!)} ms` : 'Not clean'}</p>
                  <p>{good ? `HRV, at ${Math.round(result.bpm!)} bpm` : 'Wet the strap and sit still'}</p>
                  <div class="actions">
                    {good && (
                      <button
                        class="btn btn-ink"
                        onClick={() => {
                          if (usingDemo.value) {
                            toast('Demo values are not saved');
                            go('/fitness/body');
                            return;
                          }
                          void saveBody(dayKey(new Date()), { hrv: Math.round(result.hrv!), restingHr: Math.round(result.bpm!) }).then(() => {
                            toast('Saved for today');
                            go('/fitness/body');
                          });
                        }}
                      >
                        Save
                      </button>
                    )}
                    <button class={good ? 'link' : 'btn btn-ink'} onClick={() => setPhase('before')}>
                      Again
                    </button>
                  </div>
                </>
              )}
            </div>
          </Velodrome>
        )}
      </div>
      {phase === 'before' && (
        <div class="rows-gap">
          <Devices only="strap" />
          {!on && (
            <div class="actions">
              <button class="btn btn-small btn-line" onClick={() => setByHand(true)}>
                Type it in
              </button>
              <button class="btn btn-small btn-line" onClick={startDemo}>
                Demo
              </button>
            </div>
          )}
        </div>
      )}
      {byHand && (
        <BodySheet
          title="HRV"
          fields={['hrv', 'restingHr']}
          note="COROS app: Progress > Overnight HRV. Don’t mix night and morning values."
          onSaved={() => go('/fitness/body')}
          onClose={() => setByHand(false)}
        />
      )}
      {phase === 'done' && good && (
        <p class="soft">
          {result.n} beats, {Math.round(result.kept * 100)}% clean, RMSSD
        </p>
      )}
    </div>
  );
}

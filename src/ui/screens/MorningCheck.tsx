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
      <p>Do it right after waking up, lying or sitting still, always in the same position. Breathe normally.</p>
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
                  <p>Your {sensor.watch.value ? 'watch' : 'sensor'} only sends your heart rate. HRV is about the time between the beats.</p>
                  <button class="btn btn-main" onClick={() => setByHand(true)}>
                    Enter it yourself
                  </button>
                </>
              )}
              {phase === 'before' && !useless && (
                <>
                  <p class="call-big num">{on && live ? `${live}` : 'Two minutes'}</p>
                  <p>{on ? (live ? `beats per minute. ${unsure ? 'One moment.' : 'Ready when you are.'}` : 'Waiting for your heartbeat.') : 'Put on your heart rate strap and connect it below.'}</p>
                  <button class="btn btn-main" disabled={!on || !live || unsure} onClick={() => setPhase('running')}>
                    Start
                  </button>
                </>
              )}
              {phase === 'running' && (
                <>
                  <p class="call-big num tnum">{measured > 0 ? clock(LENGTH - measured) : 'Settle in'}</p>
                  <p class="tnum">{live ? `${live} bpm` : 'No heartbeat. Check the strap.'}</p>
                  <button class="link" onClick={() => setPhase('before')}>
                    Stop
                  </button>
                </>
              )}
              {phase === 'done' && (
                <>
                  <p class="call-big num">{good ? `${Math.round(result.hrv!)} ms` : 'Not clean'}</p>
                  <p>{good ? `HRV, at ${Math.round(result.bpm!)} beats per minute` : 'Too many beats were missed. Wet the strap, sit still and try again.'}</p>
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
                        Save for today
                      </button>
                    )}
                    <button class={good ? 'link' : 'btn btn-ink'} onClick={() => setPhase('before')}>
                      Measure again
                    </button>
                  </div>
                </>
              )}
            </div>
          </Velodrome>
        )}
      </div>
      {phase === 'before' && (
        <div>
          <Devices only="strap" />
          {!on && (
            <p class="small soft">
              No strap yet? Your watch may measure HRV at night.{' '}
              <button class="link" onClick={() => setByHand(true)}>
                Enter it yourself
              </button>{' '}
              or{' '}
              <button class="link" onClick={startDemo}>
                see the check with a demo heart
              </button>
            </p>
          )}
        </div>
      )}
      {byHand && (
        <BodySheet
          title="Enter your HRV"
          fields={['hrv', 'restingHr']}
          note="In the COROS app you find it under Progress > Overnight HRV. Stay with one way of measuring, because night and morning values differ."
          onSaved={() => go('/fitness/body')}
          onClose={() => setByHand(false)}
        />
      )}
      {phase === 'done' && good && (
        <p class="soft">
          From {result.n} beats, {Math.round(result.kept * 100)}% of them clean. HRV is the RMSSD, the average difference from one beat to the next.
        </p>
      )}
    </div>
  );
}

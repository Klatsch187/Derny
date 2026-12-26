import { beforeEach, describe, expect, it } from 'vitest';
import { RideEngine, type EngineEvent, type LoadCommand } from '../../src/lib/ride/engine';
import { expand, parseProgram } from '../../src/lib/workout/parse';

/** A rider and a trainer on a hand-cranked clock. */
class Rig {
  ms = 0;
  loads: LoadCommand[] = [];
  events: EngineEvent[] = [];
  connected = true;
  autoPause = true;
  engine: RideEngine;

  constructor(text: string, ftp = 200) {
    this.engine = new RideEngine({
      segments: expand(parseProgram(text)),
      ftp,
      now: () => this.ms,
      wallClock: () => 1_800_000_000_000 + this.ms,
      hasTrainer: () => this.connected,
      autoPause: () => this.autoPause,
      setLoad: (c) => this.loads.push(c),
    });
    this.engine.on((e) => this.events.push(e));
  }

  /** Rides for a while: ticks four times a second, one reading per second. */
  ride(seconds: number, watts: number | null = 150, cadence: number | null = 90) {
    for (let i = 0; i < seconds * 4; i++) {
      this.ms += 250;
      this.engine.tick();
      if (i % 4 === 3 && watts !== null) this.engine.reading({ power: watts, cadence });
    }
  }

  get lastLoad() {
    return this.loads.at(-1);
  }
  count(type: EngineEvent['type']) {
    return this.events.filter((e) => e.type === type).length;
  }
}

const go = (rig: Rig) => {
  rig.engine.start();
  rig.engine.reading({ power: 60, cadence: 60 });
  rig.engine.tick();
};

describe('ride engine', () => {
  let rig: Rig;
  beforeEach(() => {
    rig = new Rig('1m 50%\n2x 30s 100%, 30s 50%\n1m 50-100%');
  });

  it('waits for the first pedal stroke', () => {
    rig.engine.start();
    expect(rig.engine.phase.value).toBe('armed');
    expect(rig.lastLoad).toEqual({ kind: 'power', watts: 100 });
    rig.ride(20, 0, 0);
    expect(rig.engine.phase.value).toBe('armed');
    expect(rig.engine.ridden.value).toBe(0);
    rig.ride(2, 80, 60);
    expect(rig.engine.phase.value).toBe('running');
    expect(rig.engine.startedAt).toBeGreaterThan(1_800_000_000_000);
  });

  it('commands each step on time', () => {
    go(rig);
    rig.loads = [];
    rig.ride(59);
    expect(rig.loads).toEqual([]);
    rig.ride(2);
    expect(rig.lastLoad).toEqual({ kind: 'power', watts: 200 });
    rig.ride(30);
    expect(rig.lastLoad).toEqual({ kind: 'power', watts: 100 });
    expect(rig.engine.index.value).toBe(2);
  });

  it('walks up a ramp', () => {
    go(rig);
    rig.ride(180);
    rig.loads = [];
    rig.ride(59);
    const watts = rig.loads.map((l) => (l.kind === 'power' ? l.watts : NaN));
    expect(watts.length).toBeGreaterThan(50);
    expect([...watts].sort((a, b) => a - b)).toEqual(watts);
    expect(watts.at(-1)).toBeGreaterThan(195);
    expect(watts.at(-1)).toBeLessThanOrEqual(200);
  });

  it('records one sample per second with the target of that second', () => {
    go(rig);
    rig.ride(120, 180, 88);
    const s = rig.engine.streams;
    expect(s.power).toHaveLength(120);
    expect(s.power.slice(5)).toEqual(new Array(115).fill(180));
    expect(s.cadence[50]).toBe(88);
    expect(s.target[59]).toBe(100);
    expect(s.target[60]).toBe(200);
    expect(s.target[90]).toBe(100);
  });

  it('counts down and announces steps', () => {
    go(rig);
    rig.ride(61);
    expect(rig.events.filter((e) => e.type === 'countdown').map((e) => (e as { seconds: number }).seconds)).toEqual([3, 2, 1]);
    expect(rig.count('step')).toBe(2);
  });

  it('pauses when the legs stop and eases back in', () => {
    go(rig);
    rig.ride(65);
    rig.ride(8, 0, 0);
    expect(rig.engine.phase.value).toBe('paused');
    expect(rig.engine.pauseReason.value).toBe('idle');
    expect(rig.lastLoad).toEqual({ kind: 'power', watts: 90 });
    const frozen = rig.engine.ridden.value;
    rig.ride(60, 0, 0);
    expect(rig.engine.ridden.value).toBe(frozen);

    rig.loads = [];
    rig.ride(12, 150, 90);
    expect(rig.engine.phase.value).toBe('running');
    const watts = rig.loads.map((l) => (l.kind === 'power' ? l.watts : NaN));
    expect(watts[0]).toBeLessThan(115);
    expect(watts.at(-1)).toBe(200);
    expect(watts.length).toBeGreaterThan(4);
    expect(rig.engine.pauses[0]!.ms).toBeGreaterThan(55_000);
  });

  it('keeps going through a stop when auto-pause is off', () => {
    rig.autoPause = false;
    go(rig);
    rig.ride(20, 0, 0);
    expect(rig.engine.phase.value).toBe('running');
  });

  it('only resumes a manual pause by hand', () => {
    go(rig);
    rig.ride(10);
    rig.engine.pause();
    rig.ride(20);
    expect(rig.engine.phase.value).toBe('paused');
    rig.engine.resume();
    expect(rig.engine.phase.value).toBe('running');
  });

  it('pauses when data stops and continues when it returns', () => {
    go(rig);
    rig.ride(10);
    rig.ride(15, null);
    expect(rig.engine.pauseReason.value).toBe('lost');
    rig.ride(3);
    expect(rig.engine.phase.value).toBe('running');
  });

  it('treats a sleeping phone as a pause', () => {
    go(rig);
    rig.ride(10);
    rig.ms += 120_000;
    rig.engine.tick();
    rig.ride(1);
    expect(rig.engine.ridden.value).toBeCloseTo(11, 1);
    expect(rig.engine.pauses[0]!.ms).toBeGreaterThanOrEqual(120_000);
  });

  it('skips, goes back and logs what was ridden', () => {
    go(rig);
    rig.ride(20);
    rig.engine.skip();
    expect(rig.engine.index.value).toBe(1);
    expect(rig.engine.position.value).toBe(60);
    expect(rig.engine.ridden.value).toBeCloseTo(20, 0);
    rig.ride(10);
    rig.engine.back();
    expect(rig.engine.position.value).toBe(60);
    rig.engine.back();
    expect(rig.engine.index.value).toBe(0);
    rig.ride(5);
    rig.engine.finish();
    expect(rig.engine.laps.map((l) => [l.segment, l.end - l.start])).toEqual([
      [0, 20],
      [1, 10],
      [0, 5],
    ]);
  });

  it('scales with intensity and survives switching ERG off', () => {
    go(rig);
    rig.ride(5);
    rig.engine.setBias(110);
    expect(rig.lastLoad).toEqual({ kind: 'power', watts: 110 });
    expect(rig.engine.target.value).toBeCloseTo(110);
    rig.engine.setErg(false);
    expect(rig.lastLoad).toEqual({ kind: 'grade', percent: 0 });
    rig.engine.setGrade(2.3);
    expect(rig.lastLoad).toEqual({ kind: 'grade', percent: 2.5 });
    rig.ride(2);
    expect(rig.engine.streams.target.at(-1)).toBeNull();
    rig.engine.setErg(true);
    rig.ride(8);
    expect(rig.lastLoad).toEqual({ kind: 'power', watts: 110 });
    rig.engine.setBias(9999);
    expect(rig.engine.bias.value).toBe(150);
  });

  it('keeps the legs turning after the last step until the rider finishes', () => {
    go(rig);
    rig.ride(245);
    expect(rig.engine.complete.value).toBe(true);
    expect(rig.lastLoad).toEqual({ kind: 'power', watts: 100 });
    expect(rig.events.some((e) => e.type === 'step' && e.segment === null)).toBe(true);
    rig.ride(30);
    rig.engine.finish();
    expect(rig.engine.streams.power.length).toBe(275);
    expect(rig.lastLoad).toEqual({ kind: 'grade', percent: 0 });
    expect(rig.engine.laps.at(-1)).toMatchObject({ segment: null });
  });

  it('comes back after a crash', () => {
    go(rig);
    rig.ride(75);
    const snap = structuredClone(rig.engine.snapshot());
    const next = new Rig('1m 50%\n2x 30s 100%, 30s 50%\n1m 50-100%');
    next.engine.restore(snap, 30_000);
    expect(next.engine.phase.value).toBe('paused');
    expect(next.engine.index.value).toBe(1);
    expect(next.engine.streams.power).toHaveLength(75);
    next.engine.resume();
    next.ride(20);
    next.engine.finish();
    expect(next.engine.streams.power).toHaveLength(95);
    expect(next.engine.laps.map((l) => l.end)).toEqual([60, 90, 95]);
    expect(next.engine.pauses[0]!.ms).toBeGreaterThanOrEqual(30_000);
  });

  it('runs without a trainer', () => {
    rig.connected = false;
    rig.engine.start();
    expect(rig.engine.phase.value).toBe('running');
    rig.ride(30, null);
    expect(rig.engine.phase.value).toBe('running');
    expect(rig.engine.streams.power).toEqual(new Array(30).fill(null));
  });

  it('gives free steps a grade instead of a target', () => {
    rig = new Rig('10s free\n1m 50%');
    go(rig);
    expect(rig.engine.target.value).toBeNull();
    expect(rig.lastLoad).toEqual({ kind: 'grade', percent: 0 });
    rig.ride(11);
    expect(rig.lastLoad).toEqual({ kind: 'power', watts: 100 });
  });

  describe('when the legs are about to stall', () => {
    const steady = (text = '10m 100%') => {
      const r = new Rig(text);
      go(r);
      r.ride(20, 200, 90);
      return r;
    };

    it('lets go, waits for them and builds up again', () => {
      const r = steady();
      expect(r.lastLoad).toEqual({ kind: 'power', watts: 200 });
      r.ride(3, 200, 44);
      expect(r.engine.easing.value).toBe(false);
      r.ride(2, 200, 40);
      expect(r.engine.easing.value).toBe(true);
      expect(r.lastLoad).toEqual({ kind: 'power', watts: 90 });
      r.ride(10, 90, 45); // still not turning: it stays light
      expect(r.lastLoad).toEqual({ kind: 'power', watts: 90 });
      r.ride(3, 120, 85);
      const { watts } = r.lastLoad as { watts: number };
      expect(watts).toBeGreaterThan(90);
      expect(watts).toBeLessThan(200);
      r.ride(6, 200, 90);
      expect(r.engine.easing.value).toBe(false);
      expect(r.lastLoad).toEqual({ kind: 'power', watts: 200 });
    });

    it('doesn’t mind a short dip, easy steps, slow steps, or a rider who sets the grade', () => {
      const dip = steady();
      dip.ride(2, 200, 45);
      dip.ride(5, 200, 90);
      expect(dip.engine.easing.value).toBe(false);

      const easy = steady('10m 35%');
      easy.ride(10, 70, 45);
      expect(easy.lastLoad).toEqual({ kind: 'power', watts: 70 });

      const slow = steady('10m 85% @50-60');
      slow.ride(10, 170, 48);
      expect(slow.lastLoad).toEqual({ kind: 'power', watts: 170 });

      const own = steady();
      own.engine.setErg(false);
      own.ride(10, 200, 45);
      expect(own.engine.easing.value).toBe(false);
    });

    it('doesn’t let go in a test', () => {
      const r = new Rig('10m 100%');
      (r.engine as unknown as { o: { letGo: () => boolean } }).o.letGo = () => false;
      go(r);
      r.ride(20, 200, 90);
      r.ride(10, 200, 40);
      expect(r.engine.easing.value).toBe(false);
      expect(r.lastLoad).toEqual({ kind: 'power', watts: 200 });
    });
  });
});

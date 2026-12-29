import { describe, expect, it } from 'vitest';
import { effortOn, RACES, rideOf, speedAt } from '../../src/lib/fitness/race';
import { hardRide, longRide } from '../../src/lib/plan/bike';
import { judgeSession, workDone } from '../../src/lib/plan/adapt';
import { goalOf } from '../../src/lib/plan/goals';
import type { PlanInput } from '../../src/lib/plan/types';
import { RideEngine } from '../../src/lib/ride/engine';
import { speedsOf, summarizeLaps } from '../../src/lib/ride/summary';
import { EVENTS, nextEvent, roadOfEvent } from '../../src/lib/route/events';
import { fit, tilesFor, tileUrl, worldAt, worldOf } from '../../src/lib/route/map';
import { paced, percentFor, reach, roadSeconds, secondsTo, slopesOf, speedOn, type Level, type Who } from '../../src/lib/route/pace';
import { choices, chosenOf, nameOf, onClimbs, roadOf, roadRide, roads, routeId, routeWorkout, slopeName, stretchRide } from '../../src/lib/route/rides';
import { climbing, climbingOf, climbsIn, decode, heightAt, placeAt, placesIn, pointAt, routeOf, ROUTES, slopeAt, slopeOf, stretch } from '../../src/lib/route/road';
import { expand, parseProgram } from '../../src/lib/workout/parse';
import { planStats } from '../../src/lib/workout/plan';

const me: Who = { ftp: 215, kg: 78, position: 'road', fade: 0.13 };
const RIDERS: Who[] = [me, { ftp: 110, kg: 52, position: 'road', fade: 0.175 }, { ftp: 340, kg: 68, position: 'tt', fade: 0.095 }, { ftp: 150, kg: 110, position: 'bars', fade: 0.13 }];
const thun = routeOf('thun')!;
const huez = routeOf('huez')!;
const steps = (text: string) => expand(parseProgram(text));

describe('roads', () => {
  it('read the numbers of an encoded line', () => {
    // The example of the format's description.
    expect(decode('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([3850000, -12020000, 220000, -75000, 255200, -550300]);
  });

  it('are as long and as high as they are known to be', () => {
    const known: Record<string, [km: number, up: number, top: number]> = {
      // Length, climbing and top as published; the course has 180 km in two laps.
      thun: [90, 1000, 899],
      albis: [4.7, 325, 791],
      oberalp: [11, 610, 2044],
      huez: [13.8, 1100, 1815],
      tremola: [13, 930, 2106],
      scheidegg: [17.5, 1370, 1962],
      // The lap of the championships: 26.85 km and 474 m.
      zurich: [26.85, 474, 664],
      klausen: [22.5, 1300, 1948],
      grimsel: [26.5, 1540, 2164],
      zurichsee: [66, 180, 424],
    };
    for (const [id, [km, up, top]] of Object.entries(known)) {
      const r = routeOf(id)!;
      expect(Math.abs(r.km - km), id).toBeLessThan(0.6);
      expect(Math.abs(r.up - up), id).toBeLessThan(30);
      expect(Math.abs(Math.max(...r.heights) - top), id).toBeLessThan(15);
    }
  });

  it('have no holes, no walls and no impossible corners', () => {
    for (const r of ROUTES) {
      expect(r.at.at(-1)).toBeCloseTo(r.km, 6);
      for (let i = 1; i < r.at.length; i++) expect(r.at[i]! - r.at[i - 1]!, r.id).toBeLessThan(2.5);
      const steepest = Math.max(...Array.from({ length: 400 }, (_, i) => Math.abs(slopeAt(r, (r.km * i) / 400, 0.2))));
      // The ramp behind Schwarzwaldalp has 16%.
      expect(steepest, r.id).toBeLessThan(0.162);
      expect(r.places.every(([km]) => km >= 0 && km <= r.km + 0.06), r.id).toBe(true);
      expect([...r.places].sort((a, b) => a[0] - b[0]), r.id).toEqual(r.places);
      for (const c of r.climbs) {
        expect(c.to, r.id).toBeLessThanOrEqual(r.km + 0.05);
        expect(c.up, `${r.id} ${c.name}`).toBeGreaterThan(45);
        expect(c.up / (c.to - c.from), `${r.id} ${c.name}`).toBeGreaterThan(22);
      }
    }
  });

  it('go on after the end of a lap, but not after the end of a pass', () => {
    expect(thun.loop).toBe(true);
    expect(huez.loop).toBe(false);
    expect(heightAt(thun, thun.km + 5)).toBeCloseTo(heightAt(thun, 5), 6);
    expect(pointAt(thun, thun.km + 5)).toEqual(pointAt(thun, 5).map((x) => expect.closeTo(x, 9)));
    expect(heightAt(huez, 99)).toBe(huez.heights.at(-1));
    expect(climbsIn(thun, 0, 2 * thun.km).map((c) => c.name)).toEqual(['Zwieselberg', 'Riggisberg', 'Plötsch', 'Blumenstein', 'Zwieselberg', 'Riggisberg', 'Plötsch', 'Blumenstein']);
    expect(placesIn(thun, 85, 100).map(([, name]) => name)).toEqual(['Thun', 'Zwieselberg', 'Amsoldingen']);
    expect(placeAt(thun, thun.km + 48)).toBe('Riggisberg');
    const line = stretch(thun, 80, 100);
    const km = line.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - line[i]![0], (p[1] - line[i]![1]) * Math.cos((46.7 * Math.PI) / 180)) * 111.195, 0);
    expect(km).toBeGreaterThan(19.4);
    expect(km).toBeLessThan(20.3);
  });

  it('count climbing without the noise', () => {
    expect(climbing([10, 10.6, 10.1, 10.7, 10])).toBe(0);
    expect(climbing([10, 20, 15, 30])).toBe(25);
    // Three laps end where the first one began, whatever the computer makes of it.
    for (const r of ROUTES) if (r.loop) for (const n of [1, 2, 3]) expect(heightAt(r, Math.round(r.km * n * 1000) / 1000), r.id).toBeGreaterThan(r.heights[0]! - 3);
    expect(climbingOf(thun, { from: 0, to: thun.km * 2 })).toBeCloseTo(2 * climbingOf(thun, { from: 0, to: thun.km }), -2);
    expect(slopeOf(huez, 0.6, 1.6)).toBeCloseTo(0.107, 2);
  });
});

describe('the map', () => {
  it('puts places where they are', () => {
    // Zoom 0 is a square of 256 px; at 45° east it is five eighths of the way.
    expect(worldOf([0, 45])).toEqual([0.625, 0.5]);
    const [x, y] = worldOf([46.7455, 7.6397]);
    expect([Math.floor(x * 2 ** 10), Math.floor(y * 2 ** 10)]).toEqual([533, 361]);
    // At this size a pixel is 12 m on the ground.
    const world = worldAt(46.7, 12);
    expect(((worldOf([46.7, 7.61])[0] - worldOf([46.7, 7.6])[0]) * world * 12) / (0.01 * 111_319 * Math.cos((46.7 * Math.PI) / 180))).toBeCloseTo(1, 2);
  });

  it('fills the box and asks for few pictures', () => {
    for (const r of ROUTES) {
      const points = stretch(r, 0, r.km).map(worldOf);
      for (const [w, h] of [[374, 226], [680, 380], [116, 116], [24, 210]] as const) {
        const { world, middle } = fit(points, w, h, 26);
        const at = points.map(([x, y]) => [(x - middle[0]) * world + w / 2, (y - middle[1]) * world + h / 2]);
        expect(Math.min(...at.map((p) => p[0]!)), r.id).toBeGreaterThanOrEqual(0);
        expect(Math.max(...at.map((p) => p[1]!)), r.id).toBeLessThanOrEqual(h);
        for (const sharp of [1, 1.25]) {
          const { size, tiles } = tilesFor(world, middle, w, h, sharp);
          expect(tiles.length, `${r.id} ${w}x${h}`).toBeLessThanOrEqual(32);
          expect(size).toBeLessThanOrEqual(256.01);
        }
      }
    }
    expect(tileUrl(thun, { z: 10, x: 533, y: 361 })).toContain('/3857/10/533/361.jpeg');
    expect(tileUrl(huez, { z: 13, x: 4240, y: 2941 })).toContain('TILEMATRIX=13&TILEROW=2941&TILECOL=4240');
  });
});

describe('pacing', () => {
  it('pushes uphill and lets go downhill', () => {
    expect(effortOn(0)).toBe(1);
    expect(effortOn(0.05)).toBeCloseTo(1.1);
    expect(effortOn(0.2)).toBeCloseTo(1.17);
    expect(effortOn(-0.03)).toBeCloseTo(0.7);
    expect(effortOn(-0.2)).toBeCloseTo(0.4);
  });

  it('knows how fast that is', () => {
    // 200 W on the flat, and up 8% where the air hardly matters: P = m g v (sin + 0.005) / 0.975
    expect(speedAt(200, 0, 75, 0.34) * 3.6).toBeCloseTo(33.0, 0);
    expect(speedAt(200, 0.08, 75, 0.34)).toBeCloseTo((200 * 0.975) / (85 * 9.81 * (Math.sin(Math.atan(0.08)) + 0.005)), 0);
    expect(speedOn(0, -0.1, me)).toBe(13.5);
    expect(speedOn(0, 0.05, me)).toBe(0.5);
  });

  it('makes parts that belong together and have the watts that were asked for', () => {
    for (const r of ROUTES) {
      for (const who of RIDERS) {
        for (const percent of [58, 70, 90]) {
          const list = paced(r, 0, r.km, percent, who);
          expect(list[0]!.from).toBe(0);
          expect(list.at(-1)!.to).toBe(r.km);
          list.forEach((p, i) => i && expect(p.from).toBeCloseTo(list[i - 1]!.to, 6));
          const total = list.reduce((a, p) => a + p.seconds, 0);
          const np = (list.reduce((a, p) => a + p.percent ** 4 * p.seconds, 0) / total) ** 0.25;
          expect(Math.abs(np - percent), `${r.id} ${who.ftp} ${percent}`).toBeLessThan(0.8);
          expect(Math.min(...list.map((p) => p.seconds)), r.id).toBeGreaterThanOrEqual(55);
          // Long climbs are cut into pieces. A rider of 110 kg with 90 W on a ramp of 16% has to be patient.
          expect(Math.max(...list.map((p) => p.seconds)), `${r.id} ${who.ftp}`).toBeLessThan(who.ftp / who.kg < 2 ? 1300 : 960);
          expect(Math.max(...list.map((p) => p.percent)) / percent).toBeLessThan(1.25);
          // The quick estimate that plans are made with is close.
          expect(Math.abs(roadSeconds(r, 0, r.km, percent, who) / total - 1), r.id).toBeLessThan(0.05);
          expect(secondsTo(list, r.km)).toBe(total);
        }
      }
    }
  });

  it('asks for less the longer the road takes', () => {
    const p = (level: Level, id: string, laps = 1) => percentFor(level, routeOf(id)!, 0, routeOf(id)!.km * laps, me);
    for (const r of ROUTES) expect(p('easy', r.id)).toBeLessThan(p('steady', r.id));
    for (const r of ROUTES) expect(p('steady', r.id)).toBeLessThan(p('hard', r.id));
    expect(p('hard', 'albis')).toBeGreaterThan(p('hard', 'huez') + 8);
    expect(p('hard', 'huez')).toBeGreaterThan(p('hard', 'thun') + 5);
    expect(p('hard', 'thun', 2)).toBeLessThan(p('hard', 'thun'));
    expect(p('race', 'thun')).toBe(70);
  });

  it('finds the place that is reached in a time, in both directions', () => {
    const km = reach(thun, 0, 3600, 70, me);
    expect(Math.abs(roadSeconds(thun, 0, km, 70, me) - 3600)).toBeLessThan(120);
    const from = reach(thun, thun.km, 3600, 70, me, true);
    expect(Math.abs(roadSeconds(thun, from, thun.km, 70, me) - 3600)).toBeLessThan(120);
    expect(reach(huez, 10, 36000, 70, me)).toBe(huez.km);
    expect(reach(thun, 0, 36000, 70, me)).toBeGreaterThan(200);
  });

  it('gives a race on its real road about the time of one with the same length and climbing', () => {
    const [event] = EVENTS;
    const plain = { ...RACES.find((r) => r.id === 'ironman')!, km: 179.2, climb: 1980 };
    const real = { ...plain, slopes: slopesOf(roadOfEvent(event!), event!.laps) };
    expect(real.slopes.reduce((a, [, m]) => a + m, 0)).toBeCloseTo(179_224, -1);
    for (const who of RIDERS) {
      const [a, b] = [rideOf(plain, who), rideOf(real, who)];
      expect(Math.abs(b.seconds / a.seconds - 1), String(who.ftp)).toBeLessThan(0.07);
    }
  });
});

describe('workouts on roads', () => {
  it('have an id that says how they are made', () => {
    expect(routeId({ route: thun, level: 'race' })).toBe('route:thun:race');
    expect(routeId({ route: thun, level: 'easy', from: 0, to: 2 * thun.km })).toBe('route:thun:easy:0-179.224');
    expect(chosenOf('route:thun:easy:0-179.224')).toMatchObject({ level: 'easy', from: 0, to: 179.224 });
    for (const bad of ['route:thun', 'route:nowhere:easy', 'route:huez:easy:0-20', 'route:thun:easy:5-5', 'route:thun:max', 'easy-spin', null]) expect(chosenOf(bad)).toBeNull();
    expect(routeWorkout('route:nowhere:easy', me)).toBeNull();
  });

  it('can all be ridden', () => {
    for (const who of RIDERS) {
      for (const r of ROUTES) {
        for (const level of ['easy', 'steady', 'hard', 'race'] as const) {
          for (const { from, to } of choices(r)) {
            const w = routeWorkout(routeId({ route: r, level, from, to }), who)!;
            const list = steps(w.text);
            const road = roadOf(w.course, list.length)!;
            expect(road.route).toBe(r);
            const legs = road.legs.filter((l) => l !== null);
            expect(legs[0]![0]).toBeCloseTo(from, 2);
            expect(legs.at(-1)![1]).toBeCloseTo(to, 2);
            // Warm-up and cool-down are beside the road.
            expect([road.legs[0], road.legs.at(-1)]).toEqual([null, null]);
            expect(planStats(list, who.ftp).intensity, w.id).toBeLessThan(1);
          }
        }
      }
    }
  });

  it('start with the course of the race, one lap of it', () => {
    const list = roads(me);
    expect(list).toHaveLength(ROUTES.length);
    expect(list[0]!.name).toBe('Ironman Thun, 1 lap');
    expect(list[0]!.course!.legs.findLast((l) => l)![1]).toBeCloseTo(thun.km, 2);
    const minutes = list.slice(1).map((w) => steps(w.text).at(-1)!.end);
    expect([...minutes].sort((a, b) => a - b)).toEqual(minutes);
  });

  it('are named after what is ridden', () => {
    expect(nameOf(thun, 0, 2 * thun.km)).toBe('Ironman Thun, 2 laps');
    expect(nameOf(thun, 41.4, 70.3)).toBe('Ironman Thun, Riggisberg');
    expect(nameOf(thun, 12.2, 60.4)).toBe('Ironman Thun, km\u00a012–60');
    expect(nameOf(huez, 0, huez.km)).toBe('Alpe d’Huez');
    expect(nameOf(routeOf('greifensee')!, 0, 3 * routeOf('greifensee')!.km)).toBe('Greifensee, 3 laps');
    expect([slopeName(huez, [0.6, 1.6]), slopeName(thun, [0, 2]), slopeName(thun, [67.2, 69.8])]).toEqual(['Up 11%', 'Flat', 'Down 6%']);
  });

  it('say where the climbs begin, and when to drink', () => {
    const { text } = roadRide({ route: thun, level: 'race', from: 0, to: thun.km }, me);
    for (const c of thun.climbs) expect(text).toContain(`"Climb to ${c.name}"`);
    expect(text.match(/"Drink"/g)!.length).toBeGreaterThanOrEqual(5);
    expect(roadRide({ route: routeOf('albis')!, level: 'hard', from: 0, to: 4.72 }, me).text).not.toContain('Drink');
  });

  it('last as long as the plan has time', () => {
    for (const who of RIDERS) {
      for (const minutes of [45, 60, 95, 150, 270, 330]) {
        for (const back of [false, true]) {
          const r = stretchRide(thun, who, { km: back ? thun.km : 0, back, percent: 66, minutes });
          const list = steps(r.text);
          expect(list.at(-1)!.end, `${who.ftp} ${minutes} ${back}`).toBe(minutes * 60);
          expect(roadOf(r.course, list.length)).not.toBeNull();
          const [from, to] = [r.pieces[0]!.from, r.pieces.at(-1)!.to];
          expect(from).toBeGreaterThanOrEqual(0);
          if (back) expect((to / thun.km) % 1).toBeCloseTo(0, 6);
          else expect(from).toBe(0);
        }
      }
    }
  });

  it('put intervals on the climbs, each up to the top', () => {
    const text = '10m 45-75%\n3x 12m 90% @90, 4m 50%\n5m 55-40%';
    const course = onClimbs(text, thun, me)!;
    expect(course.legs.map((l) => l && l[1])).toEqual([null, 6.3, null, 49.8, null, 62.2, null, null]);
    for (const l of course.legs) if (l) expect(roadSeconds(thun, l[0], l[1], 90 / effortOn(slopeOf(thun, l[0], l[1])), me)).toBeGreaterThan(560);
    expect(course.timed).toBe(true);
    // Too short to be a climb.
    expect(onClimbs('10m 45-75%\n5x 3m 115%, 3m 50%', thun, me)).toBeUndefined();
    // More of them than climbs: the same ones again.
    expect(new Set(onClimbs('5x 8m 100%, 4m 50%', thun, me)!.legs.flatMap((l) => (l ? [l[1]] : []))).size).toBe(3);
  });
});

describe('riding on a road', () => {
  const w = routeWorkout('route:albis:steady', me)!;
  const list = steps(w.text);
  const road = roadOf(w.course, list.length)!;

  function ride(bias: number, watts: (target: number) => number, erg = true) {
    let ms = 0;
    const engine: RideEngine = new RideEngine({
      segments: list,
      ftp: me.ftp,
      now: () => ms,
      hasTrainer: () => true,
      autoPause: () => true,
      rate: (s, position, now, planned) => {
        const leg = road.legs[s.index];
        if (!leg) return 1;
        const slope = slopeAt(road.route, leg[0] + ((leg[1] - leg[0]) * (position - s.start)) / s.duration);
        return speedOn(now, slope, me) / speedOn(planned, slope, me);
      },
      setLoad: () => {},
    });
    engine.start();
    engine.reading({ power: 100, cadence: 80 });
    engine.tick();
    engine.setBias(bias);
    engine.setErg(erg);
    for (let i = 0; i < 4 * 3600 * 2 && !engine.complete.value; i++) {
      ms += 250;
      if (i % 4 === 0) engine.reading({ power: Math.round(watts(((engine.target.value ?? 0) * 100) / bias)), cadence: 80 });
      engine.tick();
    }
    return engine;
  }

  it('takes exactly as long as planned at full intensity', () => {
    const e = ride(100, (t) => t);
    expect(e.complete.value).toBe(true);
    expect(e.ridden.value).toBeCloseTo(e.total, 0);
    expect(e.laps).toHaveLength(list.length);
  });

  it('takes longer with less power, and all the longer uphill', () => {
    const e = ride(80, (t) => t * 0.8);
    const parts = e.laps.map((l) => (l.end - l.start) / list[l.segment!]!.duration);
    // Warm-up and cool-down are done when the time is up.
    expect(parts[0]).toBeCloseTo(1, 1);
    expect(parts.at(-1)).toBeCloseTo(1, 1);
    for (const p of parts.slice(1, -1)) (expect(p).toBeGreaterThan(1.17), expect(p).toBeLessThan(1.27));
    expect(e.streams.power).toHaveLength(Math.floor(e.ridden.value));
  });

  it('follows the real watts when the trainer lets go', () => {
    const fast = ride(100, (t) => t * 1.2, false);
    const slow = ride(100, (t) => t * 0.8, false);
    expect(fast.ridden.value).toBeLessThan(fast.total * 0.92);
    expect(slow.ridden.value).toBeGreaterThan(slow.total * 1.1);
  });

  it('writes down which part of the road was ridden', () => {
    const e = ride(100, (t) => t);
    const laps = summarizeLaps(e.laps, list, e.streams, me.ftp, [], w.course);
    expect(laps[0]!.road).toBeUndefined();
    const ridden = laps.filter((l) => l.road);
    expect(ridden[0]!.road![0]).toBeCloseTo(0, 2);
    expect(ridden.at(-1)!.road![1]).toBeCloseTo(4.72, 1);
    expect(ridden[0]!.name).toMatch(/^Up \d+%$/);
    const metres = speedsOf(laps, e.streams.power, me.kg);
    const on = ridden.reduce((a, l) => a + metres.slice(l.start, l.end).reduce((x, y) => x + y, 0), 0);
    expect(on).toBeCloseTo(4720, -2);
  });

  it('knows how far it was when the rider stops early or skips', () => {
    let ms = 0;
    const engine = new RideEngine({ segments: list, ftp: me.ftp, now: () => ms, hasTrainer: () => true, autoPause: () => true, rate: () => 1, setLoad: () => {} });
    engine.start();
    engine.reading({ power: 100, cadence: 80 });
    engine.tick();
    engine.skip();
    const half = list[1]!.duration / 2;
    for (let i = 0; i < half * 4; i++) (ms += 250), i % 4 || engine.reading({ power: 180, cadence: 80 }), engine.tick();
    const laps = summarizeLaps(engine.snapshot().laps, list, engine.streams, me.ftp, [], w.course);
    const leg = road.legs[1]!;
    expect(laps.at(-1)!.road![1]).toBeCloseTo((leg[0] + leg[1]) / 2, 2);
    // Back after an interruption, it goes on from there.
    const again = new RideEngine({ segments: list, ftp: me.ftp, now: () => ms, hasTrainer: () => true, autoPause: () => true, rate: () => 1, setLoad: () => {} });
    again.restore(engine.snapshot(), 60_000);
    expect(summarizeLaps(again.snapshot().laps, list, again.streams, me.ftp, [], w.course).at(-1)!.road).toEqual(laps.at(-1)!.road);
  });
});

describe('a plan for a race with a known road', () => {
  const input = { goal: 'ironman', date: '2027-07-04', course: { route: 'thun', who: me } } as unknown as PlanInput;
  const goal = goalOf(input);

  it('knows the day', () => {
    expect(nextEvent('ironman', '2026-12-30')).toMatchObject({ date: '2027-07-04', route: 'thun', laps: 2 });
    expect(nextEvent('ironman', '2027-07-04')).toBeUndefined();
    expect(nextEvent('half', '2026-12-30')).toBeUndefined();
    // A Sunday.
    expect(new Date('2027-07-04T12:00:00Z').getUTCDay()).toBe(0);
  });

  it('rides the long rides on it, and elsewhere now and then in the first weeks', () => {
    const base = [0, 1, 2, 3, 4, 5].map((turn) => longRide(120, 'base', goal, 'steady', turn));
    expect(base.map((r) => r.course!.route)).toEqual(['thun', 'thunersee', 'thun', 'emmental', 'thun', 'zurichsee']);
    for (const phase of ['build', 'peak', 'taper'] as const) for (const turn of [0, 1, 2, 3]) expect(longRide(240, phase, goal, 'steady', turn).course!.route).toBe('thun');
    // From the start of the race and towards its end in turns, so that every climb gets ridden.
    const seen = new Set([0, 1].flatMap((turn) => climbsIn(thun, ...(ends(longRide(180, 'build', goal, 'steady', turn).course!.legs))).map((c) => c.name)));
    expect(seen).toEqual(new Set(thun.climbs.map((c) => c.name)));
  });

  const ends = (legs: ([number, number] | null)[]): [number, number] => [legs.find((l) => l)![0], legs.findLast((l) => l)![1]];

  it('gets closer to the race, never beyond it', () => {
    for (const style of ['steady', 'polarized', 'compact'] as const) {
      const of = (phase: 'base' | 'build' | 'peak') => {
        const r = longRide(240, phase, goal, style, 0);
        return planStats(steps(r.text!), me.ftp).intensity;
      };
      expect(of('base')).toBeLessThan(of('build'));
      expect(of('build')).toBeLessThan(of('peak'));
      expect(of('peak')).toBeLessThan(0.7);
    }
  });

  it('keeps its intervals and lays them onto the climbs', () => {
    const plain = hardRide({ family: 'sweetspot', level: 3, most: 90, goal: { race: goal.race } });
    const here = hardRide({ family: 'sweetspot', level: 3, most: 90, goal });
    expect({ ...here, course: undefined }).toEqual({ ...plain, course: undefined });
    expect(here.course!.legs.filter((l) => l).map((l) => l![1])).toEqual([49.8, 62.2]);
    expect(hardRide({ family: 'vo2', level: 3, most: 90, goal }).course).toBeUndefined();
    const race = hardRide({ family: 'race', level: 1, most: 75, goal });
    expect(race.minutes).toBeLessThanOrEqual(75);
    expect(race.course!.timed).toBeUndefined();
    expect(race.name).toMatch(/^Ironman Thun, /);
  });

  it('notices when the watts were turned down, although the road was ridden to its end', () => {
    const planned = hardRide({ family: 'race', level: 2, most: 90, goal });
    const list = steps(planned.text!);
    /** Laps as the ride writes them down: with fewer watts a part of the road takes longer. */
    const ridden = (share: number, until = Infinity) =>
      planned.course!.legs.flatMap((leg, i) => {
        const seg = list[i]!;
        if (!leg || seg.start >= until) return [];
        const watts = Math.round((share * (seg.load as { from: number }).from * me.ftp) / 100);
        return [{ name: '', zone: (seg.load as { from: number }).from >= 76 ? 3 : 2, start: 0, end: Math.round(seg.duration / share), target: watts, power: watts, cadence: 85, heart: null, road: leg }];
      });
    const judged = (share: number, until?: number) => {
      const ride = { ftp: me.ftp, laps: ridden(share, until), course: planned.course! };
      return judgeSession(planned.effort, { ...workDone(ride, planned.text!), gaveWay: 0, ftp: 0, effort: planned.effort }).outcome;
    };
    expect(judged(1)).toBe('right');
    expect(judged(0.93)).toBe('hard');
    expect(judged(0.8)).toBe('failed');
    // Ended early with all the watts, and no harder than planned: something came up.
    expect(judged(1, list.at(-1)!.end * 0.55)).toBe('short');
  });
});

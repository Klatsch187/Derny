import type { Line, Load, Node, Program, Range, Segment, Step } from './types';

/**
 * The workout language. One step per line:
 *
 *   10m 45-70%                 a ramp, in percent of FTP
 *   5x 3m 105%, 2m 55%         five rounds of work and rest
 *   3x (8x (30s 120%, 30s 50%), 4m 50%)   sets of repeats
 *   90s 200w                   absolute watts
 *   20m z2 @90 "Stay loose"    a zone, a cadence target and a message
 *   5m free                    no power target
 *   # anything after a hash is a comment
 */

export class WorkoutSyntaxError extends Error {
  constructor(
    message: string,
    readonly line: number, // 1-based
  ) {
    super(message);
    this.name = 'WorkoutSyntaxError';
  }
}

/** Mid-zone targets for the `z1`–`z6` shorthand. */
export const ZONE_TARGET = [50, 65, 82, 98, 112, 130] as const;

const LIMITS = { stepSeconds: 6 * 3600, totalSeconds: 12 * 3600, segments: 2000, percent: 400, watts: 2500, repeat: 200 };

class Cursor {
  pos = 0;
  constructor(readonly s: string) {}
  skip() {
    while (this.pos < this.s.length && /\s/.test(this.s[this.pos]!)) this.pos++;
  }
  take(re: RegExp): RegExpMatchArray | null {
    this.skip();
    const m = this.s.slice(this.pos).match(re);
    if (m) this.pos += m[0].length;
    return m;
  }
  peek(re: RegExp): boolean {
    this.skip();
    return re.test(this.s.slice(this.pos));
  }
  get done() {
    this.skip();
    return this.pos >= this.s.length;
  }
  get rest() {
    return this.s.slice(this.pos).trim();
  }
}

const REPEAT = /^(\d+)\s*[x×*]\s*/i;
const CLOCK = /^(\d+):(\d{2})(?::(\d{2}))?(?!\d)/;
const UNIT = '(?:hours?|hrs?|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)';
const SPELLED = new RegExp(`^(?:\\d+(?:[.,]\\d+)?\\s*${UNIT}(?![a-z])\\s*)+`, 'i');
const SPELLED_PART = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(${UNIT})`, 'gi');
const COMPACT = /^(\d+)h(\d+)(?!\d|\s*[a-z%])/i; // 1h30
const POWER = /^(\d+(?:[.,]\d+)?)\s*(%|w(?:atts?)?)?\s*(?:(?:-|–|to|>)\s*(\d+(?:[.,]\d+)?)\s*)?(%|w(?:atts?)?)(?![a-z])/i;
const ZONE = /^z([1-6])(?!\d)/i;
const FREE = /^free(?:\s*ride)?(?![a-z])/i;
const CADENCE_AT = /^@\s*(\d{2,3})(?:\s*(?:-|–)\s*(\d{2,3}))?\s*(?:rpm)?(?![a-z\d%])/i;
const CADENCE_RPM = /^(\d{2,3})(?:\s*(?:-|–)\s*(\d{2,3}))?\s*rpm(?![a-z])/i;
const NOTE = /^["“”]([^"“”]*)["“”]/;

const num = (s: string) => Number(s.replace(',', '.'));

function readDuration(c: Cursor): number | null {
  let m = c.take(CLOCK);
  if (m) return m[3] === undefined ? +m[1]! * 60 + +m[2]! : +m[1]! * 3600 + +m[2]! * 60 + +m[3]!;
  m = c.take(COMPACT);
  if (m) return +m[1]! * 3600 + +m[2]! * 60;
  m = c.take(SPELLED);
  if (!m) return null;
  let total = 0;
  for (const part of m[0].matchAll(SPELLED_PART)) {
    const unit = part[2]!.toLowerCase()[0];
    total += num(part[1]!) * (unit === 'h' ? 3600 : unit === 'm' ? 60 : 1);
  }
  return Math.round(total);
}

function readLoad(c: Cursor): Load | null {
  if (c.take(FREE)) return { unit: 'free' };
  let m = c.take(ZONE);
  if (m) {
    const p = ZONE_TARGET[+m[1]! - 1]!;
    return { unit: 'ftp', from: p, to: p };
  }
  m = c.take(POWER);
  if (!m) return null;
  const from = num(m[1]!);
  const to = m[3] === undefined ? from : num(m[3]);
  return { unit: m[4] === '%' ? 'ftp' : 'watt', from, to };
}

function readCadence(c: Cursor): Range | null {
  const m = c.take(CADENCE_AT) ?? c.take(CADENCE_RPM);
  if (!m) return null;
  const from = +m[1]!;
  return { from, to: m[2] === undefined ? from : +m[2] };
}

const clip = (s: string) => (s.length > 28 ? `${s.slice(0, 27)}…` : s);

function readStep(c: Cursor, line: number): Step {
  const before = c.rest;
  const duration = readDuration(c);
  if (duration === null) {
    throw new WorkoutSyntaxError(`I can't read “${clip(before)}”. Start with a duration, like 3m, 90s or 1:30.`, line);
  }
  if (duration <= 0) throw new WorkoutSyntaxError('A step needs to be longer than zero seconds.', line);
  if (duration > LIMITS.stepSeconds) throw new WorkoutSyntaxError('A step can be at most 6 hours long.', line);

  const load = readLoad(c);
  if (!load) {
    const got = c.rest.split(',')[0]!.trim();
    throw new WorkoutSyntaxError(
      got
        ? `I can't read the power “${clip(got)}”. Use 85%, 200w, 50-75%, z2 or free.`
        : 'This step has no power. Add 85%, 200w, 50-75%, z2 or free.',
      line,
    );
  }
  if (load.unit !== 'free') {
    const top = Math.max(load.from, load.to);
    if (load.unit === 'ftp' && top > LIMITS.percent) throw new WorkoutSyntaxError(`${top}% is more than ${LIMITS.percent}% of FTP.`, line);
    if (load.unit === 'watt' && top > LIMITS.watts) throw new WorkoutSyntaxError(`${top} W is more than the trainer can hold.`, line);
  }

  const step: Step = { kind: 'step', duration, load };
  for (;;) {
    const cadence = readCadence(c);
    if (cadence) {
      step.cadence = cadence;
      continue;
    }
    const note = c.take(NOTE);
    if (note) {
      if (note[1]!.trim()) step.note = note[1]!.trim();
      continue;
    }
    return step;
  }
}

function readSeq(c: Cursor, line: number, depth: number): Node[] {
  if (depth > 4) throw new WorkoutSyntaxError('Repeats can be nested four levels deep at most.', line);
  const items: Node[] = [];
  for (;;) {
    const rep = c.take(REPEAT);
    if (rep) {
      const count = +rep[1]!;
      if (count < 1 || count > LIMITS.repeat) throw new WorkoutSyntaxError(`Repeat between 1 and ${LIMITS.repeat} times.`, line);
      if (c.take(/^\(/)) {
        const inner = readSeq(c, line, depth + 1);
        if (!c.take(/^\)/)) throw new WorkoutSyntaxError('A closing bracket is missing.', line);
        items.push({ kind: 'repeat', count, items: inner });
      } else {
        // Without brackets, the repeat covers everything up to the end of the line or group.
        items.push({ kind: 'repeat', count, items: readSeq(c, line, depth + 1) });
        return items;
      }
    } else if (c.take(/^\(/)) {
      items.push(...readSeq(c, line, depth + 1));
      if (!c.take(/^\)/)) throw new WorkoutSyntaxError('A closing bracket is missing.', line);
    } else {
      items.push(readStep(c, line));
    }
    if (!c.take(/^[,;+]/)) return items;
    if (c.done || c.peek(/^\)/)) return items; // tolerate a trailing comma
  }
}

/** Splits off a trailing `# comment`, ignoring hashes inside quotes. */
function splitComment(raw: string): [string, string | undefined] {
  let quoted = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (ch === '"' || ch === '“' || ch === '”') quoted = !quoted;
    if (ch === '#' && !quoted) return [raw.slice(0, i), raw.slice(i + 1).trim()];
  }
  return [raw, undefined];
}

export function parseLine(raw: string, lineNumber: number): Line {
  const [body, comment] = splitComment(raw);
  if (!body.trim()) return comment === undefined ? { kind: 'blank' } : { kind: 'comment', text: comment };
  const c = new Cursor(body);
  const items = readSeq(c, lineNumber, 0);
  if (!c.done) {
    throw new WorkoutSyntaxError(`I can't read “${clip(c.rest)}”. Separate steps with a comma.`, lineNumber);
  }
  return comment ? { kind: 'seq', items, comment } : { kind: 'seq', items };
}

export function parseProgram(text: string): Program {
  return { lines: text.split(/\r?\n/).map((raw, i) => parseLine(raw, i + 1)) };
}

/** Unrolls repeats into a flat timeline. */
export function expand(program: Program): Segment[] {
  const out: Segment[] = [];
  let t = 0;
  const walk = (items: Node[], line: number, ctx: { rep?: number; reps?: number; set?: number; sets?: number }) => {
    for (const item of items) {
      if (item.kind === 'repeat') {
        for (let r = 1; r <= item.count; r++) {
          walk(item.items, line, { rep: r, reps: item.count, set: ctx.rep, sets: ctx.reps });
        }
        continue;
      }
      if (out.length >= LIMITS.segments) throw new WorkoutSyntaxError(`This workout has more than ${LIMITS.segments} steps.`, line);
      const seg: Segment = {
        index: out.length,
        start: t,
        end: t + item.duration,
        duration: item.duration,
        load: item.load,
        step: item,
        line,
      };
      if (item.cadence) seg.cadence = item.cadence;
      if (item.note) seg.note = item.note;
      if (ctx.reps && ctx.reps > 1) {
        seg.rep = ctx.rep;
        seg.reps = ctx.reps;
      }
      if (ctx.sets && ctx.sets > 1) {
        seg.set = ctx.set;
        seg.sets = ctx.sets;
      }
      out.push(seg);
      t += item.duration;
      if (t > LIMITS.totalSeconds) throw new WorkoutSyntaxError('This workout is longer than 12 hours.', line);
    }
  };
  program.lines.forEach((l, i) => {
    if (l.kind === 'seq') walk(l.items, i + 1, {});
  });
  return out;
}

export interface ParseResult {
  program: Program | null;
  segments: Segment[];
  error: WorkoutSyntaxError | null;
}

/** Never throws; for live editing. */
export function tryParse(text: string): ParseResult {
  try {
    const program = parseProgram(text);
    const segments = expand(program);
    if (!segments.length) {
      return { program, segments, error: new WorkoutSyntaxError('Add a first step, like 10m 50%.', 1) };
    }
    return { program, segments, error: null };
  } catch (e) {
    if (e instanceof WorkoutSyntaxError) return { program: null, segments: [], error: e };
    throw e;
  }
}

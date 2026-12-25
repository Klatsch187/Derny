import { foldedText } from './fold';
import { seqText } from './format';
import { expand, parseProgram } from './parse';
import type { Load, Node, Step } from './types';

export interface ImportedWorkout {
  name: string;
  description: string;
  text: string;
}

const steady = (pct: number): Load => ({ unit: 'ftp', from: pct, to: pct });
const ramp = (from: number, to: number): Load => ({ unit: 'ftp', from, to });
const step = (duration: number, load: Load, extra: Partial<Step> = {}): Step => ({ kind: 'step', duration: Math.max(1, Math.round(duration)), load, ...extra });

/* ---------- Zwift .zwo ---------- */

export function importZwo(xml: string): ImportedWorkout {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.getElementsByTagName('workout')[0];
  if (!root) throw new Error('This file has no workout in it.');

  const textOf = (tag: string) => doc.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '';
  const nodes: Node[] = [];

  for (const el of Array.from(root.childNodes).filter((n): n is Element => n.nodeType === 1)) {
    // Attribute names vary in case between tools.
    const attr = (name: string): number | null => {
      for (const a of Array.from(el.attributes)) {
        if (a.name.toLowerCase() === name.toLowerCase()) {
          const v = parseFloat(a.value);
          return Number.isFinite(v) ? v : null;
        }
      }
      return null;
    };
    // Zwift writes fractions of FTP; values above 7 are watts that some tools write by mistake.
    const pct = (v: number | null, fallback: number) => Math.round((v ?? fallback) * 1000) / 10;
    const duration = attr('Duration') ?? 0;
    const cadence = attr('Cadence');
    const extra: Partial<Step> = {};
    if (cadence) extra.cadence = { from: Math.round(cadence), to: Math.round(cadence) };
    const message = Array.from(el.getElementsByTagName('*'))
      .filter((n) => n.tagName.toLowerCase() === 'textevent')
      .map((n) => n.getAttribute('message') ?? '')
      .find((m) => m.trim());
    if (message) extra.note = message.replace(/["“”]/g, "'").trim();

    const low = attr('PowerLow');
    const high = attr('PowerHigh');
    switch (el.tagName.toLowerCase()) {
      case 'warmup': {
        const a = pct(low, 0.4);
        const b = pct(high, 0.7);
        nodes.push(step(duration, ramp(Math.min(a, b), Math.max(a, b)), extra));
        break;
      }
      case 'cooldown': {
        const a = pct(low, 0.7);
        const b = pct(high, 0.4);
        nodes.push(step(duration, ramp(Math.max(a, b), Math.min(a, b)), extra));
        break;
      }
      case 'ramp':
        nodes.push(step(duration, ramp(pct(low, 0.5), pct(high, 0.75)), extra));
        break;
      case 'steadystate': {
        const p = attr('Power') ?? (low !== null && high !== null ? (low + high) / 2 : (low ?? high));
        nodes.push(step(duration, steady(pct(p, 0.6)), extra));
        break;
      }
      case 'intervalst': {
        const on = attr('OnPower') ?? attr('PowerOnHigh') ?? attr('PowerOnLow');
        const off = attr('OffPower') ?? attr('PowerOffLow') ?? attr('PowerOffHigh');
        const rest: Partial<Step> = {};
        const restCadence = attr('CadenceResting');
        if (restCadence) rest.cadence = { from: Math.round(restCadence), to: Math.round(restCadence) };
        nodes.push({
          kind: 'repeat',
          count: Math.max(1, Math.round(attr('Repeat') ?? 1)),
          items: [step(attr('OnDuration') ?? 60, steady(pct(on, 1)), extra), step(attr('OffDuration') ?? 60, steady(pct(off, 0.5)), rest)],
        });
        break;
      }
      case 'freeride':
      case 'maxeffort':
        nodes.push(step(duration, { unit: 'free' }, extra));
        break;
      default:
        break; // text events between steps and anything newer
    }
  }
  if (!nodes.length) throw new Error('This file has no steps in it.');
  return {
    name: textOf('name') || 'Imported workout',
    description: textOf('description'),
    text: nodes.map((n) => seqText([n])).join('\n'),
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function exportZwo(name: string, description: string, text: string, ftp: number): string {
  const segments = expand(parseProgram(text));
  const frac = (load: Exclude<Load, { unit: 'free' }>, v: number) => (load.unit === 'ftp' ? v / 100 : v / ftp).toFixed(3);
  const body = segments.map((s, i) => {
    const cadence = s.cadence ? ` Cadence="${Math.round((s.cadence.from + s.cadence.to) / 2)}"` : '';
    const inner = s.note ? `>\n      <textevent timeoffset="0" message="${esc(s.note)}"/>\n    </` : null;
    const el = (tag: string, attrs: string) => `    <${tag} Duration="${s.duration}"${attrs}${cadence}${inner ? `${inner}${tag}>` : '/>'}`;
    if (s.load.unit === 'free') return el('FreeRide', ' FlatRoad="1"');
    const { from, to } = s.load;
    if (from === to) return el('SteadyState', ` Power="${frac(s.load, from)}"`);
    const tag = i === 0 && to > from ? 'Warmup' : i === segments.length - 1 && to < from ? 'Cooldown' : 'Ramp';
    return el(tag, ` PowerLow="${frac(s.load, from)}" PowerHigh="${frac(s.load, to)}"`);
  });
  return `<workout_file>
  <author>Derny</author>
  <name>${esc(name)}</name>
  <description>${esc(description)}</description>
  <sportType>bike</sportType>
  <tags/>
  <workout>
${body.join('\n')}
  </workout>
</workout_file>
`;
}

/* ---------- .erg and .mrc ---------- */

export function importErg(source: string, fileName = ''): ImportedWorkout {
  const section = (name: string) => {
    const m = source.match(new RegExp(`\\[${name}\\]([\\s\\S]*?)\\[END ${name}\\]`, 'i'));
    return m ? m[1]! : null;
  };
  const header = section('COURSE HEADER') ?? '';
  const data = section('COURSE DATA');
  if (data === null) throw new Error('This file has no course data in it.');

  const percent = /MINUTES\s+PERCENT/i.test(header) || (/\.mrc$/i.test(fileName) && !/MINUTES\s+WATTS/i.test(header));
  const unit = percent ? 'ftp' : 'watt';
  const points = data
    .split(/\r?\n/)
    .map((l) => l.trim().split(/[\s,;]+/).map(Number))
    .filter((p) => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])) as [number, number][];

  const steps: Step[] = [];
  for (let i = 1; i < points.length; i++) {
    const [t0, p0] = points[i - 1]!;
    const [t1, p1] = points[i]!;
    const duration = Math.round(t1 * 60) - Math.round(t0 * 60);
    if (duration <= 0) continue;
    const from = Math.round(p0 * 10) / 10;
    const to = Math.round(p1 * 10) / 10;
    const prev = steps.at(-1);
    // Merge split steady blocks.
    if (prev && prev.load.unit === unit && prev.load.from === prev.load.to && prev.load.to === from && from === to) {
      prev.duration += duration;
      continue;
    }
    steps.push(step(duration, { unit, from, to }));
  }
  if (!steps.length) throw new Error('This file has no steps in it.');

  const field = (name: string) => header.match(new RegExp(`${name}\\s*=\\s*(.+)`, 'i'))?.[1]?.trim() ?? '';
  const fromFile = (field('FILE NAME') || fileName).replace(/\.(erg|mrc)$/i, '');
  return { name: fromFile || 'Imported workout', description: field('DESCRIPTION'), text: foldedText(steps) };
}

/* ---------- plain text and dispatch ---------- */

/** A `.txt` workout: a leading `# Title` becomes the name. */
function importText(source: string, fileName: string): ImportedWorkout {
  const lines = source.replace(/\r/g, '').split('\n');
  const title = lines[0]?.match(/^#\s*(.+)$/)?.[1]?.trim();
  const text = (title ? lines.slice(1) : lines).join('\n').trim();
  expand(parseProgram(text)); // throws with a line number if it isn't a workout
  return { name: title || fileName.replace(/\.\w+$/, '') || 'Imported workout', description: '', text };
}

export function importFile(fileName: string, content: string): ImportedWorkout {
  if (/\.(zwo|xml)$/i.test(fileName) || /<workout_file/i.test(content)) return importZwo(content);
  if (/\.(erg|mrc)$/i.test(fileName) || /\[COURSE DATA\]/i.test(content)) return importErg(content, fileName);
  return importText(content, fileName);
}

/* ---------- plain-language description ---------- */

/** 180 → "3 min", 90 → "1 min 30 s" */
export function spokenDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean).join(' ') || '0 s';
}

/** "3 min at 105%", "10 min from 45 to 70%" */
export function describeStep(s: Step): string {
  const time = spokenDuration(s.duration);
  if (s.load.unit === 'free') return `${time} free ride`;
  const unit = s.load.unit === 'ftp' ? '%' : ' W';
  const n = (v: number) => String(Math.round(v * 10) / 10);
  return s.load.from === s.load.to ? `${time} at ${n(s.load.from)}${unit}` : `${time} from ${n(s.load.from)} to ${n(s.load.to)}${unit}`;
}

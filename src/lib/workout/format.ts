import type { Line, Load, Node, Program, Range, Step } from './types';

/** 4500 → "1h15m", 90 → "1m30s" */
export function durationText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h ? `${h}h` : ''}${m ? `${m}m` : ''}${r ? `${r}s` : ''}` || '0s';
}

const trim = (n: number) => String(Math.round(n * 10) / 10);

export function loadText(load: Load): string {
  if (load.unit === 'free') return 'free';
  const unit = load.unit === 'ftp' ? '%' : 'w';
  return load.from === load.to ? `${trim(load.from)}${unit}` : `${trim(load.from)}-${trim(load.to)}${unit}`;
}

const cadenceText = (r: Range) => (r.from === r.to ? `@${r.from}` : `@${r.from}-${r.to}`);

export function stepText(step: Step): string {
  let out = `${durationText(step.duration)} ${loadText(step.load)}`;
  if (step.cadence) out += ` ${cadenceText(step.cadence)}`;
  if (step.note) out += ` "${step.note.replace(/["“”]/g, "'")}"`;
  return out;
}

export function seqText(items: Node[]): string {
  const only = items.length === 1 ? items[0]! : null;
  if (only?.kind === 'repeat' && only.items.every((i) => i.kind === 'step')) {
    return `${only.count}x ${only.items.map((i) => stepText(i as Step)).join(', ')}`;
  }
  return items.map((i) => (i.kind === 'step' ? stepText(i) : `${i.count}x (${seqText(i.items)})`)).join(', ');
}

export function lineText(line: Line): string {
  if (line.kind === 'blank') return '';
  if (line.kind === 'comment') return `# ${line.text}`;
  return line.comment ? `${seqText(line.items)}  # ${line.comment}` : seqText(line.items);
}

export const programText = (p: Program) => p.lines.map(lineText).join('\n');

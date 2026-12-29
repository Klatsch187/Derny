/** A piece of road in one colour. */
export interface Run {
  from: number;
  to: number;
  zone: number;
}

/** Neighbours of the same colour are one piece. Drawn one by one, there would be hairlines between them. */
export function runsOf(parts: Run[]): Run[] {
  const out: Run[] = [];
  for (const { from, to, zone } of parts) {
    const last = out.at(-1);
    if (last && last.zone === zone && Math.abs(last.to - from) < 0.002) last.to = to;
    else out.push({ from, to, zone });
  }
  return out;
}

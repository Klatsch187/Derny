import type { Line, Node, Program, Step } from './types';

/**
 * Structural edits on a program. Every function returns a new program; steps are found by identity,
 * so the segment a rider taps on (segment.step) can be edited directly.
 */

function mapItems(items: Node[], target: Node, fn: (n: Node) => Node[]): Node[] {
  return items.flatMap((n) => {
    if (n === target) return fn(n);
    if (n.kind === 'repeat') {
      const inner = mapItems(n.items, target, fn);
      return inner.length ? [{ ...n, items: inner }] : [];
    }
    return [n];
  });
}

function mapProgram(p: Program, target: Node, fn: (n: Node) => Node[]): Program {
  return {
    lines: p.lines.flatMap((l): Line[] => {
      if (l.kind !== 'seq') return [l];
      const items = mapItems(l.items, target, fn);
      return items.length ? [{ ...l, items }] : [];
    }),
  };
}

export const replaceNode = (p: Program, target: Node, next: Node) => mapProgram(p, target, () => [next]);
export const removeNode = (p: Program, target: Node) => mapProgram(p, target, () => []);

export function duplicateStep(p: Program, target: Step): Program {
  return mapProgram(p, target, (n) => [n, { ...(n as Step), load: { ...(n as Step).load } as Step['load'] }]);
}

/** The innermost repeat that contains `target`, if any. */
export function enclosingRepeat(p: Program, target: Node): Extract<Node, { kind: 'repeat' }> | null {
  const search = (items: Node[], parent: Extract<Node, { kind: 'repeat' }> | null): Extract<Node, { kind: 'repeat' }> | null | undefined => {
    for (const n of items) {
      if (n === target) return parent;
      if (n.kind === 'repeat') {
        const hit = search(n.items, n);
        if (hit !== undefined) return hit;
      }
    }
    return undefined;
  };
  for (const l of p.lines) {
    if (l.kind !== 'seq') continue;
    const hit = search(l.items, null);
    if (hit !== undefined) return hit;
  }
  return null;
}

/** Moves a step one place earlier or later within its line, or across lines at the edges. */
export function moveNode(p: Program, target: Node, delta: -1 | 1): Program {
  const lines = p.lines.map((l) => (l.kind === 'seq' ? { ...l, items: cloneItems(l.items) } : l));
  const find = (src: Node[], dst: Node[]): { list: Node[]; i: number } | null => {
    for (let i = 0; i < src.length; i++) {
      if (src[i] === target) return { list: dst, i };
      const s = src[i]!;
      const d = dst[i]!;
      if (s.kind === 'repeat' && d.kind === 'repeat') {
        const hit = find(s.items, d.items);
        if (hit) return hit;
      }
    }
    return null;
  };
  for (let li = 0; li < p.lines.length; li++) {
    const src = p.lines[li]!;
    const dst = lines[li]!;
    if (src.kind !== 'seq' || dst.kind !== 'seq') continue;
    const hit = find(src.items, dst.items);
    if (!hit) continue;
    const j = hit.i + delta;
    if (j >= 0 && j < hit.list.length) {
      [hit.list[hit.i], hit.list[j]] = [hit.list[j]!, hit.list[hit.i]!];
      return { lines };
    }
    if (hit.list !== dst.items || dst.items.length !== 1) return p; // at the edge of a group
    let lj = li + delta;
    while (lj >= 0 && lj < lines.length && lines[lj]!.kind !== 'seq') lj += delta;
    if (lj < 0 || lj >= lines.length) return p;
    [lines[li], lines[lj]] = [lines[lj]!, lines[li]!];
    return { lines };
  }
  return p;
}

// Containers are copied so they can be reordered; steps keep their identity.
function cloneItems(items: Node[]): Node[] {
  return items.map((n) => (n.kind === 'repeat' ? { ...n, items: cloneItems(n.items) } : n));
}

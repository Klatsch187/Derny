import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { findWorkout, profile, saveWorkout } from '../../lib/store/state';
import { duplicateStep, enclosingRepeat, moveNode, removeNode, replaceNode } from '../../lib/workout/edit';
import { spokenDuration } from '../../lib/workout/files';
import { programText } from '../../lib/workout/format';
import { tryParse, type ParseResult } from '../../lib/workout/parse';
import { planStats, segmentZone } from '../../lib/workout/plan';
import type { Load, Program, Segment, Step } from '../../lib/workout/types';
import { HoldButton } from '../components/HoldButton';
import { Profile } from '../components/Profile';
import { clock } from '../format';
import { IconClose, IconLeft, IconMinus, IconPlus, IconRight } from '../icons';
import { go, href, path } from '../router';
import { toast } from '../toast';

interface Work {
  name: string;
  description: string;
  text: string;
}

/** Unsaved edits survive leaving the screen, per workout. */
const unsaved = new Map<string, Work>();

const STARTER: Work = { name: '', description: '', text: '10m 45-70%\n4x 4m 95%, 2m 55%\n5m 55-40%' };

const PARTS: { label: string; line: string }[] = [
  { label: 'Warm-up', line: '10m 45-70%' },
  { label: 'Steady', line: '10m 80%' },
  { label: 'Intervals', line: '4x 3m 105%, 3m 50%' },
  { label: 'Sets', line: '2x (6x (30s 120%, 30s 50%), 4m 50%)' },
  { label: 'Free ride', line: '5m free' },
  { label: 'Cool-down', line: '5m 55-40%' },
];

export function WorkoutEditor({ id }: { id: string | null }) {
  const saved = id ? findWorkout(id) : null;
  const slot = id ?? 'new';
  const original: Work = saved ? { name: saved.name, description: saved.description, text: saved.text } : STARTER;
  const [work, setWork] = useState<Work>(() => unsaved.get(slot) ?? original);
  const [selected, setSelected] = useState<number | null>(null);
  const { ftp } = profile.value;

  const parsed = useMemo(() => tryParse(work.text), [work.text]);
  // While a line is half-typed, keep showing the last version that worked.
  const good = useRef<ParseResult>(parsed);
  if (!parsed.error) good.current = parsed;
  const { program, segments } = parsed.error ? good.current : parsed;
  const stats = useMemo(() => (segments.length ? planStats(segments, ftp) : null), [segments, ftp]);
  const current = selected === null || parsed.error ? null : (segments[selected] ?? null);

  const changed = work.name !== original.name || work.description !== original.description || work.text !== original.text;
  const patch = (p: Partial<Work>) => setWork((w) => ({ ...w, ...p }));

  const state = useRef({ work, changed, done: false });
  state.current = { ...state.current, work, changed };
  useEffect(
    () => () => {
      const s = state.current;
      if (s.done || !s.changed) {
        unsaved.delete(slot);
        return;
      }
      unsaved.set(slot, s.work);
      const back = id ? `/workouts/${id}/edit` : '/workouts/new';
      if (path.peek() !== back) toast('Your changes are not saved yet', { label: 'Go back', run: () => go(back) });
    },
    [],
  );

  const save = async () => {
    const name = work.name.trim() || suggestName(segments, ftp);
    const w = await saveWorkout({ ...(id ? { id } : {}), name, description: work.description.trim(), text: work.text.trim() });
    state.current.done = true;
    unsaved.delete(slot);
    toast(`Saved ${name}`);
    go(`/workouts/${w.id}`, true);
  };

  /** Applies a structural edit and writes the program back as text. */
  const apply = (next: Program, select: number | null = selected) => {
    patch({ text: programText(next) });
    setSelected(select);
  };

  if (id && !saved) {
    return (
      <div class="stack">
        <h1>This workout is gone</h1>
        <p>
          <a href={href('/workouts')}>Back to all workouts</a>
        </p>
      </div>
    );
  }

  return (
    <form
      class="editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed.error) void save();
      }}
    >
      <div class="head">
        <h1>{id ? 'Edit workout' : 'New workout'}</h1>
        <div class="actions">
          <button type="button" class="btn btn-line" onClick={() => ((state.current.done = true), go(id ? `/workouts/${id}` : '/workouts', true))}>
            Cancel
          </button>
          <button class="btn btn-main" disabled={!!parsed.error}>
            Save
          </button>
        </div>
      </div>

      <div class="editor-profile">
        <Profile segments={segments} ftp={ftp} height={210} selected={current ? selected : null} onSelect={setSelected} dim={!!parsed.error} />
        {stats && (
          <p class="editor-stats">
            <b class="num">{clock(stats.seconds)}</b> <span>load {Math.round(stats.load)}</span> <span>{Math.round(stats.intensity * 100)}% intensity</span> <span>{Math.round(stats.kj)} kJ</span>
          </p>
        )}
      </div>

      <div class="editor-text">
        <h2>Steps</h2>
        <TextPane text={work.text} parsed={parsed} ftp={ftp} active={current?.line ?? null} onInput={(text) => patch({ text })} />
        <div class="chips" aria-label="Add a part">
          {PARTS.map((p) => (
            <button key={p.label} type="button" class="chip" onClick={() => patch({ text: `${work.text.replace(/\s+$/, '')}${work.text.trim() ? '\n' : ''}${p.line}` })}>
              <IconPlus />
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div class="editor-side">
        {current && program ? (
          <Inspector key={selected} program={program} segment={current} apply={apply} count={segments.length} onClose={() => setSelected(null)} />
        ) : (
          <Help />
        )}
        <label class="field">
          <span>Name</span>
          <input class="input" value={work.name} placeholder={stats ? suggestName(segments, ftp) : 'Name'} maxLength={60} onInput={(e) => patch({ name: e.currentTarget.value })} />
        </label>
        <label class="field">
          <span>Description</span>
          <textarea class="input" rows={2} value={work.description} placeholder="What is it for?" onInput={(e) => patch({ description: e.currentTarget.value })} />
        </label>
      </div>
    </form>
  );
}

function suggestName(segments: Segment[], ftp: number): string {
  if (!segments.length) return 'My workout';
  const s = planStats(segments, ftp);
  const kind = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2 max', 'Anaerobic'][s.zone - 1]!;
  return `${kind} ${Math.round(s.seconds / 60)}`;
}

/** A plain text field with one colour mark per line, so text and profile can be matched at a glance. */
function TextPane({ text, parsed, ftp, active, onInput }: { text: string; parsed: ParseResult; ftp: number; active: number | null; onInput(t: string): void }) {
  const gutter = useRef<HTMLDivElement>(null);
  const lines = text.split('\n');
  const marks = useMemo(() => {
    const m = new Map<number, number>();
    for (const s of parsed.segments) m.set(s.line, Math.max(m.get(s.line) ?? 0, segmentZone(s, ftp)));
    return m;
  }, [parsed, ftp]);
  const rows = Math.max(7, lines.length + 1);
  return (
    <>
      <div class="textpane">
        <div class="textpane-gutter" ref={gutter} aria-hidden="true">
          {lines.map((_, i) => {
            const n = i + 1;
            const bad = parsed.error?.line === n;
            return <i key={i} data-bad={bad ? '' : undefined} data-active={active === n ? '' : undefined} style={marks.has(n) ? { '--c': `var(--z${marks.get(n)})` } : undefined} />;
          })}
        </div>
        <textarea
          class="textpane-input"
          value={text}
          rows={rows}
          spellcheck={false}
          autocapitalize="off"
          autocomplete="off"
          wrap="off"
          aria-label="Workout steps, one per line"
          aria-invalid={!!parsed.error}
          aria-describedby="text-problem"
          onInput={(e) => onInput(e.currentTarget.value)}
          onScroll={(e) => gutter.current && (gutter.current.style.translate = `0 ${-e.currentTarget.scrollTop}px`)}
        />
      </div>
      <p id="text-problem" class="text-problem" role="status">
        {parsed.error ? `Line ${parsed.error.line}: ${parsed.error.message}` : ''}
      </p>
    </>
  );
}

function Help() {
  return (
    <div class="help">
      <p class="soft">Tap a block in the profile to adjust it, or type. One step per line:</p>
      <dl>
        <dt>10m 45-70%</dt>
        <dd>a ramp, in percent of FTP</dd>
        <dt>5x 3m 105%, 2m 55%</dt>
        <dd>five rounds of work and rest</dd>
        <dt>3x (8x (30s 120%, 30s 50%), 4m 50%)</dt>
        <dd>three sets, with a longer rest after each</dd>
        <dt>90s 200w @95 "Fast legs"</dt>
        <dd>watts, a cadence and a message</dd>
        <dt>20m z2</dt>
        <dd>the middle of a zone</dd>
        <dt>5m free</dt>
        <dd>no target</dd>
      </dl>
    </div>
  );
}

const nudgeTime = (s: number, d: 1 | -1) => {
  const at = d < 0 ? s - 1 : s; // so 60 s goes down in small steps and up in larger ones
  const step = at < 60 ? 5 : at < 300 ? 15 : at < 1200 ? 60 : 300;
  return Math.max(5, d > 0 ? Math.floor(s / step) * step + step : Math.ceil(s / step) * step - step);
};

function Stepper({ label, value, onStep }: { label: string; value: string; onStep(d: 1 | -1): void }) {
  return (
    <div class="tune">
      <span>{label}</span>
      <HoldButton class="tune-btn" label={`Less: ${label.toLowerCase()}`} onStep={() => onStep(-1)}>
        <IconMinus />
      </HoldButton>
      <b class="num tnum" aria-live="polite">
        {value}
      </b>
      <HoldButton class="tune-btn" label={`More: ${label.toLowerCase()}`} onStep={() => onStep(1)}>
        <IconPlus />
      </HoldButton>
    </div>
  );
}

function Inspector({ program, segment, apply, count, onClose }: { program: Program; segment: Segment; apply(p: Program, select?: number | null): void; count: number; onClose(): void }) {
  const step = segment.step;
  const { load } = step;
  const repeat = enclosingRepeat(program, step);
  const set = (s: Partial<Step>) => apply(replaceNode(program, step, { ...step, ...s }));
  const amount = load.unit === 'ftp' ? 1 : 5;
  const limit = load.unit === 'ftp' ? 400 : 2500;
  const unit = load.unit === 'ftp' ? '%' : ' W';
  const bump = (which: 'from' | 'to' | 'both', d: 1 | -1) => {
    if (load.unit === 'free') return;
    const move = (v: number) => Math.min(limit, Math.max(amount, Math.round(v) + d * amount));
    set({ load: { ...load, from: which === 'to' ? load.from : move(load.from), to: which === 'from' ? load.to : move(load.to) } as Load });
  };
  const steady = load.unit !== 'free' && load.from === load.to;
  const { ftp } = profile.value;
  const kind = load.unit === 'free' ? 'free' : steady ? 'steady' : 'ramp';

  const become = (k: string) => {
    if (k === kind) return;
    if (k === 'free') set({ load: { unit: 'free' } });
    else if (load.unit === 'free') set({ load: k === 'ramp' ? { unit: 'ftp', from: 50, to: 75 } : { unit: 'ftp', from: 75, to: 75 } });
    else if (k === 'ramp') set({ load: { ...load, to: load.from + (load.unit === 'ftp' ? 20 : 40) } });
    else set({ load: { ...load, to: load.from } });
  };

  return (
    <section class="inspector" aria-label="Selected step" style={{ '--c': `var(--z${segmentZone(segment, ftp)})` }}>
      <div class="inspector-head">
        <i class="swatch" />
        <h2>
          Step {segment.index + 1} of {count}
        </h2>
        <button type="button" class="icon-btn" aria-label="Close" onClick={onClose}>
          <IconClose />
        </button>
      </div>
      <div class="choice" role="group" aria-label="Kind of step">
        {[
          ['steady', 'Steady'],
          ['ramp', 'Ramp'],
          ['free', 'Free'],
        ].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => become(k!)}>
            {l}
          </button>
        ))}
      </div>
      <Stepper label="Duration" value={spokenDuration(step.duration)} onStep={(d) => set({ duration: nudgeTime(step.duration, d) })} />
      {load.unit !== 'free' && steady && <Stepper label="Power" value={`${Math.round(load.from)}${unit}`} onStep={(d) => bump('both', d)} />}
      {load.unit !== 'free' && !steady && (
        <>
          <Stepper label="From" value={`${Math.round(load.from)}${unit}`} onStep={(d) => bump('from', d)} />
          <Stepper label="To" value={`${Math.round(load.to)}${unit}`} onStep={(d) => bump('to', d)} />
        </>
      )}
      <Stepper
        label="Cadence"
        value={step.cadence ? `${step.cadence.from}${step.cadence.to !== step.cadence.from ? `–${step.cadence.to}` : ''} rpm` : 'any'}
        onStep={(d) => {
          if (!step.cadence) return set({ cadence: { from: 90, to: 90 } });
          const c = { from: step.cadence.from + d, to: step.cadence.to + d };
          set({ cadence: c.from < 40 || c.to > 160 ? undefined : c } as Partial<Step>);
        }}
      />
      {repeat && <Stepper label="Rounds" value={`${repeat.count}x`} onStep={(d) => apply(replaceNode(program, repeat, { ...repeat, count: Math.min(99, Math.max(1, repeat.count + d)) }))} />}
      <label class="field">
        <span>Message</span>
        <input class="input" value={step.note ?? ''} maxLength={90} placeholder="Shown when the step begins" onChange={(e) => set({ note: e.currentTarget.value.replace(/["“”]/g, "'").trim() || undefined } as Partial<Step>)} />
      </label>
      <div class="actions">
        <button type="button" class="icon-btn" aria-label="Move earlier" onClick={() => apply(moveNode(program, step, -1), segment.index)}>
          <IconLeft />
        </button>
        <button type="button" class="icon-btn" aria-label="Move later" onClick={() => apply(moveNode(program, step, 1), segment.index)}>
          <IconRight />
        </button>
        <button type="button" class="btn btn-small" onClick={() => apply(duplicateStep(program, step), segment.index + 1)}>
          Duplicate
        </button>
        <button type="button" class="btn btn-small" disabled={count === 1} onClick={() => apply(removeNode(program, step), null)}>
          Remove
        </button>
      </div>
    </section>
  );
}

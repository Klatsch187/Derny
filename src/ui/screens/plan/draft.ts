import { signal } from '@preact/signals';
import { suggestDate } from '../../../lib/plan/advise';
import { GOALS } from '../../../lib/plan/goals';
import { currentInput, recentTraining } from '../../../lib/plan/live';
import { strengthOf } from '../../../lib/plan/strength';
import { todayKey } from '../../../lib/today';
import type { GoalId, PlanInput, StyleId } from '../../../lib/plan/types';
import { kvDelete, kvGet, kvSet } from '../../../lib/store/db';
import type { Event } from '../../../lib/route/events';
import { plan, realRides, whoRides } from '../../../lib/store/state';

/** The answers so far, while a plan is being made. Kept when the app is closed in between. */
export interface PlanDraft {
  /** Changes the running plan instead of starting a new one. */
  adjust: boolean;
  input: PlanInput;
  /** The plan the rider picked; null follows the recommendation. */
  style: StyleId | null;
}

export const planDraft = signal<PlanDraft | null>(null);

const put = (d: PlanDraft | null) => {
  planDraft.value = d;
  void (d ? kvSet('planDraft', d) : kvDelete('planDraft'));
};
export const loadPlanDraft = async () => void (planDraft.value = (await kvGet<PlanDraft>('planDraft')) ?? null);
export const dropPlanDraft = () => put(null);

/** A week to start from, Monday to Sunday. Riders change it to theirs. */
const DAYS: Record<GoalId, number[]> = {
  sprint: [0, 60, 30, 60, 0, 75, 60],
  olympic: [45, 60, 45, 60, 0, 120, 75],
  half: [60, 60, 60, 60, 0, 180, 120],
  ironman: [60, 75, 60, 75, 0, 300, 150],
  longride: [0, 60, 0, 60, 0, 180, 60],
  ftp: [0, 60, 0, 60, 0, 90, 60],
  fitness: [0, 45, 0, 45, 0, 60, 0],
};

export function beginPlan(id: GoalId) {
  const today = todayKey();
  const goal = GOALS.find((g) => g.id === id)!;
  const old = planDraft.value && !planDraft.value.adjust ? planDraft.value.input : undefined;
  if (old?.goal === id) return;
  const recent = recentTraining(today);
  const tested = realRides.value.some((r) => r.test && r.startedAt > Date.now() - 70 * 86_400_000);
  put({
    adjust: false,
    style: null,
    input: {
      goal: id,
      date: suggestDate(goal, today),
      ...(id === 'longride' ? { km: old?.km ?? 150 } : {}),
      days: old && old.goal === id ? old.days : DAYS[id],
      hours: old?.hours ?? recent?.hours ?? 3,
      longRide: old?.longRide ?? recent?.longRide ?? 60,
      longRun: old?.longRun ?? recent?.longRun ?? 0,
      swim: old?.swim ?? 200,
      before: old?.before ?? 'never',
      running: old?.running ?? 'yes',
      strength: strengthOf(old ?? plan.value?.input ?? { strength: false }),
      ...(old?.run10k ? { run10k: old.run10k } : {}),
      ...(old?.swim400 ? { swim400: old.swim400 } : {}),
      ftpKnown: old?.ftpKnown ?? tested,
    },
  });
}

/** Starts from the running plan, with the rider's training of the last weeks filled in. */
export function beginAdjust() {
  const p = plan.value;
  if (p) put({ adjust: true, style: p.style, input: { ...currentInput(p), strength: strengthOf(p.input) } });
}

export function edit(patch: Partial<PlanInput>) {
  const d = planDraft.value;
  if (!d) return;
  const input = { ...d.input, ...patch };
  for (const k of ['event', 'course', 'run10k', 'swim400'] as const) if (input[k] === undefined) delete input[k];
  put({ ...d, input });
}
/** The race itself: its day, its name and its road. */
export const pickEvent = (e: Event | null) => edit(e ? { date: e.date, event: e.name, course: { route: e.route, who: whoRides() } } : { event: undefined, course: undefined });

export const chooseStyle = (style: StyleId) => planDraft.value && put({ ...planDraft.value, style });

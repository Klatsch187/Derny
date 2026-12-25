import { computed, effect, signal } from '@preact/signals';
import { DemoStrap, DemoTrainer } from '../ble/demo';
import { BleStrap } from '../ble/strap';
import { BleTrainer } from '../ble/trainer';
import type { HeartStrap, Trainer, TrainerReading } from '../ble/types';
import { profile } from './state';

/** The trainer and strap in use. They stay connected while moving around the app. */

export const ble = { trainer: new BleTrainer(), strap: new BleStrap() };

const demoTrainer = new DemoTrainer(() => profile.value);
const demoStrap = new DemoStrap(
  () => profile.value,
  () => (demoTrainer.state.value === 'on' ? demoTrainer : null),
);
export const demo = { trainer: demoTrainer, strap: demoStrap };

export const usingDemo = signal(false);
export const trainer = computed<Trainer>(() => (usingDemo.value ? demo.trainer : ble.trainer));
export const strap = computed<HeartStrap>(() => (usingDemo.value ? demo.strap : ble.strap));

/** The newest reading, for showing live numbers outside a ride. */
export const reading = signal<TrainerReading | null>(null);
for (const t of [ble.trainer, demo.trainer]) {
  t.onReading((r) => {
    if (t === trainer.peek()) reading.value = r;
  });
}
effect(() => {
  if (trainer.value.state.value === 'off') reading.value = null;
});

/** Heart rate from the strap, or passed on by the trainer when a strap is paired with it. */
export const heartRate = computed<number | null>(() => strap.value.bpm.value ?? reading.value?.heartRate ?? null);

export const trainerReady = computed(() => trainer.value.state.value === 'on' || trainer.value.state.value === 'reconnecting');

export function connectTrainer() {
  stopDemo();
  return ble.trainer.connectOrChoose();
}
export function connectStrap() {
  stopDemo();
  return ble.strap.connectOrChoose();
}

export function startDemo() {
  ble.trainer.disconnect();
  ble.strap.disconnect();
  usingDemo.value = true;
  demo.trainer.rate.value = 1;
  demo.trainer.pedalling = true;
  demo.trainer.setGrade(0);
  void demo.trainer.connect();
  void demo.strap.connect();
}

export function stopDemo() {
  if (!usingDemo.value) return;
  demo.trainer.disconnect();
  demo.strap.disconnect();
  usingDemo.value = false;
}

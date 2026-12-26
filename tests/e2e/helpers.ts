import { expect, test as base, type Page } from '@playwright/test';

export interface FakeDevices {
  kickr: { targets: number[]; log: { bytes: number[] }[]; refuseControl: boolean; mute: boolean; outOfRange: boolean; withCadence: boolean; loseWrites: number; bridge: number; controlled: boolean; lose(): void; load: { kind: string; watts?: number; grade?: number } };
  strap: { bpm: number; swing: number; lose(): void; outOfRange: boolean };
  watch: { bpm: number; broadcasting: boolean; lose(): void };
  heart: 'strap' | 'watch';
  requests: RequestDeviceOptions[];
  cancelNext: boolean;
  turnedOff: boolean;
  pedal(rpm?: number): void;
  stop(): void;
}
declare global {
  interface Window {
    fake: FakeDevices;
  }
}

/** Every test gets a KICKR and a strap within reach, and a clock it can wind forward. */
export const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    // GitHub answers 409 for a repository that is still empty; the browser logs that by itself.
    page.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 409') && problems.push(m.text()));
    await page.addInitScript({ path: 'tests/e2e/fake-bluetooth.js' });
    await page.clock.install({ time: new Date('2026-12-26T18:00:00') });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Ride this' })).toBeVisible();
    // From here on time only moves when a test says so, which makes every run the same.
    await page.clock.pauseAt(new Date('2026-12-26T18:01:00'));
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

export const seconds = (page: Page, s: number) => page.clock.runFor(s * 1000);

export const targets = (page: Page) => page.evaluate(() => window.fake.kickr.targets);

/** Writes a workout in the editor and saves it. */
export async function writeWorkout(page: Page, name: string, text: string) {
  await page.goto('/#/workouts/new');
  await page.getByLabel('Workout steps, one per line').fill(text);
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

/** Taps Connect in a device row and lets the connection settle. */
export async function connect(page: Page, which: 'KICKR' | 'Heart rate') {
  const row = page.locator('.device', { hasText: which }).first();
  await row.getByRole('button', { name: 'Connect' }).click();
  await seconds(page, 1.5);
}

/** Ends the ride and keeps it. The sheet opens with the next frame, so a moment has to pass. */
export async function endAndSave(page: Page) {
  await page.getByRole('button', { name: 'End ride' }).last().click();
  await seconds(page, 0.1);
  await page.getByRole('button', { name: 'End and save' }).click();
  await expect(page.getByRole('button', { name: 'Save .fit' })).toBeVisible();
  await seconds(page, 0.1);
}

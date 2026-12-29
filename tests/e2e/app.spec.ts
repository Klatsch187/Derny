import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { FakeGitHub } from '../fake-github';
import { connect, endAndSave, expect, seconds, test, writeWorkout } from './helpers';

/** A quick ride, so there is something to look at. */
async function rideFor(page: Page, s: number, workout?: string) {
  await page.goto(workout ? '/#/workouts' : '/#/');
  if (workout) await page.getByRole('link', { name: workout }).click();
  await page.getByRole('button', { name: 'Ride this' }).click();
  if (await page.getByRole('button', { name: 'Start', exact: true }).isDisabled()) await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, s);
  await endAndSave(page);
}

test('measures HRV and resting heart rate in the morning check', async ({ app: page }) => {
  await page.goto('/#/fitness/check');
  await expect(page.getByRole('button', { name: 'Start' })).toBeDisabled();
  await connect(page, 'Heart rate');
  await page.evaluate(() => {
    window.fake.strap.bpm = 52;
    window.fake.strap.swing = 24; // neighbouring beats differ by 48 ms
  });
  await seconds(page, 2);
  await page.getByRole('button', { name: 'Start' }).click();
  await seconds(page, 10);
  await expect(page.getByText('Settle in')).toBeVisible();
  await seconds(page, 60);
  await expect(page.getByText('52 bpm')).toBeVisible();
  await seconds(page, 70);
  await expect(page.getByText('48 ms')).toBeVisible();
  await expect(page.getByText('HRV, at 52 bpm')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Body' })).toBeVisible();
  await expect(page.locator('.facts')).toHaveText('48HRV, ms52resting bpm–kg–h sleep');
});

test('does not trust a morning check with gaps', async ({ app: page }) => {
  await page.goto('/#/fitness/check');
  await connect(page, 'Heart rate');
  await seconds(page, 2);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.evaluate(() => (window.fake.strap.swing = 400)); // jumps no heart makes
  await seconds(page, 140);
  await expect(page.getByText('Not clean')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeHidden();
});

test('takes HRV by hand when a watch can’t measure it here', async ({ app: page }) => {
  await page.goto('/#/fitness/check');
  await page.evaluate(() => {
    window.fake.heart = 'watch';
    window.fake.watch.broadcasting = true;
  });
  await connect(page, 'Heart rate');
  await seconds(page, 2);
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();
  await seconds(page, 9);
  await expect(page.getByText('Your watch only sends the heart rate')).toBeVisible();
  await page.getByRole('button', { name: 'Type it in' }).first().click();
  await seconds(page, 0.1);
  await expect(page.getByText('Progress > Overnight HRV')).toBeVisible();
  await page.getByLabel('HRV (RMSSD)').fill('61');
  await page.getByLabel('Resting heart rate').fill('49');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Body' })).toBeVisible();
  await expect(page.locator('.facts')).toContainText('61HRV, ms49resting bpm');
});

test('imports a Zwift workout, edits it by tapping and exports it again', async ({ app: page }) => {
  const zwo = `<?xml version="1.0"?><workout_file><name>From Zwift</name><description>Two &amp; a half</description><workout>
    <Warmup Duration="600" PowerLow="0.45" PowerHigh="0.75"/><IntervalsT Repeat="3" OnDuration="60" OffDuration="60" OnPower="1.2" OffPower="0.5"/>
    <SteadyState Duration="300" Power="0.9"/><Cooldown Duration="300" PowerLow="0.6" PowerHigh="0.4"/></workout></workout_file>`;
  await page.goto('/#/workouts');
  await page.locator('input[type=file]').setInputFiles({ name: 'a.zwo', mimeType: 'application/xml', buffer: Buffer.from(zwo) });
  await expect(page.getByRole('heading', { level: 1, name: 'From Zwift' })).toBeVisible();
  await page.getByRole('link', { name: 'Edit' }).click();
  const text = page.getByLabel('Workout steps, one per line');
  await expect(text).toHaveValue('10m 45-75%\n3x 1m 120%, 1m 50%\n5m 90%\n5m 60-40%');

  await page.locator('.editor-profile svg rect').nth(1).click();
  await expect(page.getByText('Step 2/9')).toBeVisible();
  await page.getByRole('button', { name: 'More: rounds' }).click();
  await page.getByRole('button', { name: 'More: power' }).click();
  await expect(text).toHaveValue('10m 45-75%\n4x 1m 121%, 1m 50%\n5m 90%\n5m 60-40%');

  await text.fill('10m 45-75%\n4x 1m hard');
  await expect(page.locator('#text-problem')).toContainText('Line 2');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await text.fill('10m 45-75%\n4x 1m 121%, 1m 50%');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '.zwo' }).click()]);
  const exported = readFileSync(await d.path(), 'utf8');
  expect(exported.match(/<SteadyState Duration="60" Power="1.210"\/>/g)).toHaveLength(4);
  expect(exported).toContain('<Warmup Duration="600" PowerLow="0.450" PowerHigh="0.750"/>');
});

test('keeps a workout that was not saved yet, and brings back a deleted one', async ({ app: page }) => {
  await page.goto('/#/workouts/new');
  await page.getByLabel('Workout steps, one per line').fill('7m 77%');
  await page.goto('/#/history');
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page.getByLabel('Workout steps, one per line')).toHaveValue('7m 77%');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tempo 7' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.rows').getByText('Tempo 7')).toBeHidden();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.rows').getByText('Tempo 7')).toBeVisible();
});

test('commits rides to a private repository, and refuses a public one', async ({ app: page }) => {
  const gh = new FakeGitHub();
  await page.route('https://api.github.com/**', async (route) => {
    const q = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    expect(await q.headerValue('authorization')).toBe('Bearer test-token');
    const r = await gh.fetch(q.url(), { method: q.method(), body: q.postData() });
    return route.fulfill({ status: r.status, headers: cors, contentType: 'application/json', body: await r.text() });
  });
  await writeWorkout(page, 'Logged', '5m 60%');
  await rideFor(page, 40, 'Logged');

  await page.goto('/#/settings');
  await page.getByLabel('Repository').fill('https://github.com/me/log');
  await page.getByLabel('Token').fill('test-token');
  gh.isPrivate = false;
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('This repository is public');
  expect(gh.commits).toEqual([]);

  gh.isPrivate = true;
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('link', { name: 'me/log' })).toBeVisible();
  await expect(page.getByText(/^Saved Sat 26 Dec/)).toBeVisible();
  expect(gh.commits).toContainEqual(expect.stringMatching(/^Ride: Logged, 1 min, \d+ W average, load \d+$/));

  await rideFor(page, 30);
  await seconds(page, 2);
  await expect.poll(() => gh.commits.filter((c) => c.startsWith('Ride:')).length).toBe(2);
});

test('saves everything to a file and restores it', async ({ app: page, browser }) => {
  await writeWorkout(page, 'Mine', '5m 60%');
  await rideFor(page, 40);
  await page.goto('/#/settings');
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save', exact: true }).click()]);
  expect(d.suggestedFilename()).toBe('derny-2026-12-26.json');
  const other = await browser.newPage({ baseURL: 'http://localhost:4173' });
  await other.goto('/#/settings');
  await other.locator('input[type=file]').setInputFiles(await d.path());
  await expect(other.getByText('Added 1 ride, 1 workout')).toBeVisible();
  await other.goto('/#/history');
  await expect(other.locator('.row')).toHaveCount(1);
  await other.locator('.row').click();
  await expect(other.getByRole('button', { name: '.fit' })).toBeVisible();
  await other.close();
});

test('suggests a ride for the minutes there are', async ({ app: page }) => {
  await page.goto('/#/');
  const lap = page.getByRole('region', { name: 'Next ride' });
  const time = page.getByRole('group', { name: 'Minutes you have' });
  await expect(lap.getByText('Best now')).toBeVisible();
  await expect(lap).toContainText('FTP ramp test');
  await expect(page.getByText('Your FTP is a guess')).toBeVisible();
  await time.getByRole('button', { name: '20 minutes', exact: true }).click();
  await expect(lap).toContainText('Tempo 2 x 5');
  await expect(lap.locator('.next-meta')).toContainText('20 min');
  await expect(page.getByText('A good first ride')).toBeVisible();

  // The arrows lead to all the others and back.
  await page.getByRole('button', { name: 'Next workout' }).click();
  await expect(lap).toContainText('Easy spin');
  await expect(lap.getByText('Best now')).toHaveCount(0);
  await expect(time.locator('[aria-pressed=true]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Previous workout' }).click();
  await expect(lap.getByText('Best now')).toBeVisible();
  for (let i = 0; i < 27; i++) await page.getByRole('button', { name: 'Next workout' }).click(); // 13 workouts and 13 routes
  await expect(lap.getByText('Best now')).toBeVisible();

  // It has a page of its own, and can be ridden from there.
  await lap.getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tempo 2 x 5' })).toBeVisible();
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 19 * 60);
  await endAndSave(page);
  await expect(page.getByRole('button', { name: 'Ride again' })).toBeVisible();

  // Late in the evening it is an easy one, and the time is still the one that was chosen.
  await page.clock.pauseAt(new Date('2026-12-26T21:50:00'));
  await page.goto('/#/');
  await page.reload();
  await expect(time.locator('[aria-pressed=true]')).toHaveText('20');
  await expect(lap).toContainText('Endurance');
  await expect(page.getByText('Late: easy is better for your sleep')).toBeVisible();
});

test('points Android phones to the app until told not to', async ({ app: page }) => {
  const download = page.getByRole('link', { name: 'Download', exact: true });
  await expect(download).toHaveAttribute('href', 'https://github.com/Klatsch187/Derny/releases/latest/download/Derny.apk');
  await page.locator('.notice', { has: download }).getByRole('button', { name: 'Not now' }).click();
  await expect(download).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ride this' })).toBeVisible();
  await expect(download).toHaveCount(0);
});

test('opens without a connection', async ({ app: page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(1);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ride this' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family));
  expect(fonts.join()).toContain('Anybody');
  expect(fonts.join()).toContain('Instrument Sans');
  await rideFor(page, 20);
});

for (const [name, width, height] of [
  ['small phone', 360, 640],
  ['phone', 412, 892],
  ['phone on its side', 892, 412],
  ['laptop', 1280, 720],
] as const) {
  test(`fits on a ${name}`, async ({ app: page }) => {
    await page.setViewportSize({ width, height });
    const fits = async (where: string) => {
      await page.waitForTimeout(50);
      const { over, culprits } = await page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        const culprits = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1 && !e.closest('.sr, svg, .table-scroll, .textpane')).map((e) => e.className || e.tagName);
        return { over: document.documentElement.scrollWidth - w, culprits: culprits.slice(0, 5) };
      });
      expect.soft(over, `${where}: ${culprits.join(', ')}`).toBeLessThanOrEqual(0);
    };
    for (const p of ['/', '/workouts', '/workouts/over-unders', '/workouts/new', '/history', '/fitness', '/fitness/races', '/fitness/body', '/fitness/check', '/fitness/about', '/settings', '/plan', '/plan/about']) {
      await page.goto(`/#${p}`);
      await fits(p);
    }
    await page.goto('/#/plan');
    await page.getByRole('button', { name: 'Half Ironman' }).click();
    for (const step of ['date', 'time', 'now']) {
      if (step === 'time') {
        for (const what of ['leg days', 'leg days', 'leg days', 'upper body']) await page.getByRole('button', { name: `More: ${what}` }).click();
        await page.getByRole('button', { name: 'I pick', exact: true }).click();
        await fits('plan, strength on fixed days');
        await page.getByRole('button', { name: 'Derny picks', exact: true }).click();
      }
      await fits(`plan, ${step}`);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
    }
    await seconds(page, 0.5);
    await fits('plan, choice');
    await page.getByRole('button', { name: 'Start', exact: true }).first().click();
    await fits('plan');
    await page.locator('.plan-row').first().click();
    await fits('session');
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Ride this' }).click();
    await fits('ready');
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeInViewport({ ratio: 1 });
    await connect(page, 'KICKR');
    await connect(page, 'Heart rate');
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.evaluate(() => window.fake.pedal());
    await seconds(page, 20);
    await fits('riding');
    for (const b of ['Pause', 'Harder', 'Skip to the next step']) await expect(page.getByRole('button', { name: b })).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.now-next')).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Pause' }).click();
    await fits('paused');
    await endAndSave(page);
    await fits('ride detail');
  });
}

import type { Page } from '@playwright/test';
import { STRAVA_CONNECTION } from '../../src/lib/features';
import { FakeStrava } from '../fake-strava';
import { connect, endAndSave, expect, seconds, test, writeWorkout } from './helpers';

/** Puts a Strava of our own in place of the real one. */
async function fakeStrava(page: Page): Promise<FakeStrava> {
  const strava = new FakeStrava();
  strava.now = () => clock;
  let clock = await page.evaluate(() => Date.now());
  await page.route('https://www.strava.com/**', async (route) => {
    const q = route.request();
    if (new URL(q.url()).pathname === '/oauth/authorize') return route.fulfill({ status: 302, headers: { location: strava.allow(q.url()) } });
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    clock = await page.evaluate(() => Date.now());
    const raw = q.postDataBuffer();
    const type = await q.headerValue('content-type');
    const body = raw && (type?.startsWith('multipart') ? await new Response(new Uint8Array(raw), { headers: { 'content-type': type } }).formData() : new URLSearchParams(raw.toString()));
    const r = await strava.answer(q.method(), q.url(), new Headers(await q.allHeaders()), body);
    return route.fulfill({ status: r.status, headers: cors, contentType: 'application/json', body: await r.text() });
  });
  return strava;
}

async function connectStrava(page: Page, strava: FakeStrava) {
  await page.goto('/#/settings');
  const button = page.getByRole('button', { name: 'Connect with Strava' });
  await expect(button).toBeDisabled();
  await page.getByLabel('Client ID').fill(strava.app.id);
  await page.getByLabel('Client Secret').fill(strava.app.secret);
  await button.click();
  await expect(page.getByRole('switch', { name: /Send my rides/ })).toBeChecked();
  await expect(page.getByRole('switch', { name: /Show what I did on Strava/ })).toBeChecked();
}

async function rideFor(page: Page, s: number) {
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, s);
  await endAndSave(page);
}

test('connects to Strava, sends the next ride there, and lets go of it again', async ({ app: page }) => {
  test.skip(!STRAVA_CONNECTION, 'switched off, see BACKLOG.md');
  const strava = await fakeStrava(page);
  await writeWorkout(page, 'Logged', '10m 60%');
  await connectStrava(page, strava);
  expect(page.url()).toBe('http://localhost:4173/#/settings'); // nothing of the sign-in stays in the address

  strava.slow = 2;
  await rideFor(page, 320);
  await expect(page.getByText('On its way to Strava.')).toBeVisible();
  await expect.poll(async () => (await seconds(page, 2), page.getByText('On Strava since 26 Dec.').count())).toBe(1);
  expect(strava.uploads).toEqual([{ external: expect.stringMatching(/^derny-\w+$/), name: 'Logged', description: null, trainer: '1', size: expect.any(Number), fit: true }]);
  await expect(page.getByRole('link', { name: 'View on Strava' }).first()).toHaveAttribute('href', `https://www.strava.com/activities/${strava.activity(0)}`);
  await expect(page.getByRole('button', { name: 'Strava', exact: true })).toHaveCount(0);

  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByLabel('Client Secret')).toHaveValue('');
  await expect.poll(() => strava.revoked).toBe(true);
});

test('ticks off the plan with a run from Strava', async ({ app: page }) => {
  test.skip(!STRAVA_CONNECTION, 'switched off, see BACKLOG.md');
  const strava = await fakeStrava(page);
  await page.goto('/#/plan');
  await page.getByRole('button', { name: /^Olympic triathlon/ }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
  await seconds(page, 0.5);
  await page.getByRole('button', { name: 'Start', exact: true }).first().click();
  await expect(page.locator('.days')).toBeVisible();
  await page.clock.pauseAt(new Date('2027-01-03T18:00:00')); // the end of the first week
  await page.reload();
  await expect(page.locator('.days')).toBeVisible();

  strava.did('Run', '2027-01-03', 31);
  strava.did('Hike', '2027-01-02', 180);
  await connectStrava(page, strava);
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  const offers = page.locator('.strava li');
  await expect(offers).toHaveCount(1);
  await expect(offers).toContainText('Run, 31 min on Sun 3 Jan, probably Sunday’s “Run and walk”.');
  await offers.getByRole('button', { name: 'Count it' }).click();
  await seconds(page, 0.1);
  await expect(page.getByLabel('Time')).toHaveValue('31');
  await page.getByRole('button', { name: 'Something else' }).click();
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await offers.getByRole('button', { name: 'Count it' }).click();
  await seconds(page, 0.1);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(offers).toHaveCount(0);
  await expect(page.locator('.plan-row', { hasText: 'Run and walk' })).toContainText('31 min');
  expect(strava.uploads).toEqual([]);
});

test('shows how to put a ride on Strava by hand', async ({ app: page }) => {
  await rideFor(page, 20);
  await page.getByRole('button', { name: 'Strava', exact: true }).click();
  await seconds(page, 0.1);
  const sheet = page.getByRole('dialog', { name: 'Put this ride on Strava' });
  await expect(sheet.getByRole('link', { name: 'strava.com/upload/select' })).toHaveAttribute('href', 'https://www.strava.com/upload/select');
  const [d] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Save .fit' }).click()]);
  expect(d.suggestedFilename()).toMatch(/^2026-12-26-[a-z0-9-]+\.fit$/);
  await expect(sheet.getByRole('link', { name: 'Connect Strava' })).toHaveCount(STRAVA_CONNECTION ? 1 : 0);
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Strava', exact: true })).toHaveCount(STRAVA_CONNECTION ? 1 : 0);
});

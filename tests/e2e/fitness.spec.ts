import type { Page } from '@playwright/test';
import type { Body } from '../unit/riders';
import { backup } from '../season';
import { connect, endAndSave, expect, seconds, test, writeWorkout } from './helpers';

const RIDER: Body = { ftp: 210, threshold: 168, idle: 80, drift: 0.07 };

async function restore(page: Page, weeks = 5, body = RIDER) {
  const b = backup('2026-12-26', weeks, body);
  await page.goto('/#/settings');
  await page.locator('input[type=file]').setInputFiles({ name: 'derny.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(b.file)) });
  await expect(page.getByText(/Added \d+ rides/)).toBeVisible();
  return b.last;
}
const chart = (page: Page, title: string) => page.locator('.chart', { has: page.getByRole('heading', { name: title, exact: true }) });

test('asks how hard a ride was, moves the FTP, and takes that back', async ({ app: page }) => {
  await page.goto('/#/fitness');
  await page.getByRole('button', { name: 'My numbers' }).click();
  await seconds(page, 0.1); // the sheet opens with the next frame
  await page.getByRole('button', { name: 'A guess' }).click();
  await page.getByLabel('Maximum heart rate').fill('186');
  await page.getByLabel('Resting heart rate').fill('54');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await writeWorkout(page, 'Steady', '6m 60%\n9m 88%\n1m 50%');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await connect(page, 'Heart rate');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  // The heart of somebody with a good deal more than 200 W.
  await page.evaluate(() => {
    window.fake.pedal(90);
    window.fake.strap.bpm = 112;
  });
  await seconds(page, 6 * 60);
  await page.evaluate(() => (window.fake.strap.bpm = 134));
  await seconds(page, 9 * 60);
  await seconds(page, 62);
  await endAndSave(page);

  const card = page.locator('.taught');
  await expect(card.getByRole('heading')).toHaveText('How hard was it?');
  await card.getByRole('button', { name: '2, very easy' }).click();
  await expect(card.getByRole('heading')).toHaveCount(0);
  await expect(card).toContainText(/−\d+bpm vs\. usual/);
  await expect(card).toContainText(/−\deffort vs\. usual/);
  // It was only a guess, so it makes way at once.
  await expect(card).toContainText(/2[1-4]\d WFTP, was 200/);
  // Changing the answer starts again from where the FTP was.
  await page.locator('.feel').getByRole('button', { name: '4, moderate' }).click();
  await expect(card).toContainText(/2[0-4]\d WFTP, was 200/);
  await card.getByRole('button', { name: 'Keep 200 W' }).click();
  await expect(card).toContainText(/^200 WFTP−/);
  await page.goto('/#/settings');
  await expect(page.getByLabel('FTP')).toHaveValue('200');
});

test('leaves out the heart rate of a sensor that counts the pedal strokes', async ({ app: page }) => {
  await writeWorkout(page, 'Steady', '5m 60%\n9m 88%');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await connect(page, 'Heart rate');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal(90));
  for (const [bpm, minutes] of [[120, 5], [150, 3], [90, 4], [152, 2]] as const) {
    await page.evaluate((x) => (window.fake.strap.bpm = x), bpm);
    await seconds(page, minutes * 60);
  }
  await seconds(page, 2);
  await endAndSave(page);
  await expect(page.locator('.chart').first()).toContainText('Heart rate, 5 min left out');
  await expect(page.locator('.detail-side .facts').last()).toContainText(/13\dbpm15\dbpm max/);
});

test('shows the fitness in detail, also from rides of an older version', async ({ app: page }) => {
  await page.goto('/#/fitness');
  await expect(page.getByRole('button', { name: 'My numbers' })).toBeVisible();
  await restore(page);
  await page.goto('/#/fitness');
  await expect(page.locator('.facts').first()).toContainText(/^\d+–\d+W, likely FTP/);
  await expect(page.locator('.holds')).toContainText(/^W1 min5 min20 min1 h3 h5 hcan\d{18}did/);
  await expect(page.locator('.hold')).toHaveText(/^2[01]\dW$/);
  // The blocks go from a minute to five hours.
  await page.locator('.season-hit').nth(2).click();
  await expect(page.locator('.next-for')).toHaveText('5 min');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.next-for')).toHaveText('10 min');
  await expect(chart(page, 'FTP')).toContainText(/^FTP\d+ W ±\d+/);
  await expect(chart(page, 'Heart rate at 150 W')).toContainText('bpm');
  await expect(page.locator('.zones')).toContainText(/Endurance\d+–\d+\d{3}–\d{3}Tempo/);
  await page.getByLabel('FTP goal').fill('230');
  await expect(page.locator('.goal')).toContainText(/\+\d+W, \d+%\d\.\dW\/kg(\d+(\+|–\d+)?(weeks?|months?)|>1season)$/);
  await page.reload();
  await expect(page.getByLabel('FTP goal')).toHaveValue('230');
});

test('predicts a race and says what a goal takes', async ({ app: page }) => {
  await restore(page);
  await page.goto('/#/fitness/races');
  // The race of the plan comes first, and without the times for swimming and running only the ride can be told.
  await expect(page.getByRole('button', { name: 'Olympic triathlon' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.next-for')).toHaveText('Ride, today');
  await page.getByLabel('400 m swim').fill('8:30');
  await page.getByLabel('10 km run').fill('52:00');
  await expect(page.locator('.next-for')).toHaveText('Today');
  await expect(page.locator('.hold')).toHaveText(/^[23]:\d\dh$/);
  await expect(page.locator('.splits')).toContainText('Swim 1.5 km0:342:15 /100 m');
  await expect(page.locator('.splits')).toContainText('Run 10 km0:555:28 /km');
  await expect(page.locator('.splits')).toContainText(/17 Apr\d:\d\d–\d:\d\dFTP \d+–\d+ W/);
  const before = await page.locator('.hold').textContent();
  await page.getByRole('button', { name: 'Tri bike', exact: true }).click();
  await expect(page.locator('.hold')).not.toHaveText(before!);
  await page.getByLabel('Goal time').fill('2:40');
  await expect(page.locator('.goal')).toContainText(/−\d+min\d+W FTP, \+\d+\d\d:\d\d10 km run\d:\d\d400 m swim.+(weeks?|months?|season)17 Apr(safe|realistic|ambitious|too much)$/);
  await expect(page.locator('.levers li')).toHaveCount(3);

  await page.getByRole('button', { name: 'Alpe d’Huez' }).click();
  await expect(page.locator('.splits')).toContainText('Climb 1120 m');
  await expect(page.locator('.levers li').first()).toContainText('FTP +10 W');
  await page.getByRole('button', { name: 'Long ride' }).click();
  await page.getByLabel('Distance').fill('80');
  await expect(page.locator('.splits')).toContainText('Ride 80 km');
  await page.reload();
  await expect(page.locator('.splits')).toContainText('Ride 80 km');
});

test('moves the plan when a training was too hard', async ({ app: page }) => {
  const { ride, session } = await restore(page);
  await page.goto(`/#/history/${ride.id}`);
  const card = page.locator('.taught');
  await card.getByRole('button', { name: '10, all out' }).click();
  await expect(card).toContainText(/\+\deffort vs\. usual/);
  await expect(card).toContainText(/Next .+, .+: (one step easier|same step again)/);
  await page.goto('/#/plan');
  // The first one of its kind that is still open tells why it isn't what the plan had.
  for (let i = 0; i < 6; i++) {
    const open = page.locator('.plan-row[data-status=open]', { hasText: session.name.split(' ')[0]! });
    if (await open.count()) {
      await expect(open.first()).toContainText('adjusted');
      await open.first().click();
      break;
    }
    await page.getByRole('button', { name: 'Week after' }).click();
  }
  await expect(page.getByText(/^Adjusted from .+ was too hard\.$/)).toBeVisible();
});

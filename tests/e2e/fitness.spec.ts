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
const fact = (page: Page, title: string) => page.locator('.chart', { has: page.getByRole('heading', { name: title }) });

test('asks how hard a ride was, moves the FTP, and takes that back', async ({ app: page }) => {
  await page.goto('/#/fitness');
  await page.getByRole('button', { name: 'Enter my numbers' }).click();
  await seconds(page, 0.1); // the sheet opens with the next frame
  await page.getByRole('button', { name: 'A guess' }).click();
  await page.getByLabel('Maximum heart rate').fill('186');
  await page.getByLabel('Resting heart rate').fill('54');
  await page.getByRole('button', { name: 'Save numbers' }).click();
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
  await expect(card.getByRole('heading')).toHaveText('What this ride tells');
  await expect(card).toContainText(/Your heart beat \d+ times a minute slower than Derny expected/);
  await expect(card).toContainText('It felt easier than it should have.');
  // It was only a guess, so it makes way at once.
  await expect(card).toContainText(/Your FTP went from 200 to 2[1-4]\d W\./);
  // Changing the answer starts again from where the FTP was.
  await page.locator('.feel').getByRole('button', { name: '4, moderate' }).click();
  await expect(card).toContainText(/Your FTP went from 200 to 2[0-4]\d W\./);
  await card.getByRole('button', { name: 'Keep 200 W' }).click();
  await expect(card).toContainText('Your FTP stays at 200 W.');
  await page.goto('/#/settings');
  await expect(page.getByLabel('FTP')).toHaveValue('200');
});

test('shows the fitness in detail, also from rides of an older version', async ({ app: page }) => {
  await page.goto('/#/fitness');
  await expect(page.getByText('Derny doesn’t know you yet.')).toBeVisible();
  await restore(page);
  await page.goto('/#/fitness');
  await expect(page.getByText(/Your FTP is between \d+ and \d+ W\./)).toBeVisible();
  await expect(page.getByText(/That rests on the heart rate of \d+ rides and how hard \d+ rides felt\./)).toBeVisible();
  await expect(page.locator('.hold')).toHaveText(/^2[01]\dW$/);
  // The blocks go from a minute to five hours.
  await page.locator('.season-hit').nth(2).click();
  await expect(page.locator('.next-for')).toHaveText('for 5 minutes');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.next-for')).toHaveText('for 10 minutes');
  await expect(fact(page, 'How your FTP has moved')).toContainText('give or take');
  await expect(fact(page, 'Your heart at 150 W')).toContainText('bpm');
  await expect(fact(page, 'Your zones')).toContainText(/Endurance\d+ to \d+ W\d+ to \d+ bpm/);
  await expect(fact(page, 'Endurance')).toContainText('Judged by your longest ride lately');
  await page.getByLabel('I want to reach').fill('230');
  await expect(fact(page, 'A goal for your FTP')).toContainText(/\d+ W more, or \d+%/);
  await expect(fact(page, 'A goal for your FTP')).toContainText('With regular training');
  await page.reload();
  await expect(page.getByLabel('I want to reach')).toHaveValue('230');
});

test('predicts a race and says what a goal takes', async ({ app: page }) => {
  await restore(page);
  await page.goto('/#/fitness/races');
  // The race of the plan comes first, and without the times for swimming and running only the ride can be told.
  await expect(page.getByRole('button', { name: 'Olympic triathlon' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.next-for')).toHaveText('Olympic triathlon, the ride');
  await page.getByLabel('400 m swim').fill('8:30');
  await page.getByLabel('10 km run').fill('52:00');
  await expect(page.locator('.next-for')).toHaveText('Olympic triathlon today');
  await expect(page.locator('.hold')).toHaveText(/^[23]:\d\dh$/);
  await expect(page.locator('.splits')).toContainText('Swim 1.5 km34 min2:15 per 100 m');
  await expect(page.locator('.splits')).toContainText(/Run 10 km55 min5:28 per km/);
  await expect(page.getByText(/^On Saturday 17 April: \d:\d\d to \d:\d\d\./)).toBeVisible();
  const before = await page.locator('.hold').textContent();
  await page.getByRole('button', { name: 'Triathlon bike', exact: true }).click();
  await expect(page.locator('.hold')).not.toHaveText(before!);
  await page.getByLabel('I want to finish in').fill('2:40');
  await expect(page.getByText(/^You have to be \d+ minutes faster than today\. That takes an FTP of \d+ instead of \d+ W, 10 km in \d\d:\d\d and 400 m in \d:\d\d, \d+% more power and speed to match\. Until your race/)).toBeVisible();
  await expect(page.locator('.levers li')).toHaveCount(3);

  await page.getByRole('button', { name: 'Alpe d’Huez' }).click();
  await expect(page.locator('.splits')).toContainText('Climb 1120 m');
  await expect(page.locator('.levers li').first()).toContainText('10 W more FTP');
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
  await card.getByRole('button', { name: '10, everything I had' }).click();
  await expect(card).toContainText('It felt harder than it should have.');
  await expect(card).toContainText(/Your next .+ session, on .+, (is a step easier|doesn’t get longer yet)\./);
  await page.goto('/#/plan');
  // The first one of its kind that is still open tells why it isn't what the plan had.
  for (let i = 0; i < 6; i++) {
    const open = page.locator('.plan-row[data-status=open]', { hasText: session.name.split(' ')[0]! });
    if (await open.count()) {
      await expect(open.first()).toContainText(', adjusted');
      await open.first().click();
      break;
    }
    await page.getByRole('button', { name: 'Week after' }).click();
  }
  await expect(page.getByText(/^Derny has adjusted this one: the plan had .+ was too hard\.$/)).toBeVisible();
});

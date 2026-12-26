import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { connect, endAndSave, expect, seconds, test } from './helpers';

const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
/** Sheets open with the next frame, so a moment has to pass. */
const open = async (page: Page, name: string) => {
  await page.getByRole('button', { name, exact: true }).click();
  await seconds(page, 0.1);
};
const row = (page: Page, name: string | RegExp) => page.locator('.plan-row').filter({ hasText: name });

/** The quick way to a plan: a goal, and Next until it can start. */
async function makePlan(page: Page, goal: string, answers: () => Promise<void> = async () => {}) {
  await page.goto('/#/plan');
  await page.getByRole('button', { name: goal }).click();
  await answers();
  await next(page);
  await next(page);
  await next(page);
  await seconds(page, 0.5);
  await page.getByRole('button', { name: 'Start this plan' }).first().click();
  await expect(page.locator('.days')).toBeVisible();
}

test('recommends a plan for an Ironman and puts it on the calendar', async ({ app: page }) => {
  await page.goto('/#/');
  await page.getByRole('link', { name: 'Make a plan' }).click();
  await page.getByRole('button', { name: /^Ironman/ }).click();
  await page.getByLabel('Day of the event').fill('2027-07-04');
  await page.getByLabel('Its name, if you like').fill('Ironman Zürich');
  await expect(page.getByText('27 weeks from now')).toBeVisible();
  await next(page);

  // Twelve hours a week to start from; Saturday down to one hour makes it hard to get there.
  await expect(page.getByText('12 h a week.')).toBeVisible();
  const saturday = page.getByRole('slider', { name: 'Saturday' });
  await saturday.focus();
  for (let i = 0; i < 4; i++) await saturday.press('PageDown');
  await expect(saturday).toHaveAttribute('aria-valuetext', '1 hours');
  await expect(page.getByText('The long ride would need a day with 4 h.')).toHaveCount(0);
  await expect(page.getByText(/^8 h a week\./)).toBeVisible();
  await saturday.press('End');
  await saturday.press('PageDown');
  await expect(page.getByText('Enough for an Ironman.')).toBeVisible();
  await next(page);

  await page.getByRole('button', { name: 'More: training per week' }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'More: training per week' }).click();
  await expect(page.locator('.tune', { hasText: 'Training per week' })).toContainText('5 h');
  for (let i = 0; i < 9; i++) await page.getByRole('button', { name: 'More: longest run' }).click();
  await page.getByRole('switch', { name: /Strength training/ }).click();
  await next(page);
  await seconds(page, 0.5);

  await expect(page.getByRole('heading', { name: 'This fits.' })).toBeVisible();
  const plans = page.getByRole('radio');
  await expect(plans).toHaveCount(3);
  await expect(plans.first()).toContainText('Recommended for you');
  await expect(plans.first()).toBeChecked();
  await expect(plans.first()).toContainText(/5 to 12(\.5)? h a week/);
  await page.getByRole('radio', { name: /Short and sharp/ }).click();
  await expect(page.locator('.velo')).toContainText('Short and sharp');
  await plans.first().click();
  await page.getByRole('button', { name: 'Start this plan' }).first().click();

  await expect(page.getByRole('heading', { name: 'Ironman Zürich' })).toBeVisible();
  await expect(page.getByText('27 weeks to go')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Next week' })).toBeVisible();
  await expect(row(page, 'FTP ramp test')).toBeVisible(); // the FTP was a guess
  await expect(page.locator('.days > li')).toHaveCount(7);
  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(page.getByText('Base, week 2 of 27')).toBeVisible();

  // The questions are gone from the history: back leads to where the way to the plan began.
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Ride this' })).toBeVisible();
  await page.goForward();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ironman Zürich' })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as calendar file' }).click()]);
  expect(file.suggestedFilename()).toBe('derny-plan.ics');
  const ics = readFileSync((await file.path())!, 'utf8');
  expect(ics).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
  expect(ics.match(/BEGIN:VEVENT/g)!.length).toBeGreaterThan(150);
  expect(ics).toContain('SUMMARY:Ironman Zürich\r\n');
  expect(ics).toContain('DTSTART;VALUE=DATE:20270704\r\n');
  for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
});

test('says so when a goal is too big, and offers a smaller one', async ({ app: page }) => {
  await page.goto('/#/plan');
  await page.getByRole('button', { name: /^Ironman/ }).click();
  await page.getByLabel('Day of the event').fill('2027-03-21');
  await next(page);
  await next(page);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'How much time do you have?' })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Day of the event')).toHaveValue('2027-03-21');
  await next(page);
  await next(page);
  await next(page);
  await seconds(page, 0.5);
  await expect(page.getByRole('heading', { name: 'Too much for the time you have.' })).toBeVisible();
  await page.getByRole('button', { name: /^Plan an? .* instead$/ }).click();
  await seconds(page, 0.5);
  await expect(page.getByRole('heading', { name: 'This fits.' })).toBeVisible();
});

test('puts today’s ride on the lap and ticks it off afterwards', async ({ app: page }) => {
  await makePlan(page, 'Get fit and stay fit');
  await page.clock.pauseAt(new Date('2026-12-29T18:00:00')); // the first Tuesday
  await page.goto('/#/');
  await expect(page.getByText('Today in your plan')).toBeVisible();
  const lap = page.getByRole('region', { name: 'Next ride' });
  await expect(lap).toContainText('FTP ramp test');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 11 * 60);
  await endAndSave(page);
  await expect(page.getByText('Part of your plan.')).toBeVisible();
  await page.getByRole('link', { name: 'See your week' }).click();
  await expect(row(page, 'FTP ramp test')).toContainText('11 min done');
  await expect(row(page, 'FTP ramp test').getByRole('img', { name: 'Done' })).toBeVisible();
  await page.goto('/#/');
  await expect(page.getByText('Today in your plan')).toHaveCount(0);
  await expect(page.locator('.week li').nth(1)).toHaveAttribute('aria-label', /^Tuesday: load \d+, 11 min, planned load 30$/);
});

test('logs a swim, moves a ride, eases it, leaves it out, and undoes that', async ({ app: page }) => {
  await makePlan(page, 'Olympic triathlon');
  const swim = row(page, 'Technique swim').first();
  await swim.click();
  await open(page, 'I did this');
  await page.getByLabel('Time').fill('38');
  await page.getByRole('button', { name: '6, hard' }).click();
  await page.getByRole('button', { name: 'Mark as done' }).click();
  await expect(page.getByText('38 min of 45 min, load 44, on Saturday 26 December.')).toBeVisible();
  await seconds(page, 4); // until the message is gone
  await page.getByRole('link', { name: 'Back to the week' }).click();
  await expect(row(page, 'Technique swim').first()).toContainText('38 min done');

  const ride = row(page, 'Long ride');
  const before = (await ride.textContent())!;
  await ride.click();
  await open(page, 'Move');
  await page.getByRole('button', { name: /^Fri 1 Jan/ }).click();
  await expect(page.locator('.next-meta')).toContainText('Fri 1 Jan');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.next-meta')).toContainText('Sat 2 Jan');

  await page.getByRole('button', { name: 'Make it easier' }).click();
  await expect(page.getByText('Made easier. The plan had Long ride')).toBeVisible();
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await page.getByRole('button', { name: 'Leave out' }).click();
  await expect(page.getByText('You left this one out.')).toBeVisible();
  await seconds(page, 8);
  await page.getByRole('link', { name: 'Back to the week' }).click();
  await expect(ride).toContainText('Left out');
  await ride.click();
  await page.getByRole('button', { name: 'Put it back' }).click();
  await seconds(page, 8);
  await page.getByRole('link', { name: 'Back to the week' }).click();
  await expect(ride).toHaveText(before);

  // Anything else counts too, and shows up in the history.
  await open(page, 'Log something else');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByLabel('Name, if you like').fill('Along the lake');
  await page.getByLabel('Time').fill('45');
  await page.getByRole('button', { name: '4, moderate' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.goto('/#/history');
  await expect(page.getByRole('button', { name: /Along the lake/ })).toContainText('Effort 4, load 38');
  await page.getByRole('button', { name: /Along the lake/ }).click();
  await seconds(page, 0.1);
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: /Along the lake/ })).toHaveCount(0);
});

test('plans the rest anew after a long break', async ({ app: page }) => {
  await makePlan(page, 'Half Ironman');
  await page.clock.pauseAt(new Date('2027-01-19T07:00:00'));
  await page.goto('/#/history');
  await page.goto('/#/plan');
  await expect(page.getByText(/of your last \d+ sessions didn’t happen/)).toBeVisible();
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByText(/didn’t happen/)).toHaveCount(0);
  await expect(page.getByText('week 4 of 21')).toBeVisible();

  await page.getByRole('button', { name: 'Adjust the plan' }).click();
  await expect(page.getByText('Keep the plan as it is')).toBeVisible();
  await next(page);
  await next(page);
  await seconds(page, 0.5);
  await expect(page.getByRole('heading', { name: 'The rest of your plan' })).toBeVisible();
  await page.getByRole('button', { name: 'Use this plan' }).first().click();
  await expect(page.getByText('Plan adjusted')).toBeVisible();
  // Still the same season: the weeks behind are there, and so is the event.
  await expect(page.getByText('week 4 of 21')).toBeVisible();

  await open(page, 'End the plan');
  await page.getByRole('dialog').getByRole('button', { name: 'End the plan' }).click();
  await expect(page.getByRole('heading', { name: 'What are you training for?' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('week 4 of 21')).toBeVisible();
});

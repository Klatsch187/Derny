import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { connect, endAndSave, expect, seconds, test } from './helpers';

const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
/** Sheets open with the next frame, so a moment has to pass. */
const open = async (page: Page, name: string) => {
  await page.getByRole('button', { name, exact: true }).click();
  await seconds(page, 0.1);
};
/** Waits for a message and until it is gone. It comes a moment after the change it is about, and only leaves when the clock goes on. */
const message = async (page: Page, text: string) => {
  await expect(page.locator('.toast')).toContainText(text);
  await seconds(page, 8);
  await expect(page.locator('.toast')).toHaveCount(0);
};
const more = (page: Page, what: string) => page.getByRole('button', { name: `More: ${what}`, exact: true }).click();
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
  await page.getByRole('button', { name: 'Start', exact: true }).first().click();
  await expect(page.locator('.days')).toBeVisible();
}

test('recommends a plan for an Ironman and puts it on the calendar', async ({ app: page }) => {
  await page.goto('/#/');
  await page.getByRole('link', { name: 'Make a plan' }).click();
  await page.getByRole('button', { name: /^Ironman/ }).click();
  await page.getByLabel('Day', { exact: true }).fill('2027-07-04');
  await page.getByLabel('Name', { exact: true }).fill('Ironman Zürich');
  await expect(page.getByText('27 weeks: ')).toBeVisible();
  await next(page);

  // Twelve hours a week to start from; Saturday down to one hour makes it hard to get there.
  const time = page.locator('.setup > .facts');
  await expect(time).toHaveText('12:00h a week9h at least12h is good4 hlong ride');
  const saturday = page.getByRole('slider', { name: 'Saturday' });
  await saturday.focus();
  for (let i = 0; i < 4; i++) await saturday.press('PageDown');
  await expect(saturday).toHaveAttribute('aria-valuetext', '1 hours');
  await expect(time).toContainText('8:00h a week');
  await saturday.press('End');
  await saturday.press('PageDown');
  await expect(time).toContainText('12:00h a week');
  for (let i = 0; i < 2; i++) await more(page, 'upper body');
  await more(page, 'leg days');
  await next(page);

  for (let i = 0; i < 4; i++) await more(page, 'per week');
  await expect(page.locator('.tune', { hasText: 'Per week' })).toContainText('5 h');
  for (let i = 0; i < 9; i++) await more(page, 'longest run');
  await next(page);
  await seconds(page, 0.5);

  await expect(page.getByRole('heading', { name: 'It fits' })).toBeVisible();
  await expect(page.getByText('Easy after the leg day.')).toBeVisible();
  const plans = page.getByRole('radio');
  await expect(plans).toHaveCount(3);
  await expect(plans.first()).toContainText('Recommended');
  await expect(plans.first()).toBeChecked();
  await expect(plans.first()).toContainText(/5–12(\.5)? h a week/);
  await page.getByRole('radio', { name: /Short and sharp/ }).click();
  await expect(page.locator('.velo')).toContainText('Short and sharp');
  await plans.first().click();
  await page.getByRole('button', { name: 'Start', exact: true }).first().click();

  await expect(page.getByRole('heading', { name: 'Ironman Zürich' })).toBeVisible();
  await expect(page.getByText('27 weeks to go')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Next week' })).toBeVisible();
  await expect(row(page, 'FTP ramp test')).toBeVisible(); // the FTP was a guess
  await expect(page.locator('.days > li')).toHaveCount(await page.locator('.days > li:has(.plan-row)').count()); // no days off
  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(page.getByText('Base 2/27')).toBeVisible();

  // The questions are gone from the history: back leads to where the way to the plan began.
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Ride this' })).toBeVisible();
  await page.goForward();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ironman Zürich' })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Calendar' }).click()]);
  expect(file.suggestedFilename()).toBe('derny-plan.ics');
  const ics = readFileSync((await file.path())!, 'utf8');
  expect(ics).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
  expect(ics.match(/BEGIN:VEVENT/g)!.length).toBeGreaterThan(150);
  expect(ics).toContain('SUMMARY:Ironman Zürich\r\n');
  expect(ics).toContain('DTSTART;VALUE=DATE:20270704\r\n');
  for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
});

test('plans around strength training, and ticks it off with one tap', async ({ app: page }) => {
  await page.goto('/#/plan');
  await page.getByRole('button', { name: 'Raise my FTP' }).click();
  await next(page);
  await expect(page.getByRole('heading', { name: 'Days' })).toHaveCount(0);
  for (let i = 0; i < 2; i++) await more(page, 'leg days');
  for (let i = 0; i < 2; i++) await more(page, 'upper body');
  await expect(page.locator('.tune', { hasText: 'Leg days' })).toContainText('2 a week');
  await page.getByRole('button', { name: 'I pick', exact: true }).click();

  // Derny's own choice is the start, and a tap changes a day.
  const week = page.getByRole('group', { name: 'Days with strength training' });
  await expect(week.getByRole('button', { name: /: legs$/ })).toHaveCount(2);
  await expect(week.getByRole('button', { name: /: upper body$/ })).toHaveCount(2);
  const wish = { Monday: 'legs', Tuesday: 'none', Wednesday: 'upper body', Thursday: 'none', Friday: 'legs', Saturday: 'none', Sunday: 'upper body' };
  for (const [day, what] of Object.entries(wish)) {
    const button = week.getByRole('button', { name: new RegExp(`^${day}`) });
    for (let i = 0; i < 2 && !(await button.getAttribute('aria-label'))!.endsWith(`: ${what}`); i++) await button.click();
    await expect(button).toHaveAccessibleName(`${day}: ${what}`);
  }
  await next(page);
  await next(page);
  await seconds(page, 0.5);
  // Legs on Friday are in the way of the long ride on Saturday, and Derny knows where they wouldn't be.
  await expect(page.getByText(/^The long ride comes right after a leg day\. \w+day and \w+day would be better\.$/)).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Derny picks', exact: true }).click();
  await expect(week).toHaveCount(0);
  await next(page);
  await next(page);
  await seconds(page, 0.5);
  await expect(page.getByText('Easy after every leg day.')).toBeVisible();
  await expect(page.locator('.setup-weeks').getByText('4 strength').first()).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).first().click();
  await expect(row(page, 'Leg day')).toHaveCount(2);
  await expect(row(page, 'Upper body')).toHaveCount(2);
  await expect(row(page, 'Upper body').first()).toHaveText('Upper body60 min');
  // Nothing to tick off before its day.
  await expect(page.getByRole('button', { name: /^Tick off/ })).toHaveCount(0);

  await page.clock.pauseAt(new Date('2027-01-03T20:00:00')); // the first Sunday
  await page.goto('/#/history');
  await page.goto('/#/plan');
  await page.getByRole('button', { name: 'Tick off Leg day' }).first().click();
  await expect(row(page, 'Leg day').first()).toContainText(/60 minload \d+/);
  await page.getByRole('button', { name: 'Tick off Upper body' }).first().click();
  await expect(row(page, 'Upper body').first()).toHaveText('Upper body60 min');
  await expect(row(page, 'Upper body').first().getByRole('img', { name: 'Done' })).toBeVisible();
  await expect(page.locator('.toast')).toContainText('Upper body is done');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'Upper body').first()).toContainText('Missed');
  await page.goto('/#/history');
  await expect(page.getByRole('button', { name: /Leg day/ })).toContainText(/7\/10load \d+/);
});

test('says so when a goal is too big, and offers a smaller one', async ({ app: page }) => {
  await page.goto('/#/plan');
  await page.getByRole('button', { name: /^Ironman/ }).click();
  await page.getByLabel('Day', { exact: true }).fill('2027-03-21');
  await next(page);
  await next(page);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Time in a normal week' })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue('2027-03-21');
  await next(page);
  await next(page);
  await next(page);
  await seconds(page, 0.5);
  await expect(page.getByRole('heading', { name: 'Too little time' })).toBeVisible();
  await page.getByRole('button', { name: /instead$/ }).click();
  await seconds(page, 0.5);
  await expect(page.getByRole('heading', { name: 'It fits' })).toBeVisible();
});

test('puts today’s ride on the lap and ticks it off afterwards', async ({ app: page }) => {
  await makePlan(page, 'Get fit and stay fit');
  await page.clock.pauseAt(new Date('2026-12-29T18:00:00')); // the first Tuesday
  await page.goto('/#/');
  const lap = page.getByRole('region', { name: 'Next ride' });
  await expect(lap.getByText('Today')).toBeVisible();
  await expect(lap).toContainText('FTP ramp test');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 11 * 60);
  await endAndSave(page);
  await page.goto('/#/plan');
  await expect(row(page, 'FTP ramp test')).toContainText('11 min');
  await expect(row(page, 'FTP ramp test').getByRole('img', { name: 'Done' })).toBeVisible();
  await page.goto('/#/');
  await expect(lap.getByText('Today')).toHaveCount(0);
  await expect(page.locator('.week li').nth(1)).toHaveAttribute('aria-label', /^Tuesday: load \d+, 11 min, planned load 30$/);
});

test('logs a swim, moves a ride, eases it, leaves it out, and undoes that', async ({ app: page }) => {
  await makePlan(page, 'Olympic triathlon');
  const swim = row(page, 'Technique swim').first();
  await swim.click();
  await open(page, 'Mark done');
  await page.getByLabel('Time').fill('38');
  await page.getByRole('button', { name: '6, hard' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('38 min of 45 min, load 44, Sat 26 Dec')).toBeVisible();
  await message(page, 'is done');
  await page.goto('/#/plan');
  await expect(row(page, 'Technique swim').first()).toContainText('38 min');

  const ride = row(page, 'Long ride');
  const before = (await ride.textContent())!;
  await ride.click();
  await open(page, 'Move');
  await page.getByRole('button', { name: /^Fri 1 Jan/ }).click();
  await expect(page.locator('.next-meta')).toContainText('Fri 1 Jan');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.next-meta')).toContainText('Sat 2 Jan');

  await page.getByRole('button', { name: 'Easier' }).click();
  await expect(page.locator('.notice').getByText(/^Was Long ride, /)).toBeVisible();
  await page.locator('.notice').getByRole('button', { name: 'Undo' }).click();
  await open(page, 'Skip');
  await page.getByRole('button', { name: /^Just skip it/ }).click();
  await expect(page.locator('.notice').getByText('Skipped')).toBeVisible();
  await message(page, 'Skipped');
  await page.goto('/#/plan');
  await expect(ride).toContainText('Skipped');
  await ride.click();
  await page.getByRole('button', { name: 'Put back' }).click();
  await expect(page.locator('.notice').getByText('Skipped')).toHaveCount(0);
  await page.goto('/#/plan');
  await expect(ride).toHaveText(before);

  // Anything else counts too, and shows up in the history.
  await open(page, 'Log');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('Along the lake');
  await page.getByLabel('Time').fill('45');
  await page.getByRole('button', { name: '4, moderate' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.goto('/#/history');
  await expect(page.getByRole('button', { name: /Along the lake/ })).toContainText('4/10load 38');
  await page.getByRole('button', { name: /Along the lake/ }).click();
  await seconds(page, 0.1);
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: /Along the lake/ })).toHaveCount(0);
});

test('offers another day for a ride that falls out, or a shorter one', async ({ app: page }) => {
  await page.goto('/#/plan');
  await page.getByRole('button', { name: 'Raise my FTP' }).click();
  await next(page);
  // Wednesday has an hour too, in case Tuesday or Thursday doesn't work out.
  const wednesday = page.getByRole('slider', { name: 'Wednesday' });
  await wednesday.focus();
  await wednesday.press('Home');
  await wednesday.press('PageUp');
  await expect(wednesday).toHaveAttribute('aria-valuetext', '1 hours');
  await next(page);
  await next(page);
  await seconds(page, 0.5);
  await page.getByRole('button', { name: 'Start', exact: true }).first().click();
  await expect(page.locator('.days')).toBeVisible();
  await page.clock.pauseAt(new Date('2026-12-29T18:00:00')); // the first Tuesday, with the ramp test
  await page.goto('/#/');
  const lap = page.getByRole('region', { name: 'Next ride' });
  await expect(lap).toContainText('FTP ramp test');
  await open(page, 'Not today');
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Instead of FTP ramp test' })).toBeVisible();
  const day = sheet.locator('.way').first();
  await expect(day).toHaveText(/^(Tomorrow|\w+day)\d:\d\d of \d:\d\d hload \d+ of \d+$/);
  await day.click();
  await expect(page.locator('.toast')).toContainText(/^Moved to \w+ \d+ \w+/);
  await expect(lap.getByText('Best now')).toBeVisible();
  await expect(lap).not.toContainText('FTP ramp test');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(lap).toContainText('FTP ramp test');

  // A day later the test is missing, and there is time for it.
  await page.clock.pauseAt(new Date('2026-12-30T17:00:00'));
  await page.goto('/#/history');
  await page.goto('/#/plan');
  await expect(row(page, 'FTP ramp test')).toContainText('Missed');
  await row(page, 'FTP ramp test').click();
  await open(page, 'Make up for it');
  await expect(sheet.getByRole('heading', { name: 'Make up for FTP ramp test' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^Leave it/ })).toBeVisible();
  await sheet.getByRole('button', { name: /^Today/ }).click();
  await message(page, 'Moved to Wed 30 Dec');
  await page.goto('/#/');
  await expect(lap.getByText('Today')).toBeVisible();
  await expect(lap).toContainText('FTP ramp test');

  // Thursday has intervals. Thirty minutes of them are better than none.
  await page.clock.pauseAt(new Date('2026-12-31T18:00:00'));
  await page.goto('/#/history');
  await page.goto('/#/');
  await expect(lap.getByText('Today')).toBeVisible();
  const planned = (await lap.locator('.next-meta').textContent())!;
  await page.getByRole('button', { name: '30 minutes' }).click();
  await expect(lap.locator('.next-meta')).toContainText('30 min');
  await page.getByRole('button', { name: '30 minutes' }).click();
  await expect(lap.locator('.next-meta')).toHaveText(planned);
  await page.getByRole('button', { name: '30 minutes' }).click();
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 29 * 60);
  await endAndSave(page);
  await page.goto('/#/plan');
  const done = page.locator('.days > li[data-today] .plan-row').filter({ has: page.getByRole('img', { name: 'Done' }) });
  await expect(done).toContainText('29 min');
  await done.click();
  // The plan has what was ridden, and still knows what it was.
  await expect(page.getByText(/^29 min of 30 min/)).toBeVisible();
});

test('plans the rest anew after a long break', async ({ app: page }) => {
  await makePlan(page, 'Half Ironman');
  await page.clock.pauseAt(new Date('2027-01-19T07:00:00'));
  await page.goto('/#/history');
  await page.goto('/#/plan');
  await expect(page.getByText(/^\d+ of \d+ sessions missed$/)).toBeVisible();
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByText(/sessions missed/)).toHaveCount(0);
  await expect(page.getByText('4/21')).toBeVisible();

  await page.getByRole('button', { name: 'Adjust', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await next(page);
  await next(page);
  await seconds(page, 0.5);
  await expect(page.getByRole('heading', { name: 'The rest of your plan' })).toBeVisible();
  await page.getByRole('button', { name: 'Use it' }).first().click();
  await expect(page.getByText('Plan adjusted')).toBeVisible();
  // Still the same season: the weeks behind are there, and so is the event.
  await expect(page.getByText('4/21')).toBeVisible();

  await open(page, 'End');
  await page.getByRole('dialog').getByRole('button', { name: 'End plan' }).click();
  await expect(page.getByRole('heading', { name: 'What are you training for?' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('4/21')).toBeVisible();
});

import { readFileSync } from 'node:fs';
import { Decoder, Stream } from '@garmin/fitsdk';
import { connect, endAndSave, expect, seconds, targets, test, writeWorkout } from './helpers';

const WORKOUT = '1m 50%\n2x 1m 100% @95 "Go", 30s 50%\n1m 50-40%'; // 5 minutes; FTP is 200 W

test('rides a custom workout on the KICKR from start to file export', async ({ app: page }) => {
  await writeWorkout(page, 'Short one', WORKOUT);
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await expect(page.getByText('KICKR CORE 2 A1B2')).toBeVisible();
  await connect(page, 'Heart rate');
  await expect(page.getByText('60 bpm, battery 77%')).toBeVisible();

  // Trainer handshake: request control, then start.
  expect(await page.evaluate(() => window.fake.kickr.log.slice(0, 2).map((l) => l.bytes))).toEqual([[0], [7]]);

  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText('Start pedalling')).toBeVisible();
  await seconds(page, 5);
  await expect(page.getByText('Start pedalling')).toBeVisible();
  expect(await targets(page)).toEqual([100]);

  await page.evaluate(() => {
    window.fake.pedal(92);
    window.fake.strap.bpm = 120;
  });
  await seconds(page, 30);
  await expect(page.locator('.now-step')).toContainText('Recovery');
  // The trainer holds the watts, so the cadence is what counts.
  await expect(page.locator('.now-big')).toHaveText('Cadence 92');
  await expect(page.locator('.now-main')).toContainText('hold 74 to 102 rpm');
  await expect(page.locator('.now-body')).toContainText('100W, target 100');
  await expect(page.locator('.now-body')).toContainText('120bpm, zone 2');
  await expect(page.locator('.now-next')).toHaveText('Then 1 min at 200 W');

  await seconds(page, 36);
  expect((await targets(page)).at(-1)).toBe(200);
  await expect(page.locator('.now-step')).toHaveText('Go');
  await expect(page.locator('.now-main')).toContainText('hold 90 to 100 rpm');
  await seconds(page, 25);
  await expect(page.locator('.now-step')).toHaveText('Threshold1 of 2');

  await seconds(page, 35);
  expect((await targets(page)).at(-1)).toBe(100);
  await page.getByRole('button', { name: 'Harder' }).click();
  await seconds(page, 1);
  expect((await targets(page)).at(-1)).toBe(102);
  await page.getByRole('button', { name: 'Easier' }).click();

  await seconds(page, 185);
  await expect(page.getByText('Workout complete')).toBeVisible();
  await endAndSave(page);

  await expect(page.getByRole('heading', { level: 1, name: 'Short one' })).toBeVisible();
  await expect(page.locator('.facts')).toContainText('120bpm average');
  await expect(page.locator('.laps').first().locator('tbody tr')).toHaveCount(7); // 6 steps and the extra time
  await expect(page.locator('.laps').first()).toContainText('Threshold1:00200');
  // The flywheel is let go at the end.
  expect(await page.evaluate(() => window.fake.kickr.log.at(-1)!.bytes)).toEqual([0x11, 0, 0, 0, 0, 40, 51]);

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save .fit' }).click()]);
  expect(download.suggestedFilename()).toBe('2026-12-26-short-one.fit');
  const decoder = new Decoder(Stream.fromByteArray([...readFileSync(await download.path())]));
  expect(decoder.checkIntegrity()).toBe(true);
  const { messages, errors } = decoder.read();
  expect(errors).toEqual([]);
  expect(messages.recordMesgs!.length).toBeGreaterThan(300);
  expect(messages.sessionMesgs![0]).toMatchObject({ sport: 'cycling', avgHeartRate: 120, avgCadence: 92 });
});

test('pauses when the legs stop and eases back in', async ({ app: page }) => {
  await writeWorkout(page, 'Steady', '10m 100%');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 30);
  await page.evaluate(() => window.fake.stop());
  await seconds(page, 8);
  await expect(page.getByText('You stopped pedalling')).toBeVisible();
  expect((await targets(page)).at(-1)).toBe(90);
  await seconds(page, 60);
  const before = await page.locator('.ride-title').textContent();

  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 3);
  await expect(page.locator('.now-time')).toBeVisible();
  expect(before).toContain('to go');
  const t = await targets(page);
  expect(t.at(-1)).toBeGreaterThan(90);
  expect(t.at(-1)).toBeLessThan(200);
  await seconds(page, 8);
  expect((await targets(page)).at(-1)).toBe(200);
});

test('gets the trainer back after a dropout and sends the current target again', async ({ app: page }) => {
  await writeWorkout(page, 'Two steps', '1m 60%\n5m 90%');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 55);
  await page.evaluate(() => {
    window.fake.kickr.outOfRange = true;
    window.fake.kickr.lose();
  });
  await seconds(page, 9);
  await expect(page.getByRole('alert')).toContainText('Lost the trainer');
  await page.evaluate(() => {
    window.fake.kickr.outOfRange = false;
    window.fake.kickr.log.length = 0;
  });
  await seconds(page, 10);
  await expect(page.getByRole('alert')).toBeHidden();
  // Control has to be asked for again, and the step has changed in the meantime.
  expect(await page.evaluate(() => window.fake.kickr.log.map((l) => l.bytes[0]).slice(0, 3))).toEqual([0, 7, 5]);
  await seconds(page, 8);
  expect((await targets(page)).at(-1)).toBe(180);
  await expect(page.locator('.now-body')).toContainText('180W, target 180');
});

test('shows when the legs are too slow or too fast, and lets go before they stall', async ({ app: page }) => {
  await writeWorkout(page, 'Steady', '20m 90% @90');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText('you hold the cadence')).toBeVisible();
  const field = page.locator('.ride .infield');
  const colour = () => field.locator('.infield-flood').evaluate((e) => getComputedStyle(e).getPropertyValue('--flood').trim());
  await page.evaluate(() => window.fake.pedal(91));
  await seconds(page, 20);
  await expect(page.locator('.now-main')).toContainText('hold 85 to 95 rpm');
  expect(await colour()).toBe('#f3de24');

  await page.evaluate(() => window.fake.pedal(78));
  await seconds(page, 2);
  await expect(page.locator('.now-main')).toContainText('hold 85 to 95 rpm'); // not at every wobble
  await seconds(page, 6);
  await expect(page.locator('.now-main')).toContainText('Faster, at least 85');
  expect(await colour()).toBe('#10171a');

  await page.evaluate(() => window.fake.pedal(102));
  await seconds(page, 10);
  await expect(page.locator('.now-main')).toContainText('Slower, at most 95');
  expect(await colour()).toBe('#eff3f1');

  await page.evaluate(() => window.fake.pedal(90));
  await seconds(page, 5);
  await expect(page.locator('.now-main')).toContainText('hold 85 to 95 rpm');
  expect(await colour()).toBe('#f3de24');

  // About to stall: the trainer lets go, and builds up again once the legs turn.
  await page.evaluate(() => window.fake.pedal(42));
  await seconds(page, 6);
  await expect(page.locator('.now-main')).toContainText('Lighter for a moment');
  expect((await targets(page)).at(-1)).toBe(81);
  await page.evaluate(() => window.fake.pedal(90));
  await seconds(page, 12);
  expect((await targets(page)).at(-1)).toBe(180);
  await expect(page.locator('.now-main')).toContainText('hold 85 to 95 rpm');

  // With the resistance in the rider's own hands, the watts are the thing to watch.
  await page.getByRole('switch').click();
  await seconds(page, 5);
  await expect(page.locator('.now-big')).toContainText('Power');
  await expect(page.locator('.now-main')).toContainText('target 180');
  await expect(page.locator('.now-body')).toContainText('90rpm');
});

test('keeps its colour if the rider wants no light for the cadence', async ({ app: page }) => {
  await page.goto('/#/settings');
  await page.getByRole('switch', { name: 'Show my cadence as light' }).click();
  await writeWorkout(page, 'Steady', '20m 90% @90');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal(70));
  await seconds(page, 20);
  await expect(page.locator('.now-main')).toContainText('Faster, at least 85');
  expect(await page.locator('.ride .infield-flood').evaluate((e) => getComputedStyle(e).getPropertyValue('--flood').trim())).toBe('#f3de24');
});

test('reconnects when the data goes quiet although the link looks fine', async ({ app: page }) => {
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 20);
  await page.evaluate(() => {
    window.fake.kickr.log.length = 0;
    window.fake.kickr.mute = true;
  });
  await seconds(page, 8);
  await page.evaluate(() => (window.fake.kickr.mute = false));
  await seconds(page, 6);
  const ops = await page.evaluate(() => window.fake.kickr.log.map((l) => l.bytes[0]));
  const again = ops.indexOf(0); // control was asked for on the new connection, and the target sent
  expect(again).toBeGreaterThanOrEqual(0);
  expect(ops.slice(again, again + 3)).toEqual([0, 7, 5]);
  await expect(page.locator('.now-time')).toBeVisible();
});

test('says it again when a command gets lost or another app interferes', async ({ app: page }) => {
  await writeWorkout(page, 'Two steps', '1m 60%\n10m 90%');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 50);
  await page.evaluate(() => (window.fake.kickr.loseWrites = 1)); // the one that starts the second step
  await seconds(page, 13);
  expect(await page.evaluate(() => window.fake.kickr.load.watts)).toBe(120);
  await seconds(page, 6);
  expect(await page.evaluate(() => window.fake.kickr.load.watts)).toBe(180);

  await page.evaluate(() => {
    window.fake.kickr.controlled = false;
    window.fake.kickr.load = { kind: 'grade', grade: 3 };
  });
  await seconds(page, 25);
  expect(await page.evaluate(() => window.fake.kickr.load)).toEqual({ kind: 'power', watts: 180 });
  await expect(page.getByRole('alert')).toBeHidden();
});

test('leaves the trainer alone after the ride', async ({ app: page }) => {
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await seconds(page, 2);
  expect(await page.evaluate(() => window.fake.kickr.load.kind)).toBe('power');
  await page.getByRole('button', { name: 'Close' }).click(); // before the first pedal stroke
  await seconds(page, 2);
  expect(await page.evaluate(() => window.fake.kickr.load)).toEqual({ kind: 'grade', grade: 0 });
  const sent = await page.evaluate(() => window.fake.kickr.log.length);
  await seconds(page, 120);
  expect(await page.evaluate(() => window.fake.kickr.log.length)).toBe(sent);
});

test('reads a strap that is paired with the trainer', async ({ app: page }) => {
  await page.evaluate(() => (window.fake.kickr.bridge = 118));
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await seconds(page, 2);
  await expect(page.getByText('118 bpm, passed on by the trainer')).toBeVisible();
  await page.evaluate(() => window.fake.pedal());
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await seconds(page, 15);
  await expect(page.locator('.now-body')).toContainText('118bpm');
});

test('takes the heart rate from a COROS watch', async ({ app: page }) => {
  await writeWorkout(page, 'With the watch', '10m 60%');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  const row = page.locator('.device').nth(1);
  await expect(row).toContainText('Strap or watch');
  await page.evaluate(() => (window.fake.heart = 'watch'));
  await connect(page, 'Heart rate');
  await expect(row).toContainText('COROS PACE 3 1A2B3C');
  await expect(row).toContainText('Connected');

  // The watch only sends something once the rider tells it to.
  await seconds(page, 6);
  await expect(row).toContainText('No heartbeat yet');
  await expect(row.getByRole('status')).toContainText('Hold the back button on the watch and open “Broadcast HR”.');
  await page.evaluate(() => (window.fake.watch.broadcasting = true));
  await seconds(page, 2);
  await expect(row).toContainText('72 bpm, battery 54%');
  await expect(row.getByRole('status')).toHaveCount(0);

  await page.evaluate(() => {
    window.fake.pedal();
    window.fake.watch.bpm = 134;
  });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await seconds(page, 60);
  await expect(page.locator('.now-body')).toContainText('134bpm');
  await page.evaluate(() => (window.fake.watch.broadcasting = false));
  await seconds(page, 7);
  await expect(page.locator('.now-body')).toContainText('–open Broadcast HR');
  await page.evaluate(() => (window.fake.watch.broadcasting = true));
  await seconds(page, 30);
  await expect(page.locator('.now-body')).toContainText('134bpm');
  await endAndSave(page);
  await expect(page.locator('.facts')).toContainText('134bpm average');
});

test('helps when a strap or watch is not in the list', async ({ app: page }) => {
  await page.getByRole('button', { name: 'Ride this' }).click();
  await page.evaluate(() => (window.fake.cancelNext = true));
  await connect(page, 'Heart rate');
  const row = page.locator('.device').nth(1);
  await expect(row.getByRole('status')).toContainText('A COROS watch only talks to one device at a time');
  await expect(row.getByRole('alert')).toHaveCount(0);
  await connect(page, 'Heart rate');
  await expect(row).toContainText('60 bpm, battery 77%');
  await expect(row.getByRole('status')).toHaveCount(0);
});

test('takes cadence from the crank data when the trainer leaves it out', async ({ app: page }) => {
  await page.evaluate(() => (window.fake.kickr.withCadence = false));
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.evaluate(() => window.fake.pedal(80));
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await seconds(page, 12);
  await expect(page.locator('.now-main')).toContainText('80');
});

test('explains why it cannot connect, and cancelling the picker is fine', async ({ app: page }) => {
  await page.getByRole('button', { name: 'Ride this' }).click();
  await page.evaluate(() => (window.fake.cancelNext = true));
  await connect(page, 'KICKR');
  await expect(page.locator('.device').first()).toContainText('Not connected');

  await page.evaluate(() => (window.fake.turnedOff = true));
  await connect(page, 'KICKR');
  await expect(page.locator('.device').first()).toContainText('Bluetooth is off');
  await page.evaluate(() => (window.fake.turnedOff = false));

  await page.evaluate(() => (window.fake.kickr.refuseControl = true));
  await connect(page, 'KICKR');
  await expect(page.locator('.device').first()).toContainText('Another app is controlling the trainer');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();

  await page.evaluate(() => (window.fake.kickr.refuseControl = false));
  await connect(page, 'KICKR');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled();
  // Any KICKR shows up in the picker, whatever it advertises.
  const [first] = await page.evaluate(() => window.fake.requests);
  expect(first!.filters).toContainEqual({ namePrefix: 'KICKR' });
});

test('picks up a ride that was cut off', async ({ app: page }) => {
  await writeWorkout(page, 'Cut off', '10m 70%');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 95);
  page.on('dialog', (d) => void d.accept());
  await page.goto('about:blank');
  await page.goto('/');
  await expect(page.getByText('was cut off after 1:3')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Paused')).toBeVisible();
  await connect(page, 'KICKR');
  await page.evaluate(() => window.fake.pedal());
  await page.getByRole('button', { name: 'Resume' }).click();
  await seconds(page, 20);
  expect((await targets(page)).at(-1)).toBe(140);
  await endAndSave(page);
  await expect(page.locator('.facts')).toContainText(/1:5\d ?ridden/);
  await page.goto('/#/');
  await expect(page.getByText('was cut off')).toBeHidden();
});

test('suggests a new FTP after a ramp test', async ({ app: page }) => {
  await page.goto('/#/workouts/ftp-ramp');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 5 * 60 + 10 * 60 + 5); // stops in the minute at 300 W, after a full one at 280 W
  await page.evaluate(() => window.fake.stop());
  await seconds(page, 8);
  await endAndSave(page);
  await expect(page.getByText(/This test puts your FTP at 21\d W/)).toBeVisible();
  await page.getByRole('button', { name: /^Use 21\d W$/ }).click();
  await expect(page.getByText('That is what Derny already uses.')).toBeVisible();
});

test('lets the rider take over from the target', async ({ app: page }) => {
  await writeWorkout(page, 'With a free part', '1m 60%\n2m free');
  await page.getByRole('button', { name: 'Ride this' }).click();
  await connect(page, 'KICKR');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.evaluate(() => window.fake.pedal());
  await seconds(page, 20);
  await page.getByRole('switch', { name: 'Trainer holds the target' }).click();
  await seconds(page, 1);
  expect(await page.evaluate(() => window.fake.kickr.load)).toEqual({ kind: 'grade', grade: 0 });
  await page.getByRole('button', { name: 'Steeper' }).click();
  await seconds(page, 1);
  expect(await page.evaluate(() => window.fake.kickr.load)).toEqual({ kind: 'grade', grade: 0.5 });
  await page.getByRole('switch').first().click();
  await seconds(page, 10);
  expect((await targets(page)).at(-1)).toBe(120);
  await seconds(page, 35);
  await expect(page.locator('.now-step')).toContainText('Free ride');
  expect(await page.evaluate(() => window.fake.kickr.load.kind)).toBe('grade');
});

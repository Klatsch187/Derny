// Rides a workout in the installed app on an Android emulator, against the KICKR from kickr.py.
// Everything in between is real: the app, Android's Bluetooth, its permission and save dialogs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Decoder, Stream } from '@garmin/fitsdk';
import { _android } from '@playwright/test';
import { STRAVA_CONNECTION } from '../../src/lib/features.ts';

// A link that opens another app leaves the page where it is, but Playwright would wait for the page to go.
process.env.PLAYWRIGHT_SKIP_NAVIGATION_CHECK = '1';

const APP = 'io.github.klatsch187.derny';
const TWIN = `${APP}.twin`; // another app, as far as Android is concerned
const [twinApk, releaseApk] = process.argv.slice(2);
const OUT = 'tests/android/out';
mkdirSync(OUT, { recursive: true });

const adb = (...a) => execFileSync('adb', a, { maxBuffer: 64e6, timeout: 60_000 });
const shell = (cmd) => adb('shell', cmd).toString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kickr = async (what = 'state', method = 'POST') => {
  const r = await fetch(`http://127.0.0.1:9100/${what}`, { method: what === 'state' ? 'GET' : method });
  return what === 'state' ? r.json() : r.text();
};
let n = 0;
const shot = (name) => writeFileSync(`${OUT}/${String(++n).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p'));

async function until(what, check, seconds = 20) {
  let last;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(300)) {
    try {
      if ((last = await check())) return last;
    } catch (e) {
      last = e;
    }
  }
  throw new Error(`Waited ${seconds} s in vain for: ${what}. Last: ${last instanceof Error ? last.message : JSON.stringify(last)}`);
}

/** Everything with a label on the screen, also outside the web page: [label, x, y]. */
const labels = () =>
  [...adb('exec-out', 'uiautomator', 'dump', '/dev/tty').toString().matchAll(/<node [^>]*>/g)].flatMap(([node]) => {
    const label = node.match(/ text="([^"]*)"/)?.[1] || node.match(/ content-desc="([^"]*)"/)?.[1];
    const b = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    return label && b ? [[label, (+b[1] + +b[3]) / 2, (+b[2] + +b[4]) / 2]] : [];
  });

/** Waits for a label and returns its place. */
const find = (text, seconds = 25) =>
  until(`${text} on the screen`, () => {
    const all = labels();
    const hit = all.find(([label]) => text.test(label));
    if (hit) return [hit[1], hit[2]];
    // A busy emulator complains about its own apps right after the start.
    const wait = all.some(([label]) => /responding/.test(label)) && all.find(([label]) => /^wait$/i.test(label));
    if (wait) shell(`input tap ${wait[1]} ${wait[2]}`);
    throw new Error(`there is only ${all.map(([label]) => label.slice(0, 40)).join(' | ')}`);
  }, seconds);

/** Taps something outside the web page, like a button in a system dialog. */
async function tapSystem(text) {
  const [x, y] = await find(text);
  shell(`input tap ${x} ${y}`);
}

const inFront = (app = APP) => shell('dumpsys activity activities | grep -E "topResumedActivity|ResumedActivity"').includes(app);

let device;
async function open(app = APP) {
  shell(`am start -W -n ${app}/${APP}.MainActivity`);
  device ??= (await _android.devices())[0];
  // Shortly after a restart, Playwright can still hand out the page of the process that is gone.
  const page = await until('the page of the app', async () => {
    const page = await (await device.webView({ pkg: app })).page();
    await page.evaluate(() => true);
    return page;
  });
  page.setDefaultTimeout(20_000);
  page.on('console', (m) => m.type() === 'error' && console.log('  [page]', m.text()));
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  return page;
}

const steps = [];
const step = async (name, fn) => {
  const from = Date.now();
  let timer;
  try {
    await Promise.race([fn(), new Promise((_, no) => (timer = setTimeout(no, 180_000, new Error('This step takes too long.'))))]);
  } catch (e) {
    console.log(`✗ ${name}`);
    shot('failed');
    throw e;
  } finally {
    clearTimeout(timer);
  }
  steps.push(name);
  console.log(`✓ ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
};

let page = await open();
/** The page is neither zoomed nor wider than the screen. */
const fits = async () => assert.deepEqual(await page.evaluate(() => [visualViewport.scale, Math.max(0, document.documentElement.scrollWidth - innerWidth)]), [1, 0]);
const row = (name) => page.locator('.device', { hasText: name }).first();
const button = (name, exact = true) => page.getByRole('button', { name, exact });

await step('opens as an app', async () => {
  await button('Ride this').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await sleep(800);
  shot('home');
  console.log('  web view', await page.evaluate(() => navigator.userAgent.match(/Chrome\/[\d.]+/)[0]), JSON.stringify(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])));
  await fits();
});

await step('saves a custom workout', async () => {
  await page.evaluate(() => (location.hash = '/workouts/new'));
  await page.getByLabel('Workout steps, one per line').fill('40s 50%\n1m 100% "Go"\n40s 60%\n5m 50%');
  await page.getByLabel('Name', { exact: true }).fill('Emulator');
  await button('Save').click();
  await page.getByRole('heading', { level: 1, name: 'Emulator' }).waitFor();
});

await step('asks for permission, finds the KICKR and connects', async () => {
  await button('Ride this').click();
  await row('KICKR').getByRole('button', { name: 'Connect' }).click();
  await sleep(1500);
  shot('permission');
  await tapSystem(/^Allow$/);
  await button('KICKR CORE 2 A1B2', false).waitFor();
  await sleep(600);
  shot('chooser');
  assert.equal(await page.locator('.found-device').count(), 1, 'only trainers are listed');
  await button('KICKR CORE 2 A1B2', false).click();
  await until('the connection', async () => (await kickr()).connected === 1);
  await row('KICKR CORE 2').getByText('0 W').waitFor();
  const { log } = await kickr();
  assert.deepEqual(log.map((l) => l.bytes[0]).slice(0, 2), [0, 7]);
});

await step('connects the heart rate strap', async () => {
  await row('Heart rate').getByRole('button', { name: 'Connect' }).click();
  await button('TICKR 9F', false).click();
  await row('TICKR 9F').getByText('61 bpm, battery 77%').waitFor();
  shot('ready');
});

await step('rides: the KICKR holds each target', async () => {
  await button('Start').click();
  await page.getByText('Start pedalling').waitFor();
  await kickr('heart?bpm=128');
  await kickr('legs?rpm=88');
  await until('100 W', async () => (await kickr()).load.watts === 100);
  // The watts have their own line now, below the cadence and the heart rate.
  await until('power on screen', async () => /^(9\d|10\d)of 100 W$/.test(await page.locator('.now-body p').last().textContent()));
  await until('heart rate on screen', async () => (await page.locator('.now-body').textContent()).includes('128bpm'));
  shot('riding');
  await until('200 W', async () => (await kickr()).load.watts === 200, 50);
});

await step('shrinks to a small window and keeps riding behind another app', async () => {
  shell('input keyevent KEYCODE_HOME');
  await until('the small window', () => /pinned|mode=pinned|windowingMode=2/i.test(shell('dumpsys activity activities | grep -iE "pinned|windowingMode" | head -20')));
  await sleep(2500);
  shot('small-window');
  shell('am start -a android.settings.SETTINGS');
  await until('the next step, 120 W', async () => (await kickr()).load.watts === 120, 80);
  shot('behind-another-app');
});

await step('survives without any window', async () => {
  shell(`am start -W -n ${APP}/.MainActivity`);
  await sleep(1500);
  shell(`appops set ${APP} PICTURE_IN_PICTURE ignore`); // as if the rider had closed the small window
  shell('input keyevent KEYCODE_HOME');
  await sleep(1500);
  assert.doesNotMatch(shell('dumpsys activity activities | grep -E "Task\\{" | head -40'), new RegExp(`pinned[^\\n]*${APP}|${APP}[^\\n]*pinned`), 'no small window');
  assert.match(shell(`dumpsys activity services ${APP}`), /RideService/, 'the ride service runs');
  shot('no-window');
  await until('the next step, 100 W', async () => (await kickr()).load.watts === 100, 60);
  shell(`appops set ${APP} PICTURE_IN_PICTURE allow`);
});

await step('comes back full size', async () => {
  shell(`am start -W -n ${APP}/.MainActivity`);
  await page.locator('.now-time').waitFor();
  await sleep(1500);
  shot('back');
  await fits();
});

await step('turns with the phone', async () => {
  shell('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
  await until('landscape', () => page.evaluate(() => innerWidth > innerHeight));
  await sleep(1500);
  shot('landscape');
  await fits();
  shell('settings put system user_rotation 0');
  await until('portrait', () => page.evaluate(() => innerWidth < innerHeight));
  await sleep(800);
  await fits();
});

await step('gets the trainer back after a dropout', async () => {
  const before = (await kickr()).log.length;
  await kickr('drop');
  await until('the connection', async () => (await kickr()).connected === 1, 40);
  await until('control and target', async () => {
    const ops = (await kickr()).log.slice(before).map((l) => l.bytes[0]);
    return ops.includes(0) && ops.lastIndexOf(5) > ops.indexOf(0);
  });
  await page.getByRole('alert').waitFor({ state: 'hidden' });
});

await step('gets both back after Bluetooth was switched off', async () => {
  shell('svc bluetooth disable');
  await sleep(1000);
  shot('bluetooth-off');
  await tapSystem(/^Allow$/); // “Derny wants to turn on Bluetooth”
  const s = await kickr();
  if (s.connected) await kickr('drop'); // the emulated radio may not notice by itself
  await until('both connections', async () => {
    const { connected, strap } = await kickr();
    return connected === 1 && strap === 1;
  }, 90);
  await page.getByRole('alert').waitFor({ state: 'hidden' });
  await until('power on screen', async () => /\dof \d+ W/.test(await page.locator('.now-body').textContent()));
});

const free = async () => {
  const s = await kickr();
  return s.connected === 0 && s.strap === 0;
};

await step('saves the ride, and frees the devices when the app is closed', async () => {
  await button('End ride').first().click();
  await button('End and save').click();
  await button('.fit').waitFor();
  await sleep(800);
  shot('ride-detail');
  await fits();
  assert.equal(await free(), false, 'the devices stay connected while the app is open');
  shell('input keyevent KEYCODE_HOME');
  await until('no connections', free);
  shell(`am start -W -n ${APP}/.MainActivity`);
});

await step('shows the fitness and the races', async () => {
  // A ride of a few minutes says too little to ask about, but it can be rated further down.
  await page.locator('.feel').getByRole('button', { name: '4, moderate' }).click();
  await page.locator('.effort-ends').getByText('moderate').waitFor();
  assert.equal(await page.locator('.taught').count(), 0);
  const ride = await page.evaluate(() => location.hash);
  await page.evaluate(() => (location.hash = '/fitness'));
  await page.locator('.hold').waitFor();
  await sleep(600);
  await fits();
  shot('fitness');
  await page.locator('.season-hit').nth(2).click();
  await page.locator('.next-for').getByText('5 min', { exact: true }).waitFor();
  await page.evaluate(() => (location.hash = '/fitness/races'));
  await button('Half Ironman').click();
  await page.getByLabel('400 m swim').fill('8:30');
  await page.getByLabel('10 km run').fill('52:00');
  await page.locator('.next-for').getByText('Today', { exact: true }).waitFor();
  await sleep(600);
  await fits();
  shot('races');
  await page.evaluate((h) => (location.hash = h), ride);
  await button('.fit').waitFor();
});

await step('exports the ride with the system dialog', async () => {
  await button('.fit').click();
  await sleep(2500);
  shot('save-dialog');
  await tapSystem(/^save$/i);
  // The dialog creates the file, and a moment later the app fills it.
  const file = await until('the file', () => shell('cd /sdcard/Download && stat -c "%s %n" *').match(/^[1-9]\d* (.*emulator\.fit)\s*$/m)?.[1]);
  await sleep(500);
  adb('pull', `/sdcard/Download/${file}`, `${OUT}/ride.fit`);
  const decoder = new Decoder(Stream.fromByteArray([...readFileSync(`${OUT}/ride.fit`)]));
  assert.equal(decoder.checkIntegrity(), true);
  const { messages, errors } = decoder.read();
  assert.deepEqual(errors, []);
  console.log('  recorded', messages.recordMesgs.length, 's, average', messages.sessionMesgs[0].avgPower, 'W and', messages.sessionMesgs[0].avgHeartRate, 'bpm');
  const gaps = messages.recordMesgs.filter((r) => r.power === undefined || r.power === null).length;
  assert.ok(messages.recordMesgs.length > 100, 'most of the ride was recorded');
  assert.ok(gaps < 15, `${gaps} seconds without power`);
});

await step('imports a workout file', async () => {
  writeFileSync(`${OUT}/Berg.zwo`, '<workout_file><name>Berg</name><workout><SteadyState Duration="600" Power="0.9"/></workout></workout_file>');
  adb('push', `${OUT}/Berg.zwo`, '/sdcard/Download/Berg.zwo');
  shell('content call --method scan_volume --uri content://media --arg external_primary');
  await page.evaluate(() => (location.hash = '/workouts'));
  await button('Import').click();
  await sleep(2500);
  shot('file-picker');
  await tapSystem(/^Berg\.zwo$/);
  await page.getByText('Berg', { exact: true }).first().waitFor();
});

await step('saves a backup and reads it again', async () => {
  await page.evaluate(() => (location.hash = '/settings'));
  await button('Save').click();
  // The dialog has a button of the same name, so it has to be there first.
  await until('the dialog', () => !inFront());
  await sleep(1500);
  await tapSystem(/^save$/i);
  await sleep(1500);
  await button('Restore').click();
  await sleep(1500);
  await tapSystem(/^derny-.*\.json$/);
  await page.getByText('Nothing new in this file').waitFor();
});

await step('makes a training plan and saves it as a calendar file', async () => {
  await page.evaluate(() => (location.hash = '/plan'));
  await button('Olympic triathlon', false).click();
  await page.getByLabel('Day', { exact: true }).click();
  await find(/^set$/i);
  await sleep(500);
  shot('date');
  await tapSystem(/^set$/i);
  for (const question of ['Time in a normal week', 'Your last 4 weeks', 'Your plan']) {
    await button('Next').click();
    await page.getByRole('heading', { level: 1, name: question }).waitFor();
    if (question.startsWith('Time')) for (const what of ['leg days', 'upper body', 'upper body']) await button(`More: ${what}`).click();
    await fits();
  }
  await sleep(1500);
  shot('plan-choice');
  await button('Start').first().click();
  await page.locator('.days').waitFor();
  await sleep(800);
  shot('plan');
  await fits();
  await button('Calendar').click();
  await sleep(2000);
  await tapSystem(/^save$/i);
  const file = await until('the calendar file', () => shell('cd /sdcard/Download && stat -c "%s %n" *').match(/^[1-9]\d* (derny-plan\.ics)\s*$/m)?.[1]);
  await sleep(500);
  const ics = shell(`cat /sdcard/Download/${file}`);
  assert.match(ics, /^BEGIN:VCALENDAR/);
  for (const name of ['Olympic triathlon', 'Leg day', 'Upper body']) assert.match(ics, new RegExp(`SUMMARY:${name}`));
  assert.match(ics, /END:VCALENDAR\s*$/);
  // The questions are done, so back leads to the page before the plan.
  shell('input keyevent KEYCODE_BACK');
  await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
});

await step('still has the plan after a restart', async () => {
  shell(`am force-stop ${APP}`);
  await sleep(1000);
  page = await open();
  await page.evaluate(() => (location.hash = '/plan'));
  await page.getByRole('heading', { level: 1, name: 'Olympic triathlon' }).waitFor();
  await button('End').click();
  await page.getByRole('dialog').getByRole('button', { name: 'End plan' }).click();
  await page.getByRole('heading', { name: 'What are you training for?' }).waitFor();
});

await step('finds both again by itself, once the KICKR wakes up', async () => {
  await kickr('sleep?on=1');
  shell(`am force-stop ${APP}`);
  await sleep(1000);
  page = await open();
  await button('Ride this').click();
  await page.getByText('Searching. Turn the pedals.').waitFor();
  shot('looking');
  await until('the strap', async () => (await kickr()).strap === 1);
  await sleep(3000);
  assert.equal((await kickr()).connected, 0);
  await kickr('sleep?on=0');
  await until('the trainer', async () => (await kickr()).connected === 1, 30);
  await until('the start button', () => button('Start').isEnabled());
  shot('found-again');
});

await step('goes back with the back gesture, then out of the app', async () => {
  shell('input keyevent KEYCODE_BACK');
  await button('Ride this').waitFor();
  assert.equal(await page.evaluate(() => location.hash.replace('#', '') || '/'), '/');
  shell('input keyevent KEYCODE_BACK');
  await until('another app in front', () => !inFront());
});

await step('keeps going when the system text size changes', async () => {
  shell(`am start -W -n ${APP}/.MainActivity`);
  await page.evaluate(() => (window.untouched = true));
  shell('settings put system font_scale 1.5');
  await sleep(2500);
  shot('large-text');
  assert.equal(await page.evaluate(() => window.untouched), true, 'the page was not loaded again');
  await fits();
  shell('settings put system font_scale 1.0');
});

await step('shares a COROS watch with the app it belongs to', async () => {
  const COROS = 'COROS PACE 3 1A2B3C';
  const watch = async () => (await kickr()).watch;
  adb('install', '-r', twinApk);
  for (const p of ['SCAN', 'CONNECT']) shell(`pm grant ${TWIN} android.permission.BLUETOOTH_${p}`);
  await kickr('watch?awake=1');

  // The other app connects first, and from then on the watch can't be found any more.
  const other = await open(TWIN);
  await other.evaluate(async (name) => {
    const ble = window.Capacitor.Plugins.BluetoothLe;
    await ble.initialize({ androidNeverForLocation: true });
    const found = new Promise((ok) => void ble.addListener('onScanResult', (r) => (r.localName ?? r.device.name) === name && ok(r.device.deviceId)));
    await ble.requestLEScan({ allowDuplicates: true, scanMode: 2 });
    const deviceId = await found;
    await ble.stopLEScan();
    await ble.connect({ deviceId, timeout: 15000 });
  }, COROS);
  assert.deepEqual(await watch(), { connected: 1, wanted: false });

  shell(`am start -W -n ${APP}/.MainActivity`);
  await page.evaluate(() => (location.hash = '/'));
  await button('Ride this').click();
  await row('TICKR 9F').getByRole('button', { name: 'Disconnect' }).click();
  await row('Heart rate').getByRole('button', { name: 'Connect' }).click();
  const hit = button(COROS, false);
  await hit.getByText('paired').waitFor();
  await sleep(600);
  shot('watch-in-the-list');
  await hit.click();
  await row(COROS).getByText('No heartbeat').waitFor();
  shot('watch-silent');
  await fits();
  assert.deepEqual(await watch(), { connected: 1, wanted: true }, 'both use the same connection');
  await kickr('watch?broadcast=1&bpm=93');
  await row(COROS).getByText('93 bpm, battery 54%').waitFor();
  shot('watch');

  // Out of sight, Derny lets go, and the other app keeps its connection.
  shell('input keyevent KEYCODE_HOME');
  await until('the watch is left alone', async () => !(await watch()).wanted);
  await sleep(3000);
  assert.deepEqual(await watch(), { connected: 1, wanted: false });
  await kickr('watch?bpm=101');
  shell(`am start -W -n ${APP}/.MainActivity`);
  // Comes back by itself. Now and then Android loses the request, which takes 15 s to notice, and the second one gets through.
  await row(COROS).getByText('101 bpm').waitFor({ timeout: 40_000 });

  // The other app is closed for good. Derny doesn't mind, and finds the watch without it too.
  shell(`am force-stop ${TWIN}`);
  await kickr('watch?bpm=112');
  await row(COROS).getByText('112 bpm').waitFor();
  shell('input keyevent KEYCODE_HOME');
  await until('no connection', async () => (await watch()).connected === 0);
  await kickr('watch?bpm=64');
  shell(`am start -W -n ${APP}/.MainActivity`);
  await row(COROS).getByText('64 bpm').waitFor({ timeout: 40_000 });
  assert.deepEqual(await watch(), { connected: 1, wanted: true });
  shell(`pm uninstall ${TWIN}`);
  shell('input keyevent KEYCODE_BACK');
  await button('Ride this').waitFor();
});

// Switched off for now, see BACKLOG.md.
if (STRAVA_CONNECTION) {
  /** Looks up what the app has stored under a name. */
  const stored = (key) =>
    page.evaluate(
      (key) =>
        new Promise((resolve, reject) => {
          const opening = indexedDB.open('derny');
          opening.onerror = () => reject(opening.error);
          opening.onsuccess = () => {
            const get = opening.result.transaction('kv').objectStore('kv').get(key);
            get.onsuccess = () => (opening.result.close(), resolve(get.result));
            get.onerror = () => reject(get.error);
          };
        }),
      key,
    );

  /** Presses "Connect with Strava" and waits for the browser. Returns the address Strava would send the rider back to. */
  async function toStrava() {
    await page.getByLabel('Client ID').fill('1234');
    await page.getByLabel('Client Secret').fill('a'.repeat(40));
    await button('Connect with Strava').evaluate((b) => b.click());
    await until('the browser', () => inFront('com.android.chrome'));
    assert.match(shell('dumpsys activity activities'), /dat=https:\/\/www\.strava\.com/);
    const state = await stored('stravaState');
    assert.match(state, /^derny-[0-9a-f]{32}$/);
    return `derny://klatsch187.github.io/strava?${new URLSearchParams({ state, code: 'abc', scope: 'read,activity:write,activity:read_all' })}`;
  }
  const follow = (address) => shell(`am start -W -a android.intent.action.VIEW -d '${address}'`);

  await step('comes back from Strava, even if Android has closed the app in the meantime', async () => {
    shell('svc wifi disable; svc data disable'); // nobody should bother the real Strava
    await page.evaluate(() => (location.hash = '/settings'));
    const back = await toStrava();
    shell(`am force-stop ${APP}`);
    await sleep(1500);
    follow(back);
    page = await open();
    await page.getByRole('alert').getByText('Strava didn’t answer.').waitFor();
    assert.equal(await page.getByLabel('Client ID').inputValue(), '1234');
    shell('svc wifi enable; svc data enable');
  });

  await step('connects to Strava and sends the ride there', async () => {
    await page.evaluate(() => {
      const real = window.fetch;
      const answer = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
      window.asked = [];
      window.fetch = async (url, init = {}) => {
        const { hostname, pathname } = new URL(url, location.href);
        if (hostname !== 'www.strava.com') return real(url, init);
        window.asked.push(`${init.method ?? 'GET'} ${pathname}`);
        if (pathname === '/oauth/token') return answer({ access_token: 'a', refresh_token: 'r', expires_at: Date.now() / 1000 + 21600 });
        if (pathname.includes('/uploads')) return answer({ id: 7, id_str: '7', error: null, status: 'Your activity is ready.', activity_id: 4711 });
        return answer([]);
      };
    });
    shell('svc wifi disable; svc data disable');
    const back = await toStrava();
    shell('svc wifi enable; svc data enable');
    follow(back);
    await until('the app', () => inFront());
    await page.getByRole('switch', { name: /Send my rides/ }).waitFor();
    await sleep(500);
    shot('strava');
    await fits();
    await page.evaluate(() => (location.hash = '/history'));
    await page.locator('.rows .row').first().click();
    await button('Send to Strava').click();
    await page.getByText(/^On Strava since/).waitFor();
    assert.ok((await page.evaluate(() => window.asked)).includes('POST /api/v3/uploads'));
  });
}

await step('opens links in the browser, and is still there afterwards', async () => {
  await page.evaluate(() => (location.hash = '/settings'));
  await page.getByRole('link', { name: "what's new" }).evaluate((a) => a.scrollIntoView({ block: 'center' }));
  await sleep(500);
  await tapSystem(/^what(.|&#39;|&apos;)s new$/);
  await until('the browser', () => inFront('com.android.chrome'));
  await sleep(4000);
  shell(`am start -W -n ${APP}/.MainActivity`);
  await find(/^Save$/); // not with Playwright, which still waits for the page that went to the browser
});

if (releaseApk) {
  await step('installs as an update, and everything is still there', async () => {
    adb('install', '-r', releaseApk);
    shell(`am start -W -n ${APP}/.MainActivity`);
    await find(/^Ride this$/, 40);
    // The last rides are further down.
    for (let i = 0; i < 3; i++) shell('input swipe 540 1700 540 500 300');
    await find(/^Emulator$/);
    shot('updated');
  });
}

console.log(`\n${steps.length} steps passed`);
process.exit();

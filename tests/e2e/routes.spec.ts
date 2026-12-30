import type { Page } from '@playwright/test';
import { connect, expect, seconds, targets, test } from './helpers';

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }).first().click();

test('rides a lap of the race, slower with less intensity, and keeps the road', async ({ app: page }) => {
  await page.goto('/#/workouts');
  const first = page.locator('.shelf .row').first();
  await expect(first).toContainText('Ironman Thun, 1 lap');
  await expect(first).toContainText('89.6 km');
  await expect(first).toContainText('990 m');
  await expect(page.locator('.shelf .row')).toHaveCount(13);
  await press(page, 'Intervals');
  await expect(page.locator('.shelf .row').first()).toContainText('Easy spin');
  await press(page, 'Routes');
  await first.click();

  await expect(page.getByRole('heading', { level: 1, name: 'Ironman Thun' })).toBeVisible();
  await expect(page.locator('.climbs tbody tr')).toHaveCount(4);
  await expect(page.locator('.climbs')).toContainText('Riggisberg8.12282.8');
  // Pointing at the heights says where that is.
  const heights = page.getByRole('img', { name: 'Heights from km 0 to km 90' });
  const box = (await heights.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  await expect(page.locator('.road figcaption')).toHaveText(/^Km 44\.8 6\d\d m, up \d%, \d+ W, at 1:\d\d:\d\d$/);
  await press(page, '2 laps');
  await expect(page.locator('.route-head')).toContainText('179 km1980 m up');
  await press(page, 'Riggisberg');
  await expect(page.locator('.route-head')).toContainText('28.9 km');
  await press(page, '1 lap');
  await press(page, 'Race');
  await page.mouse.move(0, 0);

  await press(page, 'Ride this');
  await connect(page, 'KICKR');
  await press(page, 'Start');
  await page.evaluate(() => window.fake.pedal(85));
  await seconds(page, 3);
  const road = page.getByRole('region', { name: 'Road' });
  await expect(road).toContainText('Thun');
  await expect(road).toContainText('89.6 km left');
  await expect(page.locator('.now-step')).toContainText('Warm-up');
  await press(page, 'Skip to the next step');
  await seconds(page, 60);
  await expect(page.locator('.now-step')).toContainText('Flat');
  // 140 W on the flat: a bit more than 8 m a second.
  await expect(road).toContainText(/0\.\d% (up|down)(2[6-9]|3[01]) km\/h89\.[01] km left/);
  await press(page, 'Skip to the next step');
  await seconds(page, 2);
  await expect(page.locator('.now-step')).toContainText('Climb to Zwieselberg');
  const uphill = (await targets(page)).at(-1)!;
  expect(uphill).toBeGreaterThan(150);
  const left = async () => {
    const [m, s] = (await page.getByRole('timer').textContent())!.split(':').map(Number) as [number, number];
    return m * 60 + s;
  };
  const before = await left();
  for (let i = 0; i < 10; i++) await press(page, 'Easier');
  await seconds(page, 2);
  expect((await targets(page)).at(-1)).toBe(Math.round(uphill * 0.8));
  expect(await left()).toBeGreaterThan((before - 2) * 1.17);
  // The clock runs evenly although the road gets shorter more slowly.
  const then = await left();
  await seconds(page, 30);
  expect(Math.abs(then - 30 - (await left()))).toBeLessThanOrEqual(3);

  // Without ERG the watts of the legs decide.
  await page.getByRole('switch', { name: /^ERG/ }).click();
  await seconds(page, 20);
  await expect(road).toContainText('km/h');
  await expect(page.locator('.stepper')).toContainText('grade');

  await page.getByRole('button', { name: 'End ride', exact: true }).first().click();
  await seconds(page, 0.1);
  await press(page, 'End and save');
  await expect(page.getByRole('button', { name: '.fit' })).toBeVisible();
  const kept = page.locator('section', { has: page.getByRole('heading', { name: 'Road' }) });
  await expect(kept).toContainText(/^Road0\.[67]km/);
  await expect(page.getByRole('heading', { level: 1, name: 'Ironman Thun, 1 lap' })).toBeVisible();
});

test('greys out the road behind the rider, and asks nobody on the Internet for it', async ({ app: page, baseURL }) => {
  const asked: string[] = [];
  page.on('request', (r) => !/^(data|blob):/.test(r.url()) && !r.url().startsWith(baseURL!) && asked.push(r.url()));
  await page.goto('/#/workouts/route:albis:hard');
  await press(page, 'Ride this');
  await connect(page, 'KICKR');
  await press(page, 'Start');
  await page.evaluate(() => window.fake.pedal(80));
  await seconds(page, 5);
  const road = page.getByRole('region', { name: 'Road' });
  await expect(road).toContainText('Langnau4.7 km left');
  await expect(road.locator('.heights-name')).toHaveText('Albispass');
  const at = () => road.locator('.heights-dot').evaluate((dot) => Number(dot.getAttribute('cx')));
  // The road goes from edge to edge, but nobody is cut in half at its start.
  expect(await road.locator('svg').evaluate((svg) => svg.clientWidth)).toBe(page.viewportSize()!.width);
  const start = await at();
  expect(start).toBeGreaterThan(10);
  expect(start).toBeLessThan(40);
  await expect(road.locator('.heights-done')).toHaveCount(0);
  await press(page, 'Skip to the next step');
  await seconds(page, 600);
  await expect(road).toContainText(/% up\d+ km\/h[23]\.\d km left/);
  const grey = await road.locator('.heights-done').evaluate((path: SVGPathElement) => {
    const { x, width } = path.getBBox();
    return [x, x + width];
  });
  expect(await at()).toBeGreaterThan(start + 80);
  expect(grey[0]).toBeCloseTo(start, 0);
  expect(grey[1]).toBeCloseTo(await at(), 0);
  expect(asked).toEqual([]);
});

test('plans for the race on its own course', async ({ app: page }) => {
  await page.goto('/#/plan');
  await press(page, /^Ironman/);
  const race = page.getByRole('button', { name: /Ironman Switzerland Thun/ });
  await expect(race).toContainText('4 Jul 2027');
  await race.click();
  await expect(race).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue('2027-07-04');
  for (let i = 0; i < 3; i++) await press(page, 'Next');
  await seconds(page, 0.5);
  await press(page, 'Start');
  await expect(page.locator('.plan-lap')).toContainText('Ironman Switzerland Thun');
  await expect(page.locator('.notice-race')).toHaveCount(0);

  // The first long ride is on the course, and sweet spot on its climbs.
  await page.getByRole('button', { name: 'Week after' }).click();
  await page.getByRole('button', { name: 'Week after' }).click();
  await page.locator('.plan-row', { hasText: 'Ironman Thun, km' }).first().click();
  await expect(page.getByRole('img', { name: /^Heights from km/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Climbs' })).toBeVisible();
  await page.goto('/#/plan');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Week after' }).click();
  await page.locator('.plan-row', { hasText: 'Sweet spot' }).first().click();
  await expect(page.getByRole('heading', { name: 'On your climbs' })).toBeVisible();

  // The day itself: watts for every climb, and when to be on top.
  await page.goto('/#/plan');
  const last = page.getByRole('button', { name: 'Week after' });
  while (await last.isEnabled()) await last.click();
  await page.locator('.plan-row', { hasText: 'Ironman Switzerland Thun' }).click();
  const table = page.locator('.race-climbs');
  await expect(table).toContainText('Top ofWLap 1Lap 2');
  await expect(table.locator('tbody tr')).toHaveCount(5);
  await expect(table).toContainText('Riggisberg');

  // The races know the course too, unless the rider says that theirs is another one.
  await page.goto('/#/fitness/races');
  await expect(page.locator('.splits')).toContainText('Ride 179 km');
  await press(page, 'Another');
  await expect(page.locator('.splits')).toContainText('Ride 180 km');
});

test('asks once whether an Ironman is the one in Thun', async ({ app: page }) => {
  await page.goto('/#/plan');
  await press(page, /^Ironman/);
  await page.getByLabel('Day', { exact: true }).fill('2027-06-20');
  for (let i = 0; i < 3; i++) await press(page, 'Next');
  await seconds(page, 0.5);
  await press(page, 'Start');
  const notice = page.locator('.notice-race');
  await expect(notice).toContainText('Is it Ironman Switzerland Thun?');
  await press(page, 'Train for its course');
  await seconds(page, 0.5);
  await expect(page.locator('.setup-title')).toContainText('Ironman Switzerland Thun, Sun 4 Jul');
  await press(page, 'Use it');
  await expect(page.locator('.plan-lap')).toContainText('Ironman Switzerland Thun');
  await expect(notice).toHaveCount(0);
  await expect(page.locator('.plan-row', { hasText: /Ironman Thun, km|Lake Thun/ }).first()).toBeVisible();
});

// Country Craft: the days already published never change, every new day is fair and solvable,
// lower-is-better categories rank the right way round, and a day with the new categories plays through.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { test, expect, nameOf, expectNoSidewaysScroll } from './helpers';
import { buildCraftDays, craftRanks, CRAFT_CATS, CRAFT_PUBLISHED, CRAFT_STRONG } from '../scripts/banks.mjs';

interface Cat {
  id: string;
  title: string;
  unit: string;
  lower?: boolean;
  n: number;
}
interface Day {
  countries: string[];
  cats: Cat[];
  stats: Record<string, Record<string, [number, number]>>;
  best: number;
  bestPlan: Record<string, string>;
}
interface Category {
  values: Record<string, number>;
  lower?: boolean;
  zeroRanksLast?: boolean;
}

const root = fileURLToPath(new URL('..', import.meta.url));
const days = buildCraftDays(root) as Day[];
const { categories } = JSON.parse(readFileSync(new URL('../src/games/country-craft/stats.json', import.meta.url), 'utf8')) as {
  categories: Record<string, Category>;
};

// SHA-256 of days 0 to 42 as the build made them before the new categories (one JSON per line).
// Players have seen these days, so they must stay byte-for-byte the same.
const PUBLISHED_SHA256 = '0dbcb1b0f43a9568e8cf60148c10eface4cd93dc97d4be9738c60d43ab82aefd';

/** World rank worked out here from the raw figures, separately from the build's own code. */
function rankOf(id: string, code: string): number {
  const cat = categories[id];
  const v = cat.values[code];
  const all = Object.values(cat.values);
  if (cat.zeroRanksLast && v === 0) return all.length;
  return 1 + all.filter((x) => (cat.lower ? x < v : x > v)).length;
}
const pointsOf = (id: string, code: string) => {
  const n = Object.keys(categories[id].values).length;
  return Math.round((100 * (n - rankOf(id, code))) / (n - 1));
};

/** Best total by trying every order of the categories (8! = 40,320 ways). */
function bruteForceBest(day: Day): number {
  const ids = day.cats.map((c) => c.id);
  const pts = (id: string, code: string) => {
    const n = day.cats.find((c) => c.id === id)!.n;
    return Math.round((100 * (n - day.stats[code][id][1])) / (n - 1));
  };
  let best = -1;
  const permute = (left: string[], i: number, total: number) => {
    if (!left.length) return void (best = Math.max(best, total));
    left.forEach((id, k) => permute([...left.slice(0, k), ...left.slice(k + 1)], i + 1, total + pts(id, day.countries[i])));
  };
  permute(ids, 0, 0);
  return best;
}

test('days 0 to 42, already published, are unchanged', () => {
  expect(days.length).toBeGreaterThan(CRAFT_PUBLISHED);
  const text = days
    .slice(0, 43)
    .map((d) => JSON.stringify(d))
    .join('\n');
  expect(createHash('sha256').update(text).digest('hex')).toBe(PUBLISHED_SHA256);
});

test('the site serves days 0 to 42 exactly as published', async ({ request }) => {
  for (let i = 0; i < 43; i++) {
    const res = await request.get(`/data/country-craft/${i}.json`);
    expect(res.ok(), `day ${i}`).toBe(true);
    expect(await res.text(), `day ${i}`).toBe(JSON.stringify(days[i]));
  }
});

test('there are at least 60 days of stock after 12 Dec 2026 (day 41)', () => {
  expect(days.length - 41).toBeGreaterThanOrEqual(60);
});

test('every new day: 8 countries, 8 categories with figures for all, a strong category each, the right best score', () => {
  const recent = days.slice(0, CRAFT_PUBLISHED).map((d) => d.countries);
  for (let d = CRAFT_PUBLISHED; d < days.length; d++) {
    const day = days[d];
    const at = `day ${d}`;
    const ids = day.cats.map((c) => c.id);
    expect(new Set(day.countries).size, at).toBe(8);
    expect(day.countries.length, at).toBe(8);
    expect(new Set(ids).size, at).toBe(8);
    expect(ids.every((id) => CRAFT_CATS.includes(id)), at).toBe(true);
    // Not back within two weeks.
    for (const c of day.countries) expect(recent.slice(-14).flat(), `${at}: ${c} came back too soon`).not.toContain(c);
    recent.push(day.countries);

    for (const c of day.countries) {
      for (const id of ids) {
        expect(c in categories[id].values, `${at}: ${c} has no ${id} figure`).toBe(true);
        expect(day.stats[c][id], `${at}: ${c} ${id}`).toEqual([categories[id].values[c], rankOf(id, c)]);
      }
      // Something it's good at: 70+ points, or its own best category if it reaches 70 nowhere.
      const own = CRAFT_CATS.filter((id) => c in categories[id].values);
      const bar = Math.min(CRAFT_STRONG, Math.max(...own.map((id) => pointsOf(id, c))));
      expect(Math.max(...ids.map((id) => pointsOf(id, c))), `${at}: ${c} has no strong category`).toBeGreaterThanOrEqual(bar);
    }
    for (const cat of day.cats) expect(cat.n, `${at}: ${cat.id}`).toBe(Object.keys(categories[cat.id].values).length);

    // The best build is a real assignment that scores `best`, and nothing scores more.
    expect(Object.keys(day.bestPlan).sort(), at).toEqual([...ids].sort());
    expect(Object.values(day.bestPlan).sort(), at).toEqual([...day.countries].sort());
    expect(Object.entries(day.bestPlan).reduce((s, [id, c]) => s + pointsOf(id, c), 0), at).toBe(day.best);
    expect(bruteForceBest(day), at).toBe(day.best);
  }
});

test('the days mix their categories: every one appears, and the board changes from day to day', () => {
  const fresh = days.slice(CRAFT_PUBLISHED);
  for (const id of CRAFT_CATS) expect(fresh.filter((d) => d.cats.some((c) => c.id === id)).length, id).toBeGreaterThanOrEqual(fresh.length / 3);
  const boards = fresh.map((d) => d.cats.map((c) => c.id).join());
  expect(new Set(boards).size).toBeGreaterThan(fresh.length / 3);
  for (let i = 1; i < boards.length; i++) expect(boards[i], `day ${CRAFT_PUBLISHED + i} repeats yesterday's board`).not.toBe(boards[i - 1]);
});

test('lower is better in Fresh air: the cleanest air ranks 1st and the dirtiest last', () => {
  const air = categories.air;
  expect(air.lower).toBe(true);
  const ranks = craftRanks(air) as Record<string, number>;
  const byValue = Object.entries(air.values).sort((a, b) => a[1] - b[1]);
  expect(ranks[byValue[0][0]]).toBe(1);
  expect(ranks[byValue[byValue.length - 1][0]]).toBe(byValue.length);
  for (const [c, v] of byValue) expect(ranks[c], c).toBe(1 + byValue.filter(([, x]) => x < v).length);
  // Higher is still better elsewhere: the largest country is first in Size.
  const size = Object.entries(categories.size.values).sort((a, b) => b[1] - a[1]);
  expect((craftRanks(categories.size) as Record<string, number>)[size[0][0]]).toBe(1);
  // In the days themselves, the cleaner of two countries always has the better Fresh air rank.
  for (const day of days.slice(CRAFT_PUBLISHED).filter((d) => d.cats.some((c) => c.id === 'air'))) {
    const order = [...day.countries].sort((a, b) => day.stats[a].air[0] - day.stats[b].air[0]);
    const r = order.map((c) => day.stats[c].air[1]);
    expect(r, day.countries.join()).toEqual([...r].sort((a, b) => a - b));
  }
});

test('ties share a rank, and every landlocked country is last in Coastline', () => {
  const coast = categories.coast;
  const ranks = craftRanks(coast) as Record<string, number>;
  const n = Object.keys(coast.values).length;
  const landlocked = Object.keys(coast.values).filter((c) => coast.values[c] === 0);
  expect(landlocked).toContain('kz');
  for (const c of landlocked) expect(ranks[c], c).toBe(n);
  const tied = Object.entries(coast.values).filter(([, v]) => v > 0 && Object.values(coast.values).filter((x) => x === v).length > 1);
  expect(tied.length).toBeGreaterThan(1);
  for (const [c, v] of tied) expect(ranks[c], c).toBe(1 + Object.values(coast.values).filter((x) => x > v).length);
});

test('Fiji is in the stock, and its day gives it a strong category; Kazakhstan scores low in nature', () => {
  const fiji = days.slice(CRAFT_PUBLISHED).filter((d) => d.countries.includes('fj'));
  expect(fiji.length).toBeGreaterThan(0);
  for (const day of fiji) expect(Math.max(...day.cats.map((c) => pointsOf(c.id, 'fj')))).toBeGreaterThanOrEqual(CRAFT_STRONG);
  expect(pointsOf('nature', 'fj')).toBeGreaterThanOrEqual(80);
  expect(pointsOf('air', 'fj')).toBeGreaterThanOrEqual(80);
  expect(pointsOf('nature', 'kz')).toBeLessThan(20);
  expect(pointsOf('coast', 'kz')).toBe(0);
});

// How the verdict writes each category's figure.
const WORDING: Record<string, RegExp> = {
  size: /km²/,
  people: /people/,
  economy: /\$/,
  military: /\$/,
  happiness: /out of 10/,
  green: /% renewable/,
  tourism: /visitors/,
  health: /years/,
  nature: /\d% forest/,
  air: /\d µg\/m³ PM2\.5/,
  coast: /km of coast|landlocked/,
};

test('14 Dec: the first day with the new categories plays through to the best build', async ({ page, problems }) => {
  // This test is about the content; timed-games.spec.ts plays the same game with its animations on.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date(2026, 11, 14, 12));
  const res = page.waitForResponse((r) => /\/data\/country-craft\/\d+\.json/.test(r.url()));
  await page.goto('/games/country-craft');
  const response = await res;
  expect(response.url()).toContain('/data/country-craft/43.json');
  const day = (await response.json()) as Day;
  expect(day.cats.map((c) => c.id)).toEqual(expect.arrayContaining(['nature', 'air', 'coast']));
  await expect(page.locator('#cats .cc-cat-title')).toHaveText(day.cats.map((c) => c.title));

  for (let i = 0; i < 8; i++) {
    const code = day.countries[i];
    await expect(page.locator('#card-step')).toContainText(`${i + 1} of 8`);
    await expect(page.locator('#card-country')).toHaveText(nameOf(code));
    const id = Object.keys(day.bestPlan).find((k) => day.bestPlan[k] === code)!;
    await page.locator(`#cats button[data-cat="${id}"]`).click();
    await expect(page.locator('#verdict')).toContainText(WORDING[id]);
    await expect(page.locator('#verdict')).toContainText(`#${day.stats[code][id][1]} of ${day.cats.find((c) => c.id === id)!.n}`);
    if (i === 7) await expect(page.locator('#score')).toHaveText(String(day.best));
    // Choosing scrolls the card back to the top, and a tap that lands mid-scroll can miss Next:
    // tap again until the next country is up (Next ignores a tap while the card is changing).
    if (i < 7) {
      await expect(async () => {
        // On a slow machine the last tap can land late: Next is then rightly hidden, so don't tap again.
        const step = await page.locator('#card-step').textContent();
        if (!step?.includes(`${i + 2} of 8`)) await page.locator('#next').click({ timeout: 2000 });
        await expect(page.locator('#card-step')).toContainText(`${i + 2} of 8`, { timeout: 1000 });
      }).toPass({ timeout: 10_000 });
    } else {
      // The last tap can miss mid-scroll too: tap again until the result is up.
      await expect(async () => {
        if (!(await page.locator('#result').isVisible())) await page.locator('#next').click({ timeout: 2000 });
        await expect(page.locator('#result')).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 10_000 });
    }
  }
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('.cc-recap > li')).toHaveCount(8);
  await expectNoSidewaysScroll(page);
  expect(problems).toEqual([]);
});

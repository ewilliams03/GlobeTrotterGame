// Flag Forge: every flag can be built from the short tray of choices it offers.
import { readFileSync } from 'node:fs';
import { test, expect, expectNoSidewaysScroll } from './helpers';
import { layoutTray, symbolTray, layoutOf, symbolOf, evaluate, LOOKALIKES, LAYOUTS, LAYOUT_CHOICES, SYMBOL_CHOICES, type Spec } from '../src/games/flag-forge/shapes';
import { dayIndex } from '../src/shared/daily';

const bank = JSON.parse(readFileSync(new URL('../src/games/flag-forge/flags.json', import.meta.url), 'utf8')) as {
  flags: Record<string, Spec>;
  days: string[][];
};

test('all 192 flags can be built, and the right answer is always offered', () => {
  const codes = Object.keys(bank.flags);
  expect(codes.length).toBe(192);
  for (const code of codes) {
    const spec = bank.flags[code];
    expect(LAYOUTS.some((l) => l.id === spec.layout), code).toBe(true);
    expect(spec.colors.length, code).toBe(layoutOf(spec.layout).slots.length);
    expect(Boolean(spec.symbolColor), code).toBe(symbolOf(spec.symbol).coloured);
    const layouts = layoutTray(spec.layout, `2026-12-10:${code}`);
    expect(layouts.length, code).toBe(LAYOUT_CHOICES);
    expect(layouts.map((l) => l.id), code).toContain(spec.layout);
    const symbols = symbolTray(spec.symbol, `2026-12-10:${code}`);
    expect(symbols.length, code).toBe(SYMBOL_CHOICES);
    expect(symbols.map((s) => s.id), code).toContain(spec.symbol);
  }
});

test('a tray never offers a symbol that looks like the right one (a star next to a sun, a sun next to a disc)', () => {
  for (const [code, spec] of Object.entries(bank.flags)) {
    for (const day of ['2026-12-10', '2026-12-11', '2026-12-12', '2027-01-01']) {
      const ids = symbolTray(spec.symbol, `${day}:${code}`).map((s) => s.id);
      for (const twin of LOOKALIKES[spec.symbol] ?? []) expect(ids, `${code} on ${day}`).not.toContain(twin);
    }
  }
});

test('the symbol colour is judged on its own: a white sun on Nauru still gets the white right', () => {
  const nauru = bank.flags.nr;
  expect(nauru).toMatchObject({ symbol: 'star', symbolColor: 'white' });
  const checks = evaluate(nauru, { layout: nauru.layout, colors: ['red', 'blue'], symbol: 'sun', symbolColor: 'white' });
  expect(checks.find((c) => c.label === 'Symbol')?.ok).toBe(false);
  expect(checks.find((c) => c.label === 'Symbol colour')?.ok).toBe(true);
  // No symbol at all can't have the right symbol colour.
  const bare = evaluate(nauru, { layout: nauru.layout, colors: ['blue', 'yellow'], symbol: 'none', symbolColor: null });
  expect(bare.find((c) => c.label === 'Symbol colour')?.ok).toBe(false);
});

test("building today's first flag correctly scores 100", async ({ page, problems }) => {
  await page.goto('/games/flag-forge');
  const today = await page.evaluate(() => Date.now()).then((now) => bank.days[dayIndex(new Date(now)) % bank.days.length]);
  const spec = bank.flags[today[0]];
  await expect(page.locator('#layouts button')).toHaveCount(LAYOUT_CHOICES);
  // On phones the tools sit behind Layout / Colours / Symbol tabs; on a laptop they are all shown.
  const tab = async (name: string) => {
    const t = page.locator(`#tool-tabs [data-tab="${name}"]`);
    if (await t.isVisible()) await t.click();
  };
  await tab('layout');
  await page.locator(`[data-key="layout-${spec.layout}"]`).click();
  await tab('colours');
  for (const [i, colour] of spec.colors.entries()) {
    await page.locator(`[data-key="slot-${i}"]`).click();
    await page.locator(`[data-key="colour-${colour}"]`).click();
  }
  await tab('symbol');
  await page.locator(`[data-key="symbol-${spec.symbol}"]`).click();
  if (spec.symbolColor) await page.locator(`[data-key="symcolour-${spec.symbolColor}"]`).click();
  await expectNoSidewaysScroll(page);
  await page.locator('#submit').click();
  await expect(page.locator('#verdict')).toContainText('+100');
  expect(problems).toEqual([]);
});

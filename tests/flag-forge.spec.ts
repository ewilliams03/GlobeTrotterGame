// Flag Forge: every flag can be built from the short tray of choices it offers.
import { readFileSync } from 'node:fs';
import { test, expect, expectNoSidewaysScroll } from './helpers';
import { layoutTray, symbolTray, layoutOf, symbolOf, LAYOUTS, LAYOUT_CHOICES, SYMBOL_CHOICES, type Spec } from '../src/games/flag-forge/shapes';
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

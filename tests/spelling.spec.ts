// "Did you mean ...?" for misspelt countries, and the sound on/off button.
import { test, expect, expectNoSidewaysScroll } from './helpers';
import { didYouMean } from '../src/shared/spelling';

test('spelling matcher: close misspellings, ties and nonsense', () => {
  expect(didYouMean('chili')).toEqual(['cl']);
  expect(didYouMean('Kazakstan')).toEqual(['kz']);
  expect(didYouMean('Phillipines')).toEqual(['ph']);
  expect(didYouMean('Swizterland')).toEqual(['ch']);
  expect(didYouMean('irak').sort()).toEqual(['iq', 'ir']);
  expect(didYouMean('xqzvbn')).toEqual([]);
  expect(didYouMean('abc')).toEqual([]);
});

for (const game of ['mystery-passport', 'flag-dash', 'countrygories']) {
  test(`${game}: a misspelling asks first, Enter again locks it in`, async ({ page, problems }) => {
    await page.goto(`/games/${game}`, { waitUntil: 'networkidle' });
    const start = page.getByRole('button', { name: 'Start' });
    if (game !== 'mystery-passport') await start.click();
    const input = page.locator('#guess-input');
    await input.fill('chili');
    await input.press('Enter');
    await expect(page.locator('#status')).toHaveText('Did you mean Chile? Press Enter again or tap it to lock it in.');
    await expect(page.locator('#guess-list li')).toHaveText(['Did you mean Chile?']);
    await expectNoSidewaysScroll(page);
    await input.press('Enter');
    // Whatever today's answer is, the second Enter has judged it as Chile.
    await expect(page.locator('#status')).not.toContainText('Did you mean');
    await expect(page.locator('#guess-list')).toBeHidden();
    expect(problems).toEqual([]);
  });
}

test('mystery-passport: the Guess button takes two presses, and a held Enter never confirms', async ({ page, problems }) => {
  await page.goto('/games/mystery-passport', { waitUntil: 'networkidle' });
  const input = page.locator('#guess-input');
  await input.fill('chili');
  await input.press('Enter');
  await input.dispatchEvent('keydown', { key: 'Enter', repeat: true });
  await expect(page.locator('#guess-list li')).toHaveText(['Did you mean Chile?']);

  await input.fill('chili');
  const button = page.locator('#guess-btn');
  await button.click();
  // Longer than the delay that closes the list when the box loses focus.
  await page.waitForTimeout(300);
  await expect(page.locator('#guess-list li')).toHaveText(['Did you mean Chile?']);
  await button.click();
  await expect(page.locator('#status')).not.toContainText('Did you mean');
  expect(problems).toEqual([]);
});

test('sound button turns effects off and remembers it', async ({ page, problems }) => {
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Sound effects' });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expectNoSidewaysScroll(page);
  expect(problems).toEqual([]);
});

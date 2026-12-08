/**
 * Colour themes: the editor follows the system until a theme is chosen,
 * a choice changes the colours at once and survives a reload.
 * @module tests/journey/chapters/themes
 */

export const title = 'Themes: follow the system, choose one, keep it';

/** Runs in the page: which theme is on, and the colour behind everything. */
function look() {
  const root = document.documentElement;
  const background = getComputedStyle(root).getPropertyValue('--color-bg').trim();
  return { theme: root.dataset.theme, scheme: root.dataset.scheme, background };
}

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function themes(j) {
  const { page, check, sleep } = j;
  await j.startOver();
  const choose = async (entry) => {
    await page.keyboard.press('Alt+Shift+T');
    const option = page.locator(
      `theme-menu .theme-list-row[data-entry="${entry}"] .theme-list-option`,
    );
    await option.waitFor({ timeout: 5000 });
    await option.click();
    await sleep(400);
    await page.keyboard.press('Escape');
    await sleep(200);
  };
  await choose('system');
  const dark = await page.evaluate(look);
  check(
    'a dark system gets the Studio theme',
    dark.theme === 'studio' && dark.scheme === 'dark',
    JSON.stringify(dark),
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await sleep(400);
  const light = await page.evaluate(look);
  check(
    'a light system gets Daylight, without a reload',
    light.theme === 'daylight' && light.scheme === 'light' && light.background !== dark.background,
    JSON.stringify(light),
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await sleep(300);

  await choose('paper');
  const paper = await page.evaluate(look);
  check(
    'choosing a theme changes the colours at once, whatever the system says',
    paper.theme === 'paper' && paper.background !== dark.background,
    JSON.stringify(paper),
  );
  await j.shot('50-theme-paper');
  await j.openEditor();
  const kept = await page.evaluate(look);
  check('the choice survives a reload', kept.theme === 'paper', JSON.stringify(kept));
  await choose('system');
  const again = await page.evaluate(look);
  check('“Follow the system” goes back to it', again.theme === 'studio', JSON.stringify(again));
}

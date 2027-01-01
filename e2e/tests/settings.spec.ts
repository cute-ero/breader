import { openByKey } from '../help/key.ts';
import { addBook, openBook, toLibrary } from '../help/reader.ts';
import { expect, test, type Browser, type BrowserContextOptions, type Page } from '../help/test.ts';

/* A setting changed on one device never undoes what another changed meanwhile, and the newest change of one wins on both. */

/** AniList as it is once connected: its login is the site's own, so it's only pretended here. */
async function withAniList(page: Page) {
  await page.route('**/v1/trackers', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    await route.fulfill({ response, json: { ...json, clients: { ...json.clients, anilist: '1' }, links: [{ tracker: 'anilist', user: 'A Reader', broken: false }] } });
  });
}

/** Connect Trackers' Sync switch, its window opened. */
async function syncSwitch(page: Page) {
  await page.getByRole('button', { name: /^Settings/ }).click();
  await page.getByRole('button', { name: 'Connect Trackers' }).click();
  return page.getByRole('dialog', { name: 'Connect Trackers' }).getByRole('switch', { name: 'Sync', exact: true });
}

async function pickTheme(page: Page, name: string) {
  await page.getByRole('button', { name: 'Appearance' }).click();
  await page.getByRole('radio', { name, exact: true }).click();
}

/** What the page sends the server of its settings, done once it's there. */
const settingsSent = (page: Page) => page.waitForResponse((r) => r.url().includes('/v1/sync/push') && r.ok() && (r.request().postData() ?? '').includes('settings.put'));

/** The same library on another device. */
async function onAnother(page: Page, browser: Browser, contextOptions: BrowserContextOptions) {
  await page.getByRole('button', { name: /^Settings/ }).click();
  await page.getByRole('button', { name: 'Library key' }).click();
  const dialog = page.getByRole('dialog', { name: 'Library key' });
  const key = (await dialog.textContent())!.match(/BRDR(-[0-9A-Z]{4}){5}/)![0];
  await page.keyboard.press('Escape');
  const other = await browser.newContext({ ...contextOptions, serviceWorkers: 'block', baseURL: test.info().project.use.baseURL });
  const there = await other.newPage();
  await openByKey(there, key);
  return there;
}

const themeIs = (page: Page, name: string) => expect(page.getByRole('radio', { name, exact: true })).toBeChecked();

test('Sync stays on when another device, which had it off, changes its theme', async ({ page, browser, contextOptions }) => {
  test.setTimeout(60_000);
  await withAniList(page);
  await addBook(page);
  // On once and off again: the other device gets it as off.
  const sync = await syncSwitch(page);
  await sync.click();
  await expect(sync).toBeChecked();
  const off = settingsSent(page);
  await sync.click();
  await expect(sync).not.toBeChecked();
  await off;
  await page.keyboard.press('Escape');

  const there = await onAnother(page, browser, contextOptions);
  await openBook(there);

  // Nothing new reaches the other device meanwhile, as when it was asleep.
  await there.route('**/v1/sync/pull*', (route) => route.abort());
  const on = settingsSent(page);
  await (await syncSwitch(page)).click();
  await on;
  const theme = settingsSent(there);
  await pickTheme(there, 'Night');
  await theme;

  await page.reload();
  await expect(await syncSwitch(page)).toBeChecked();
  await page.keyboard.press('Escape');
  // And the theme picked there came here.
  await openBook(page);
  await page.getByRole('button', { name: 'Appearance' }).click();
  await expect(page.getByRole('radio', { name: 'Night', exact: true })).toBeChecked();
  await page.keyboard.press('Escape');
  await toLibrary(page);
  await there.context().close();
});

test('the theme picked last stays on both devices, though one picked before it is sent later', async ({ page, browser, contextOptions }) => {
  test.setTimeout(60_000);
  await addBook(page);
  const there = await onAnother(page, browser, contextOptions);
  await openBook(page);
  await openBook(there);

  await there.context().setOffline(true);
  await pickTheme(there, 'Night');
  const last = settingsSent(page);
  await pickTheme(page, 'Warm');
  await last;
  const late = settingsSent(there);
  await there.context().setOffline(false);
  await late;

  await themeIs(there, 'Warm');
  // The book opens again where it was.
  await page.reload();
  await page.getByRole('button', { name: 'Appearance' }).click();
  await themeIs(page, 'Warm');
  await there.context().close();
});

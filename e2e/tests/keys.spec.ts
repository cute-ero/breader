import { randomUUID } from 'node:crypto';
import { addBook } from '../help/reader.ts';
import { expect, test, type Page } from '../help/test.ts';

/* An account's keyboard shortcuts on two devices: the newest change of each one wins on both, whichever is sent last. */

const PASSWORD = 'a long enough password';

async function openLogin(page: Page) {
  await page.getByRole('button', { name: /^Settings/ }).click();
  await page.getByRole('banner').getByRole('button', { name: 'Log in', exact: true }).click();
}

async function makeAccount(page: Page, email: string) {
  await openLogin(page);
  await page.getByRole('button', { name: 'Create an account' }).click();
  const make = page.getByRole('button', { name: 'Create account' });
  await expect(make).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await make.click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

async function logIn(page: Page, email: string) {
  await openLogin(page);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('dialog').getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

const shortcuts = (page: Page) => page.getByRole('dialog', { name: 'Keyboard shortcuts' });

async function openShortcuts(page: Page) {
  const settings = page.getByRole('button', { name: /^Settings/ });
  await settings.click();
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  await expect(shortcuts(page)).toBeVisible();
}

async function addKey(page: Page, action: string, key: string) {
  await shortcuts(page).getByRole('button', { name: `Add a key for ${action}` }).click();
  await page.keyboard.press(key);
}

const removeKey = (page: Page, action: string, key: string) => shortcuts(page).getByRole('button', { name: `${key}, for ${action}. Change it` }).press('Delete');

/** An action's keys as the window shows them. */
const keysOf = (page: Page, action: string) => shortcuts(page).getByRole('button', { name: `, for ${action}. Change it` }).allTextContents();

const saved = (page: Page) => page.waitForResponse((r) => r.url().includes('/v1/account/keys') && r.request().method() === 'POST' && r.ok());

test('a shortcut changed last stays on both devices, and a device back late undoes nothing', async ({ page, browser, contextOptions }) => {
  test.setTimeout(90_000);
  const email = `${randomUUID()}@example.invalid`;
  await addBook(page);
  await makeAccount(page, email);
  const other = await browser.newContext({ ...contextOptions, serviceWorkers: 'block', baseURL: test.info().project.use.baseURL });
  const there = await other.newPage();
  await there.goto('/');
  await logIn(there, email);
  await openShortcuts(there);
  await openShortcuts(page);

  // Away, this one adds a key to Mute, and takes Z for Full screen.
  await other.setOffline(true);
  await addKey(there, 'Mute the voice', 'n');
  await addKey(there, 'Full screen', 'z');
  await expect.poll(() => keysOf(there, 'Mute the voice')).toEqual(['M', 'N']);

  // Later the other one gives Mute another key, and Z to Bigger text.
  let sent = saved(page);
  await addKey(page, 'Mute the voice', 'x');
  await sent;
  sent = saved(page);
  await addKey(page, 'Bigger text', 'z');
  await sent;

  const late = saved(there);
  await other.setOffline(false);
  await late;
  await expect.poll(() => keysOf(there, 'Mute the voice')).toEqual(['M', 'X']);
  await expect.poll(() => keysOf(there, 'Full screen')).toEqual(['F']);
  expect(await keysOf(there, 'Bigger text')).toContain('Z');

  // One taken away since stays away there too.
  sent = saved(there);
  await removeKey(there, 'Mute the voice', 'X');
  await sent;
  await page.reload();
  await openShortcuts(page);
  await expect.poll(() => keysOf(page, 'Mute the voice')).toEqual(['M']);
  expect(await keysOf(page, 'Full screen')).toEqual(['F']);
  expect(await keysOf(page, 'Bigger text')).toContain('Z');
  await other.close();
});

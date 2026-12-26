import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { devices, expect, test, type Page } from '@playwright/test';
import { KEY, pool, sql, URL } from '../backend/helpers';
import { Phone } from './phone';

test.describe.configure({ mode: 'serial' });
const { defaultBrowserType: _engine, ...desktop } = devices['Desktop Chrome'];
test.use({ ...desktop, baseURL: 'http://127.0.0.1:8092' });
const PASSWORD = 'correct horse battery';
async function account(admin: boolean) {
  const email = `a${crypto.randomUUID()}@example.com`;
  const { data, error } = await createClient(URL, KEY, { auth: { persistSession: false } }).auth.signUp({ email, password: PASSWORD });
  if (error) throw error;
  if (admin) await sql(`insert into admins (user_id) values ($1)`, [data.user!.id]);
  return email;
}
async function signIn(page: Page, email: string, path = '/') {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(path);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
const saved = async (page: Page, text = 'Saved') => expect(page.getByRole('status')).toHaveText(text);
const tidy = async () => { await sql(`delete from ad_campaigns`); await sql(`delete from app_config`); await sql(`delete from reports`); await sql(`delete from blocked_terms where term = 'test nickname'`); };
let config: { key: string; value: unknown }[] = [];
test.beforeAll(async () => { config = await sql(`select key, value from app_config`); await tidy(); });
test.afterAll(async () => { await tidy(); for (const c of config) await sql(`insert into app_config values ($1, $2)`, [c.key, JSON.stringify(c.value)]); await pool.end(); });

test('only administrators get in', async ({ page }) => {
  await signIn(page, await account(false));
  await expect(page.getByRole('alert')).toHaveText('This account is not an administrator.');
  await expect(page.getByRole('navigation')).toHaveCount(0);
});

test('settings changed here reach a phone', async ({ page, browser }) => {
  await signIn(page, await account(true), '/#settings');
  const part = (t: string) => page.locator('section').filter({ has: page.getByRole('heading', { name: t, exact: true }) });
  await part('Announcement').getByLabel('Title').fill('Game night is here');
  await part('Announcement').getByRole('button', { name: 'Publish' }).click(); await saved(page);
  await part('What Premium includes').getByLabel('Extra card colors').uncheck();
  await part('What Premium includes').getByRole('button', { name: 'Save Premium' }).click(); await saved(page);
  await part('Default rules').getByLabel('Keep score').check();
  await part('Default rules').getByLabel(/^First to guess bonus/).fill('7');
  await part('Default rules').getByRole('button', { name: 'Save rules' }).click(); await saved(page);
  const p = await Phone.open(browser, 'P');
  await expect(p.text('Game night is here')).toBeVisible();
  await p.page.goto('/display');
  await expect(p.page.getByRole('radio', { name: 'Marquee', exact: true })).toBeVisible();
  await p.page.goto('/room/setup');
  await p.id('edit-rules').click();
  await expect(p.page.getByRole('switch', { name: 'Keep score' })).toBeChecked();
  await p.ctx.close();
});

test('a sponsor campaign goes from upload to a phone', async ({ page, browser }) => {
  await signIn(page, await account(true), '/#campaigns');
  await page.getByRole('button', { name: 'New campaign' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Sponsor', { exact: true }).fill('Corner Bakery');
  await d.getByLabel('Image or video').setInputFiles('store/graphics/play-icon-512.png');
  await saved(page, 'Uploaded');
  await expect(d.getByAltText('Preview')).toBeVisible();
  await d.getByRole('button', { name: 'Save campaign' }).click();
  const row = page.getByRole('row', { name: /Corner Bakery/ });
  await expect(row.getByRole('button', { name: 'Go live' })).toBeDisabled(); // not approved yet
  await row.getByRole('button', { name: 'Edit' }).click();
  await d.getByLabel(/^Approved/).check();
  await d.getByRole('button', { name: 'Save campaign' }).click();
  await row.getByRole('button', { name: 'Go live' }).click();
  await expect(row).toContainText('Live');
  await page.getByRole('link', { name: 'Ad settings' }).click();
  await page.getByLabel(/^Show ads/).check();
  await page.getByRole('button', { name: 'Save ad settings' }).click(); await saved(page);

  const host = await Phone.open(browser, 'Host'), bob = await Phone.open(browser, 'Bob');
  await bob.join(await host.createRoom());
  await bob.id('ready').click();
  await bob.id('ad-continue').click();
  await expect(bob.id('sponsor-ad')).toContainText('Sponsored by Corner Bakery');
  await page.getByRole('link', { name: 'Campaigns' }).click();
  await expect(async () => { await page.reload(); await expect(row.getByRole('cell').nth(4)).toHaveText('1', { timeout: 1000 }); }).toPass();
});

test('reports can be acted on, and people edited', async ({ page }) => {
  await sql(`insert into reports (kind, content, reason) values ('player', 'Test Nickname', 'offensive')`);
  await signIn(page, await account(true), '/#reports');
  await page.getByRole('row', { name: /Test Nickname/ }).getByRole('button', { name: 'Block this nickname' }).click();
  await expect(page.getByText('Nothing waiting')).toBeVisible();
  expect(await sql(`select term from blocked_terms where term = 'test nickname'`)).toHaveLength(1);

  await page.getByRole('link', { name: 'People' }).click();
  await page.getByRole('button', { name: 'Add' }).click();
  const d = page.getByRole('dialog'), name = `Zz Test ${Date.now()}`;
  await d.getByLabel('Name').fill(name); await d.getByLabel(/^Hint/).fill('A test person');
  await d.getByLabel('NBA', { exact: true }).check();
  await d.getByRole('button', { name: 'Save' }).click(); await expect(d).toHaveCount(0);
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Category').selectOption({ label: 'NBA' });
  await expect(page.getByText('1 found')).toBeVisible();
  await page.getByRole('row', { name: new RegExp(name) }).getByRole('button', { name: 'Edit' }).click();
  await d.getByLabel(/^In the game/).uncheck();
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('Hidden');
  await sql(`delete from identities where name = $1`, [name]);
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('row', { name: /Added identities/ }).first()).toBeVisible();
});

test('two-step verification can be turned on and is then required', async ({ page }) => {
  const email = await account(true);
  await signIn(page, email, '/#security');
  await page.getByRole('button', { name: 'Set up' }).click();
  const secret = await page.locator('code').innerText();
  await page.getByLabel('Six-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByText('On. You need a code')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await signIn(page, email, '/');
  await expect(page.getByRole('heading', { name: 'Two-step code' })).toBeVisible();
  await page.getByLabel('Six-digit code').fill('000000');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Six-digit code').fill(totp(secret, 1)); // each code works once, so use the next one
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
});

function totp(secret: string, ahead = 0) {
  const bits = [...secret.replace(/=+$/, '')].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + ahead));
  const h = createHmac('sha1', key).update(t).digest(), o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

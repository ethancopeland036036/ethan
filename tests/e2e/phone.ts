import { devices, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

const KINDS = ['iPhone 15', 'Pixel 7', 'iPhone SE', 'Galaxy S9+'];
let n = 0;

/** One player's phone. */
export class Phone {
  constructor(readonly page: Page, readonly ctx: BrowserContext, readonly name: string) {}
  static async open(browser: Browser, name: string, path = '/'): Promise<Phone> {
    const { defaultBrowserType: _engine, ...device } = devices[KINDS[n++ % KINDS.length]!]!;
    const ctx = await browser.newContext({ ...device, baseURL: 'http://127.0.0.1:8090' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { throw new Error(`${name}: ${e.message}`); });
    await page.goto(path);
    return new Phone(page, ctx, name);
  }
  id(t: string) { return this.page.getByTestId(t); }
  text(t: string | RegExp) { return this.page.getByText(t).filter({ visible: true }).first(); }
  tap(label: string | RegExp) { return this.page.getByRole('button', { name: label }).last().click(); }

  async createRoom(rules?: (p: Phone) => Promise<void>): Promise<string> {
    await this.id('create-room').click();
    await this.id('nickname').fill(this.name);
    if (rules) { await this.id('edit-rules').click(); await rules(this); await this.id('rules-done').click(); }
    await this.id('save-room').click();
    return (await this.id('room-code').innerText()).trim();
  }
  async join(code: string) {
    await this.id('join-room').click();
    await this.id('code').fill(code);
    await this.id('nickname').fill(this.name);
    await this.id('join').click();
    await expect(this.id('room-code')).toBeVisible();
  }
  async reveal(): Promise<string> {
    await this.id('reveal').click();
    await expect(this.id('identity-line')).toHaveCount(0); // never before the countdown
    await expect(this.id('identity-line').first()).toBeVisible();
    const name = (await this.id('identity-line').allInnerTexts()).join(' ');
    await this.id('identity').click();
    await expect(this.id('identity')).toHaveCount(0);
    return name;
  }
}
export async function party(browser: Browser, names: string[], rules?: (p: Phone) => Promise<void>): Promise<Phone[]> {
  const phones = await Promise.all(names.map((x) => Phone.open(browser, x)));
  const code = await phones[0]!.createRoom(rules);
  await Promise.all(phones.slice(1).map((p) => p.join(code)));
  await expect(phones[0]!.text(`${names.length} players`)).toBeVisible();
  return phones;
}
export const chip = (p: Phone, group: string, label: string) => p.page.getByLabel(group).getByRole('radio', { name: label, exact: true });

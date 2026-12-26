import { expect, test } from '@playwright/test';
import { party, Phone } from './phone';

test('Quick Play works with no connection and never shows a name early', async ({ browser }) => {
  const p = await Phone.open(browser, 'Solo');
  await p.id('quick-play').click();
  await p.id('quick-start').click();
  await expect(p.id('reveal')).toBeVisible();
  await p.ctx.setOffline(true);
  const names = new Set<string>();
  for (let i = 0; i < 3; i++) {
    const name = await p.reveal();
    names.add(name);
    await expect(p.page.locator('body')).not.toContainText(name);
    await p.id('correct').click();
    await expect(p.id('was')).toHaveText(name);
    await p.id('next-person').click();
  }
  expect(names.size).toBe(3);
  await p.tap('Skip');
  await p.tap('Finish');
  await expect(p.text('3 guessed')).toBeVisible();
  await expect(p.text('1 skipped')).toBeVisible();
});

test('card appearance choices apply to the card', async ({ browser }) => {
  const p = await Phone.open(browser, 'Style', '/display');
  await p.page.getByRole('radio', { name: 'High visibility' }).click();
  await p.page.getByRole('radio', { name: 'Off' }).click();
  await p.page.getByRole('radio', { name: 'Double tap' }).click();
  await p.page.getByRole('radio', { name: 'Marquee, Premium' }).click();
  await expect(p.text('Premium color')).toBeVisible();
  await p.tap('Not now');
  await p.page.goto('/quick');
  await p.id('quick-start').click();
  await p.id('reveal').click();
  await expect(p.id('identity-line').first()).toBeVisible();
  expect(await p.id('identity-line').first().evaluate((e) => getComputedStyle(e).color)).toBe('rgb(0, 0, 0)');
  await p.id('identity').click();
  await p.page.waitForTimeout(600); // one tap, then nothing: the card stays
  await expect(p.id('identity-line').first()).toBeVisible();
  await p.id('identity').click({ clickCount: 3 }); // an extra tap must not press what is underneath
  await expect(p.id('identity')).toHaveCount(0);
  await expect(p.id('correct')).toBeVisible();
});

test('a full game across four phones', async ({ browser }) => {
  const g = await party(browser, ['Ann', 'Bob', 'Cat', 'Dee'], async (p) => { await p.page.getByRole('switch', { name: 'Keep score' }).click(); });
  const [ann, bob] = g as [Phone, Phone];
  await bob.id('ready').click();
  await expect(ann.id('player-Bob')).toContainText('Ready');
  await ann.id('start').click();
  const names = await Promise.all(g.map((p) => p.reveal()));
  expect(new Set(names).size).toBe(4);
  for (const [i, p] of g.entries()) await expect(p.page.locator('body')).not.toContainText(names[(i + 1) % 4]!);

  await bob.id('correct').click();
  await expect(bob.id('was')).toHaveText(names[1]!);
  await expect(ann.id('player-Bob')).toContainText('Got it');
  for (const p of [g[2]!, g[3]!, ann]) await p.id('correct').click();
  for (const p of g) await expect(p.id('result')).toHaveText('Bob got it first');
  await expect(ann.id('player-Bob')).toContainText('15');
  await expect(ann.id('player-Cat')).toContainText(names[2]!);

  await ann.id('start').click();
  const again = await Promise.all(g.map((p) => p.reveal()));
  expect(again.some((x) => names.includes(x))).toBe(false);
  await ann.id('end-round').click();
  await ann.tap('End round');
  await expect(bob.text('Round 2')).toBeVisible();
});

test('invitation links open the join screen with the code filled in', async ({ browser }) => {
  const host = await Phone.open(browser, 'Host');
  const code = await host.createRoom();
  const guest = await Phone.open(browser, 'Guest', `/r/${code}`);
  await expect(guest.id('code')).toHaveValue(code);
  await guest.id('nickname').fill('Guest');
  await guest.id('join').click();
  await expect(host.id('player-Guest')).toBeVisible();
  const wrong = await Phone.open(browser, 'Lost', '/room/join');
  await wrong.id('code').fill('ZZZZZZ'); await wrong.id('nickname').fill('Lost'); await wrong.id('join').click();
  await expect(wrong.text('No room with that code')).toBeVisible();
});

test('losing the connection or closing the app does not lose your person', async ({ browser }) => {
  const [host, bob] = (await party(browser, ['Host', 'Bob'])) as [Phone, Phone];
  await host.id('start').click();
  const name = await bob.reveal();
  await bob.ctx.setOffline(true);
  await bob.id('show-again').click(); // already fetched, so it still works
  await expect(bob.id('identity-line').first()).toBeVisible({ timeout: 6000 });
  await bob.id('identity').click();
  await expect(bob.text('Reconnecting')).toBeVisible({ timeout: 30_000 });
  await bob.ctx.setOffline(false);
  await expect(bob.text('Reconnecting')).toHaveCount(0);

  await bob.page.goto('/'); // the app was closed and reopened
  await bob.tap('Return');
  await bob.id('show-again').click();
  await expect(bob.id('identity-line').first()).toBeVisible({ timeout: 6000 });
  expect((await bob.id('identity-line').allInnerTexts()).join(' ')).toBe(name);
});

test('the host can change rules, hand over and remove players', async ({ browser }) => {
  const [host, bob, cat] = (await party(browser, ['Host', 'Bob', 'Cat'])) as [Phone, Phone, Phone];
  await host.id('game-setup').click();
  await host.id('edit-rules').click();
  await host.page.getByRole('switch', { name: 'Take turns asking' }).click();
  await host.page.getByRole('radio', { name: 'Someone guesses' }).click();
  await host.id('rules-done').click();
  await host.id('save-room').click();
  await expect(bob.id('game-setup')).toContainText('Take turns asking');
  await host.id('start').click();
  await expect(host.text(/is asking|Your turn to ask/)).toBeVisible();
  await cat.reveal();
  await cat.id('correct').click();
  await expect(host.id('result')).toHaveText('Cat got it first');

  await host.tap('Options for Cat');
  await host.tap('Remove from room');
  await host.tap('Remove');
  await expect(cat.text('The host removed you')).toBeVisible();
  await expect(cat.id('quick-play')).toBeVisible();
  await host.tap('Options for Bob');
  await host.tap('Make host');
  await expect(bob.id('start')).toBeVisible();
  await expect(host.id('start')).toHaveCount(0);
});

test('rules can be reset to defaults and saved as a preset', async ({ browser }) => {
  const p = await Phone.open(browser, 'Rules', '/room/setup');
  await p.id('edit-rules').click();
  await expect(p.id('reset-rules')).toBeDisabled();
  await p.page.getByRole('radio', { name: '5 min' }).first().click();
  await p.tap('Save as preset');
  await p.page.getByLabel('Preset name').fill('Family night');
  await p.tap('Save');
  await p.id('reset-rules').click();
  await expect(p.page.getByRole('radio', { name: 'Classic' })).toBeChecked();
  await p.page.getByRole('radio', { name: 'Family night' }).click();
  await p.id('rules-done').click();
  await expect(p.id('edit-rules')).toContainText('Round timer: 5 min');
});

test('custom decks: build, share, import, and play in a room', async ({ browser }) => {
  const a = await Phone.open(browser, 'Ann');
  await a.id('custom-decks').click();
  await a.id('new-deck').click();
  await a.id('deck-name').fill('Family');
  await a.id('create-deck').click();
  await a.id('add-names').fill('1. Grandma\n2. Uncle Joe\n3. Max');
  await a.id('add').click();
  await expect(a.text('3 people')).toBeVisible();
  await a.tap('Deck options');
  await expect(a.text('By sharing you agree', { exact: false })).toBeVisible();
  await a.tap('Share with friends');
  const toast = a.page.getByText(/Deck code: \w{10}/);
  await expect(toast).toBeVisible();
  const code = /Deck code: (\w{10})/.exec(await toast.innerText())![1]!;

  const b = await Phone.open(browser, 'Bob', `/d/${code}`);
  await b.tap('Find deck');
  await expect(b.text('Family, 3 people')).toBeVisible();
  await b.tap('Add to my decks');
  await expect(b.text('Uncle Joe')).toBeVisible();

  await b.page.goto('/');
  await b.id('create-room').click();
  await b.id('nickname').fill('Bob');
  await b.page.getByRole('checkbox', { name: 'Family (3)' }).click();
  for (const c of ['All athletes', 'Actors and actresses', 'All musicians', 'All characters']) await b.page.getByRole('checkbox', { name: c }).click();
  await b.page.getByRole('checkbox', { name: 'Mixed' }).first().click();
  await expect(b.id('pool-count')).toHaveText('3 people');
  await b.id('save-room').click();
  const room = (await b.id('room-code').innerText()).trim();
  await a.page.goto('/');
  await a.join(room);
  await b.id('start').click();
  const got = await Promise.all([a.reveal(), b.reveal()]);
  expect(new Set(got).size).toBe(2);
  for (const n of got) expect(['Grandma', 'Uncle Joe', 'Max']).toContain(n);
});

test('all data can be deleted, and every page opens', async ({ browser }) => {
  const [p] = (await party(browser, ['Gone', 'Stay'])) as [Phone, Phone];
  await p.page.goto('/settings');
  await p.id('delete-data').click();
  await p.tap('Delete everything');
  await expect(p.text('Your data was deleted')).toBeVisible();
  expect(await p.page.evaluate(() => Object.entries(localStorage).filter(([k, v]) => k.startsWith('tpg.session') || v.includes('Gone')))).toEqual([]);
  for (const [path, words] of [['/how-to-play', 'Phone to your forehead'], ['/premium', 'Premium is not on sale yet'], ['/stats', 'Nothing here yet'], ['/legal/privacy', 'Privacy'], ['/legal/terms', 'Terms'], ['/nope', 'Quick Play']] as const) {
    await p.page.goto(path);
    await expect(p.text(words), path).toBeVisible();
  }
});

test('players can block and report each other, and report a card', async ({ browser }) => {
  const [host, bob] = (await party(browser, ['Host', 'Rude Bob'])) as [Phone, Phone];
  await host.tap('Options for Rude Bob');
  await host.tap('Report player');
  await host.page.getByRole('radio', { name: 'Offensive' }).click();
  await host.tap('Send report');
  await expect(host.text('Thank you. We will review this.')).toBeVisible();
  await host.tap('Options for Rude Bob');
  await host.tap('Block');
  await host.tap('Block');
  await expect(host.id('player-Blocked player')).toBeVisible();
  await expect(host.page.locator('body')).not.toContainText('Rude Bob');
  await host.id('start').click();
  await bob.reveal();
  await bob.id('correct').click();
  await bob.tap('Report this card');
  await bob.page.getByRole('radio', { name: 'Misleading' }).click();
  await bob.tap('Send report');
  await expect(bob.text('Thank you. We will review this.')).toBeVisible();
});

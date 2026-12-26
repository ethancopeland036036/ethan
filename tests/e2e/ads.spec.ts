import { expect, test } from '@playwright/test';
import { pool, sql } from '../backend/helpers';
import { party, type Phone } from './phone';

test.describe.configure({ mode: 'serial' });
const campaign = (media: string) => sql(`insert into ad_campaigns (sponsor, headline, kind, media_url, seconds, placements, status, approved) values ('Test Sponsor', 'Hello', 'image', $1, 6, '{lobby_break,game_over}', 'live', true) returning id`, [media]);
test.beforeEach(async () => {
  await sql(`delete from ad_campaigns`);
  await sql(`insert into app_config values ('ads', '{"enabled": true, "networkEnabled": false, "minSecondsBetween": 30, "skipAfterSeconds": 2}') on conflict (key) do update set value = excluded.value`);
});
test.afterAll(async () => { await sql(`delete from ad_campaigns`); await sql(`delete from app_config where key = 'ads'`); await pool.end(); });

test('an announced, closable sponsor ad in the lobby is counted once', async ({ browser }) => {
  const [c] = await campaign('http://127.0.0.1:8090/favicon.ico');
  const [, bob] = (await party(browser, ['Host', 'Bob'])) as [Phone, Phone];
  await bob.id('ready').click();
  await expect(bob.text('Quick ad break')).toBeVisible();
  await expect(bob.id('sponsor-ad')).toHaveCount(0);
  await bob.id('ad-continue').click();
  await expect(bob.id('sponsor-ad')).toContainText('Advertisement');
  await expect(bob.id('sponsor-ad')).toContainText('Sponsored by Test Sponsor');
  await bob.tap('Close ad');
  await expect(bob.id('sponsor-ad')).toHaveCount(0);
  await expect.poll(async () => (await sql(`select impressions, completes from ad_stats_daily where campaign_id = $1`, [c.id]))[0]).toEqual({ impressions: 1, completes: 0 });
});

test('the ad closes by itself when the round starts, and none appear during it', async ({ browser }) => {
  await campaign('http://127.0.0.1:8090/favicon.ico');
  const [host, bob] = (await party(browser, ['Host', 'Bob'])) as [Phone, Phone];
  await bob.id('ready').click();
  await bob.id('ad-continue').click();
  await expect(bob.id('sponsor-ad')).toBeVisible();
  await host.id('start').click();
  await expect(bob.id('sponsor-ad')).toHaveCount(0);
  await bob.reveal();
  await expect(bob.id('sponsor-ad')).toHaveCount(0);
});

test('a broken ad never holds up the game', async ({ browser }) => {
  await campaign('http://127.0.0.1:8090/missing.png');
  const [host, bob] = (await party(browser, ['Host', 'Bob'])) as [Phone, Phone];
  await bob.id('ready').click();
  await bob.id('ad-continue').click();
  await expect(bob.id('ready')).toBeEnabled();
  await expect(bob.id('sponsor-ad')).toHaveCount(0);
  expect(await sql(`select * from ad_stats_daily`)).toEqual([]);
  await host.id('start').click();
  await bob.reveal();
});

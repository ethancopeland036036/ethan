/**
 * Store screenshots, taken from the real app (its web build) in a real room on the local backend.
 * Needs: npm run backend:start, npm run test:e2e:build. Then: npm run screenshots
 * Every name shown is long out of copyright or invented, so no living person or licensed character
 * appears to endorse the app.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { chromium, type Browser } from '@playwright/test';
import { Phone } from '../tests/e2e/phone';

const BASE = 'http://127.0.0.1:8090', OUT = 'store/screenshots';
/** Pixel sizes checked against Apple's screenshot page on 26 December 2026. Play accepts 320 to 3840 px, at most 2:1. */
const SETS = [
  { dir: 'ios-iphone-6.3', w: 1206, h: 2622, view: [402, 874], pad: true },
  { dir: 'ios-iphone-6.9', w: 1320, h: 2868, view: [440, 956], pad: true },
  { dir: 'ios-ipad-13', w: 2064, h: 2752, view: [820, 1080], pad: false },
  { dir: 'play-phone', w: 1080, h: 1920, view: [390, 760], pad: true },
  { dir: 'play-tablet', w: 1600, h: 2560, view: [820, 1240], pad: false },
];
const PEOPLE = ['Harriet Tubman', 'Sherlock Holmes', 'Cleopatra', 'Abraham Lincoln', 'Robin Hood', 'Joan of Arc'];
const font = readFileSync('node_modules/@expo-google-fonts/barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf').toString('base64');

async function shoot(b: Browser, set: (typeof SETS)[number]) {
  const scale = 3;
  const open = async (name: string) => {
    const ctx = await b.newContext({ viewport: { width: set.view[0]!, height: set.view[1]! }, deviceScaleFactor: scale, hasTouch: true, reducedMotion: 'no-preference' });
    const page = await ctx.newPage();
    await page.goto(BASE);
    return new Phone(page, ctx, name);
  };
  const shots: Record<string, Buffer> = {};
  const snap = async (p: Phone, k: string, wait = 600) => { await p.page.waitForTimeout(wait); shots[k] = await p.page.screenshot(); };
  const host = await open('Maya');
  await host.id('custom-decks').click(); await host.id('new-deck').click(); await host.id('deck-name').fill('Legends'); await host.id('create-deck').click();
  await host.id('add-names').fill(PEOPLE.join('\n')); await host.id('add').click(); await host.page.waitForTimeout(4200);
  await host.page.goto(`${BASE}/decks`); await host.page.goto(BASE);
  await host.id('custom-decks').click(); await host.id('new-deck').click(); await host.id('deck-name').fill('Our family'); await host.id('create-deck').click();
  await host.id('add-names').fill('Grandma Rose\nUncle Theo\nCousin Priya\nBiscuit the dog\nCoach Daniels\nAunt Mei'); await host.id('add').click();
  await snap(host, 'deck', 4300);
  await host.page.goto(`${BASE}/quick`); await host.id('quick-start').waitFor(); await host.page.evaluate(() => document.fonts.ready); await snap(host, 'people');
  await host.page.goto(BASE); await host.id('create-room').click(); await host.id('nickname').fill('Maya');
  await host.id('edit-rules').click(); await host.page.getByRole('switch', { name: 'Keep score' }).click(); await host.page.getByRole('radio', { name: '10 min' }).first().click();
  await host.page.getByText('Questions and guesses').scrollIntoViewIfNeeded().catch(() => {}); await snap(host, 'rules'); await host.id('rules-done').click();
  await host.page.getByRole('checkbox', { name: 'Legends (6)' }).click();
  for (const c of ['All athletes', 'Actors and actresses', 'All musicians', 'All characters']) await host.page.getByRole('checkbox', { name: c }).click();
  await host.id('save-room').click();
  const code = (await host.id('room-code').innerText()).trim();
  const guests = await Promise.all(['Theo', 'Priya', 'Grandpa Joe'].map(async (n) => { const p = await open(n); await p.join(code); await p.id('ready').click(); return p; }));
  await snap(host, 'lobby', 900);
  await host.id('start').click();
  const all = [host, ...guests];
  // Whoever is Harriet Tubman, or else the host, has their card in the picture.
  const got = await Promise.all(all.map((p) => p.reveal()));
  const star = all[Math.max(0, got.findIndex((n) => n === 'Harriet Tubman'))]!;
  await star.id('show-again').click(); await star.id('identity-line').first().waitFor(); await snap(star, 'card'); await star.id('identity').click();
  for (const p of [guests[1]!, host, guests[0]!, guests[2]!]) await p.id('correct').click();
  await snap(host, 'results', 900);
  await Promise.all(all.map((p) => p.ctx.close()));

  const CAPTIONS: [string, string][] = [['card', 'Everyone can see who you are. Except you.'], ['lobby', 'One code and everyone is in'], ['people', 'Thousands of people and characters'], ['deck', 'Put your own people in the game'], ['rules', 'Play by your rules'], ['results', 'Different people for everyone']];
  const page = await b.newPage({ viewport: { width: set.w, height: set.h }, deviceScaleFactor: 1 });
  rmSync(`${OUT}/${set.dir}`, { recursive: true, force: true }); mkdirSync(`${OUT}/${set.dir}`, { recursive: true });
  const s = set.w / 1206, top = set.h * 0.2, r = 70 * s;
  for (const [i, [k, words]] of CAPTIONS.entries()) {
    const w = Math.min(set.w * (set.pad ? 0.84 : 0.8), (set.h - top) * 1.02 * (set.view[0]! / set.view[1]!));
    await page.setContent(`<style>@font-face{font-family:D;src:url(data:font/ttf;base64,${font})}*{margin:0;box-sizing:border-box}body{width:${set.w}px;height:${set.h}px;background:#141414;overflow:hidden;font-family:D;color:#fff}
      h1{height:${top}px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:${Math.round((set.pad ? 124 : 82) * s)}px;line-height:1;padding:0 6%;text-wrap:balance}
      img{display:block;margin:0 auto;width:${w}px;border-radius:${r}px;border:${10 * s}px solid #3a3a3a}</style><h1><span>${words}</span></h1><img src="data:image/png;base64,${shots[k]!.toString('base64')}">`);
    await page.evaluate(() => document.fonts.ready);
    const file = `${OUT}/${set.dir}/${i + 1}-${k}.png`;
    await page.screenshot({ path: file });
    // Apple refuses pictures with an alpha channel.
    const type = readFileSync(file)[25];
    if (type !== 2) throw new Error(`${file} has an alpha channel`);
  }
  console.log(set.dir);
}

const server = spawn('node', ['tests/e2e/serve.mjs', process.env.E2E_DIR ?? 'apps/mobile/dist', '8090'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
try { await Promise.all([shoot(browser, SETS[0]!), shoot(browser, SETS[1]!), shoot(browser, SETS[3]!)]); await Promise.all([shoot(browser, SETS[2]!), shoot(browser, SETS[4]!)]); } finally { await browser.close(); server.kill(); }
process.exit(0);

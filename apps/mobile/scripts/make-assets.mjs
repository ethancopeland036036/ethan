// Draws every icon and store graphic from one piece of vector artwork.
// Change MARK or the colors, then run: node apps/mobile/scripts/make-assets.mjs
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../..');
const GOLD = '#D4AF37', BLACK = '#000000';

// 64 x 100 box. A question mark whose dot is a microphone.
const mark = (fg) => `<g stroke="${fg}" stroke-linecap="round" stroke-linejoin="round" fill="none">
  <path d="M13 24C13 11 21 5 32 5S51 12 51 22.5C51 34 32 34 32 47" stroke-width="9"/>
  <rect x="24.5" y="58" width="15" height="21" rx="7.5" fill="${fg}" stroke="none"/>
  <path d="M17.5 70.5a14.5 14.5 0 0 0 29 0M32 85v10M23.5 95.5h17" stroke-width="4.2"/></g>`;
const square = (px, scale, fg, bg) => {
  const h = px * scale, w = h * 0.64;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}">${bg ? `<rect width="100%" height="100%" fill="${bg}"/>` : ''}<svg x="${(px - w) / 2}" y="${(px - h) / 2}" width="${w}" height="${h}" viewBox="0 0 64 100">${mark(fg)}</svg></svg>`;
};
const font = (f) => readFileSync(join(root, 'node_modules/@expo-google-fonts/barlow-condensed', f)).toString('base64');
const feature = `<style>@font-face{font-family:BC;src:url(data:font/ttf;base64,${font('700Bold/BarlowCondensed_700Bold.ttf')})}*{margin:0}</style>
<div style="width:1024px;height:500px;background:#000;display:flex;align-items:center;justify-content:center;gap:64px;font-family:BC">
<svg width="211" height="330" viewBox="0 0 64 100">${mark(GOLD)}</svg><div style="color:#fff;font-size:128px;line-height:.92">The Podcast<br>Game</div></div>`;

// Real letter widths, so names are drawn as large as the screen allows (packages/core fitText).
const FACES = { condensed: 'barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.ttf', clean: 'barlow/700Bold/Barlow_700Bold.ttf', serif: 'bitter/800ExtraBold/Bitter_800ExtraBold.ttf', round: 'nunito/900Black/Nunito_900Black.ttf' };
const { identities } = JSON.parse(readFileSync(join(root, 'packages/identities/generated/identities.json'), 'utf8'));
const CHARS = [...new Set([...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)), ...Array.from({ length: 95 }, (_, i) => String.fromCharCode(161 + i)), ...identities.flatMap((i) => [...i.name])])].sort();

const out = [
  ['apps/mobile/assets/icon.png', 1024, square(1024, 0.68, GOLD, BLACK)],
  ['apps/mobile/assets/icon-dark.png', 1024, square(1024, 0.68, GOLD, null)],
  ['apps/mobile/assets/icon-tinted.png', 1024, square(1024, 0.68, '#FFFFFF', BLACK)],
  // Android may crop to the middle two thirds.
  ['apps/mobile/assets/adaptive-foreground.png', 1024, square(1024, 0.46, GOLD, null)],
  ['apps/mobile/assets/adaptive-monochrome.png', 1024, square(1024, 0.46, '#FFFFFF', null)],
  ['apps/mobile/assets/splash.png', 512, square(512, 0.96, GOLD, null)],
  ['apps/mobile/assets/favicon.png', 64, square(64, 0.8, GOLD, BLACK)],
  ['store/graphics/play-icon-512.png', 512, square(512, 0.68, GOLD, BLACK)],
];
const b = await chromium.launch();
const page = await b.newPage();
for (const [file, px, svg] of out) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<style>*{margin:0}svg{display:block}</style>${svg}`);
  await page.screenshot({ path: join(root, file), omitBackground: !svg.includes('<rect width="100%"') });
}
await page.setViewportSize({ width: 1024, height: 500 });
await page.setContent(feature);
await page.waitForFunction(() => document.fonts.ready.then(() => true));
await page.screenshot({ path: join(root, 'store/graphics/play-feature-1024x500.png') });
writeFileSync(join(root, 'apps/mobile/assets/logo.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 100">${mark(GOLD)}</svg>`);
const metrics = {};
for (const [name, file] of Object.entries(FACES)) {
  const data = readFileSync(join(root, 'node_modules/@expo-google-fonts', file)).toString('base64');
  metrics[name] = await page.evaluate(async ({ name, data, chars }) => {
    const f = new FontFace(name, `url(data:font/ttf;base64,${data})`);
    document.fonts.add(await f.load());
    const c = document.createElement('canvas').getContext('2d');
    c.font = `1000px ${name}`;
    return Object.fromEntries(chars.map((x) => [x, Math.round(c.measureText(x).width) / 1000]));
  }, { name, data, chars: CHARS });
}
writeFileSync(join(root, 'apps/mobile/src/features/display/fontMetrics.json'), JSON.stringify(metrics));
await b.close();

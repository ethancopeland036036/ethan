/**
 * Builds the public website (apps/website/dist) and the copy of the policies inside the app
 * (apps/mobile/src/config/legal.json) from /legal and /site.config.json. No dependencies.
 *   npm run site                 build, with warnings for missing details
 *   npm run site -- --release    refuse to build while a legal detail is missing
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../..'), out = join(here, 'dist');
const cfg = JSON.parse(readFileSync(join(root, 'site.config.json'), 'utf8'));
const release = process.argv.includes('--release');

const LABELS = { owner: 'your name or company', supportEmail: 'support email', address: 'postal address', law: 'governing law', webBase: 'website address' };
const missing = Object.keys(LABELS).filter((k) => !cfg[k]);
if (missing.length) {
  console[release ? 'error' : 'warn'](`site.config.json is missing: ${missing.map((k) => LABELS[k]).join(', ')}`);
  if (release) process.exit(1);
}
const fill = (s) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => cfg[k] || `[${LABELS[k] ?? k}]`);
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The small part of Markdown that /legal uses: headings, paragraphs, "- " lists, bold and links. */
function parse(md) {
  const blocks = []; let title = '';
  for (const raw of fill(md).split('\n')) {
    const l = raw.trim();
    if (!l) continue;
    if (l.startsWith('# ')) title = l.slice(2);
    else if (l.startsWith('## ')) blocks.push({ t: 'h', s: l.slice(3) });
    else if (l.startsWith('- ')) blocks.push({ t: 'li', s: l.slice(2) });
    else if (/^[#|>`]/.test(l)) throw new Error(`Unsupported Markdown: ${l}`);
    else blocks.push({ t: 'p', s: l });
  }
  return { title, blocks };
}
const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
  .replace(cfg.supportEmail ? esc(cfg.supportEmail) : /$^/, (m) => `<a href="mailto:${m}">${m}</a>`);
const html = (b) => b.map((x, i) => x.t === 'h' ? `<h2>${inline(x.s)}</h2>` : x.t === 'p' ? `<p>${inline(x.s)}</p>`
  : `${b[i - 1]?.t === 'li' ? '' : '<ul>'}<li>${inline(x.s)}</li>${b[i + 1]?.t === 'li' ? '' : '</ul>'}`).join('\n');

const PAGES = { privacy: 'Privacy', terms: 'Terms', 'acceptable-use': 'Content rules', copyright: 'Copyright', advertising: 'Ads', 'delete-data': 'Delete my data', support: 'Help' };
const docs = Object.fromEntries(Object.keys(PAGES).map((k) => [k, parse(readFileSync(join(root, 'legal', `${k}.md`), 'utf8'))]));
writeFileSync(join(root, 'apps/mobile/src/config/legal.json'), `${JSON.stringify(docs, null, 1)}\n`);

const CSP = "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'";
const page = (title, body, { desc = cfg.tagline, script = '', cls = '', index = true } = {}) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<title>${esc(title === cfg.appName ? title : `${title} | ${cfg.appName}`)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${cfg.webBase ? `<meta property="og:image" content="${esc(cfg.webBase)}/share.png">\n` : ''}${index ? '' : '<meta name="robots" content="noindex">\n<meta name="referrer" content="no-referrer">\n'}<meta name="color-scheme" content="dark light">
<link rel="icon" href="/icon.png">
<link rel="stylesheet" href="/style.css">
</head>
<body class="${cls}">
<header><a class="brand" href="/"><img src="/icon.png" alt="" width="36" height="36">${esc(cfg.appName)}</a></header>
<main>
${body}
</main>
<footer><nav aria-label="Policies">${Object.entries(PAGES).map(([k, l]) => `<a href="/${k}">${l}</a>`).join('')}</nav></footer>
${script ? `<script src="${script}"></script>\n` : ''}</body>
</html>
`;
const stores = [cfg.appStoreUrl && `<a class="button" href="${esc(cfg.appStoreUrl)}">Get it for iPhone</a>`, cfg.playStoreUrl && `<a class="button" href="${esc(cfg.playStoreUrl)}">Get it for Android</a>`].filter(Boolean).join('') || '<p class="soon">Coming soon to iPhone and Android</p>';

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const put = (p, s) => { mkdirSync(dirname(join(out, p)), { recursive: true }); writeFileSync(join(out, p), s); };
cpSync(join(here, 'static'), out, { recursive: true });
cpSync(join(root, 'store/graphics/play-icon-512.png'), join(out, 'icon.png'));
cpSync(join(root, 'store/graphics/play-feature-1024x500.png'), join(out, 'share.png'));
for (const w of ['600SemiBold', '700Bold']) cpSync(join(root, `node_modules/@expo-google-fonts/barlow-condensed/${w}/BarlowCondensed_${w}.ttf`), join(out, `display-${w.slice(0, 3)}.ttf`));

put('index.html', page(cfg.appName, `<section class="hero"><div><h1>Who are you?</h1><p class="lead">${esc(cfg.tagline)}</p>${stores}</div><div class="phone" role="img" aria-label="A phone held sideways showing a name in huge letters"><span>Harriet</span><span>Tubman</span></div></section>
<section class="facts"><p><strong>2 to 20 players.</strong> iPhone and Android together, with a room code, link or QR code.</p><p><strong>No two people alike.</strong> In a room, everyone gets someone different.</p><p><strong>Works offline.</strong> Quick Play needs no signal and no account.</p><p><strong>Your own people too.</strong> Paste in friends and family and play with them.</p></section>`));
for (const k of Object.keys(PAGES)) put(`${k}.html`, page(docs[k].title, `<article><h1>${esc(docs[k].title)}</h1>\n${html(docs[k].blocks)}</article>`));
// Invitation links. The app opens these itself when installed; this page is for everyone else.
const invite = (title, label) => page(title, `<section class="invite"><h1>${title}</h1><p>${label}</p><p id="code" class="code"></p><p><a id="open" class="button" href="/">Open the app</a></p><p>Don’t have it yet?</p>${stores}<p class="small">Then choose ${title === 'Join the game' ? '<strong>Join Room</strong>' : '<strong>Custom Decks, Import a deck</strong>'} and type the code.</p></section>`, { script: '/invite.js', index: false });
put('r/index.html', invite('Join the game', 'Room code'));
put('d/index.html', invite('Someone shared a deck', 'Deck code'));
put('404.html', page('Page not found', '<section class="invite"><h1>Page not found</h1><p><a class="button" href="/">Go home</a></p></section>', { index: false }));
put('invite.js', `var m=/^\\/(r|d)\\/([0-9A-Za-z]{4,24})\\/?$/.exec(location.pathname);if(m){var c=m[2].toUpperCase();document.getElementById('code').textContent=c;document.getElementById('open').href='${cfg.scheme}://'+m[1]+'/'+c}else{document.getElementById('open').hidden=true}\n`);
// Lets iPhone and Android open invitation links straight in the app.
if (cfg.appleTeamId) put('.well-known/apple-app-site-association', JSON.stringify({ applinks: { details: [{ appIDs: [`${cfg.appleTeamId}.${cfg.bundleId}`], components: [{ '/': '/r/*' }, { '/': '/d/*' }] }] } }));
if (cfg.androidCertSha256.length) put('.well-known/assetlinks.json', JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: cfg.bundleId, sha256_cert_fingerprints: cfg.androidCertSha256 } }]));
// Netlify and Cloudflare Pages both read these two files.
put('_redirects', '/r/* /r/index.html 200\n/d/* /d/index.html 200\n');
put('_headers', '/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n/.well-known/*\n  Content-Type: application/json\n');
console.log(`Website built in apps/website/dist (${Object.keys(PAGES).length + 4} pages)`);

// Static file server with single-page fallback, for the exported web build of the app.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const [dir = 'apps/mobile/dist', port = '8090'] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };
createServer(async (q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = extname(path) ? path : 'index.html';
  try { const b = await readFile(join(dir, file)); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(b); } catch { r.writeHead(404).end('not found'); }
}).listen(Number(port), () => console.log(`serving ${dir} on ${port}`));

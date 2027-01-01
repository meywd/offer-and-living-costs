// Serves both sites on this computer, each on its own origin, with the headers from their
// _headers files. Offer Check then asks the local Living Costs, not the published one.
//   npm start
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLISHED = 'https://us-living-costs.pages.dev';
const LOCAL = 'http://localhost:8138';
const SITES = [['living-costs', 8138, LOCAL], ['offer-check', 8137, 'http://127.0.0.1:8137']];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function readHeaders(text) {
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\//.test(line)) rules.push([line.trim(), []]);
    else if (line.trim()) { const i = line.indexOf(':'); rules.at(-1)[1].push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); }
  }
  return rules;
}
for (const [site, port, url] of SITES) {
  const root = fileURLToPath(new URL(`../sites/${site}`, import.meta.url));
  const rules = readHeaders(await readFile(join(root, '_headers'), 'utf8'));
  createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, url).pathname);
    const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
    try {
      if (!file.startsWith(root + sep)) throw new Error('outside the site');
      let body = await readFile(file);
      if (/\.(?:js|json|html)$/.test(file)) body = body.toString().replaceAll(PUBLISHED, LOCAL);
      for (const [pattern, list] of rules) if (pattern === path || pattern === '/*') for (const [name, value] of list) response.setHeader(name, value.replaceAll(PUBLISHED, LOCAL));
      response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
      response.setHeader('Cache-Control', 'no-store');
      response.end(body);
    } catch { response.statusCode = 404; response.end('Not found'); }
  }).listen(port, '127.0.0.1', () => console.log(`${site}: ${url}/`));
}

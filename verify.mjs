// Compares the live free site with the Shopify store, page by page (both are only read).
// Usage: node static-site/verify.mjs [liveAddress]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { gql, SHOP, ROOT } from '../scripts/lib/shopify.mjs';

const LIVE = (process.argv[2] || JSON.parse(fs.readFileSync(path.join(ROOT, 'static-site/site-settings.json'))).siteUrl).replace(/\/$/, '');
const password = fs.readFileSync(ROOT + '/.env', 'utf8').match(/store\s*password\s*:\s*(\S+)/i)[1];
let failures = 0;
const check = (name, ok, info = '') => { if (!ok) failures++; console.log(ok ? 'PASS' : 'FAIL', name, info); };

const jar = {};
const keep = (r) => { for (const c of r.headers.getSetCookie()) { const [k, ...v] = c.split(';')[0].split('='); jar[k] = v.join('='); } };
keep(await fetch(`https://${SHOP}/password`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ form_type: 'storefront_password', password }) }));
async function get(base, p) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(base + p, { headers: base.includes(SHOP) ? { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') } : {}, signal: AbortSignal.timeout(60000) });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      return { status: r.status, url: r.url, html: await r.text() };
    } catch (e) { if (attempt >= 5) throw e; await new Promise((ok) => setTimeout(ok, 2500 * attempt)); }
  }
}
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ javaScriptEnabled: false });
await context.route('**/*', (r) => r.abort());
const dom = await context.newPage();
async function read(html) {
  await dom.setContent(html, { waitUntil: 'domcontentloaded' });
  return dom.evaluate(() => {
    const main = document.querySelector('#MainContent');
    main.querySelectorAll('script,style,input[type=hidden]').forEach((e) => e.remove());
    const clean = (s) => s.replace(/\s+/g, ' ').trim();
    return {
      title: document.title.trim(), description: document.querySelector('meta[name=description]')?.content || '',
      blocks: [...main.querySelectorAll('h1,h2,h3,p,li,summary,label,.hs-price,.hs-total,td,th,.hs-btn')].map((e) => clean(e.textContent)).filter(Boolean),
      nav: [...document.querySelectorAll('.hs-nav a, .hs-footer a')].map((a) => clean(a.textContent)).filter((t) => t),
      products: [...new Set([...main.querySelectorAll('.hs-card__title a')].map((a) => a.getAttribute('href').split('?')[0].split('/products/')[1]))],
      pictures: [...document.querySelectorAll('img')].map((i) => i.getAttribute('src')).filter(Boolean),
      next: main.querySelector('[data-load-more]')?.getAttribute('href') || '',
    };
  });
}

// wording that is intentionally different because there is no Shopify checkout
const EXPECTED = /checkout|check out|Orders are placed on WhatsApp|Pay only using details|send the order on WhatsApp|not shown on the website|date of your order/i;
const data = await gql(`{ products(first:100, query:"status:active"){ nodes{ handle title variants(first:100){ nodes{ legacyResourceId price } } } } collections(first:100){ nodes{ handle } } }`);
const pictures = new Set();

const pages = ['/', '/pages/about', '/pages/faq', '/pages/custom-design', '/pages/complete-home-furniture', '/pages/contact', '/collections', ...data.products.nodes.map((p) => `/products/${p.handle}`)];
const different = [];
for (const p of pages) {
  const [s, l] = [await get(`https://${SHOP}`, p), await get(LIVE, p)];
  if (l.status !== 200) { different.push(`${p}: HTTP ${l.status}`); continue; }
  const a = await read(s.html), b = await read(l.html);
  b.pictures.forEach((x) => pictures.add(x));
  const have = new Set(b.blocks);
  const missing = a.blocks.filter((t) => !have.has(t) && !EXPECTED.test(t));
  const problems = [];
  if (a.title !== b.title) problems.push('title');
  if (a.description !== b.description) problems.push('description');
  if (a.nav.join('|') !== b.nav.join('|')) problems.push('menu or footer');
  if (a.pictures.length !== b.pictures.length) problems.push(`pictures ${a.pictures.length}|${b.pictures.length}`);
  if (missing.length) problems.push(`${missing.length} text blocks, e.g. "${missing[0].slice(0, 90)}"`);
  if (problems.length) different.push(`${p}: ${problems.join('; ')}`);
}
check('page text, titles, menus and picture count', !different.length, `${pages.length} pages compared`);
different.slice(0, 12).forEach((d) => console.log('     ', d));

const mismatched = [];
let listed = 0;
for (const handle of ['all', ...data.collections.nodes.map((c) => c.handle)]) {
  const p = `/collections/${handle}`;
  const s = await get(`https://${SHOP}`, p);
  if (s.status !== 200) continue;
  let a = await read(s.html);
  const expected = [...a.products];
  while (a.next) { a = await read((await get(`https://${SHOP}`, a.next.replace(/&amp;/g, '&'))).html); expected.push(...a.products); }
  const l = await get(LIVE, p);
  const b = await read(l.html);
  b.pictures.forEach((x) => pictures.add(x));
  listed++;
  if (l.status !== 200 || [...new Set(expected)].join() !== b.products.join()) mismatched.push(`${handle} (${new Set(expected).size}|${b.products.length})`);
}
check('collections list the same products in the same order', !mismatched.length, `${listed} collections ${mismatched.slice(0, 8).join(', ')}`);

const catalog = JSON.parse((await get(LIVE, '/assets/products.json')).html);
const wrong = [];
let variants = 0;
for (const p of data.products.nodes) {
  const live = catalog[p.handle];
  if (!live || live.title !== p.title || live.variants.length !== p.variants.nodes.length) { wrong.push(p.handle); continue; }
  for (const v of p.variants.nodes) { variants++; const m = live.variants.find((x) => String(x.id) === v.legacyResourceId); if (!m || m.price !== Math.round(Number(v.price) * 100)) wrong.push(`${p.handle} price`); if (m?.image) pictures.add(m.image); }
}
check('product names, options and prices match Shopify admin', !wrong.length && Object.keys(catalog).length === data.products.nodes.length, `${data.products.nodes.length} products, ${variants} options ${wrong.slice(0, 5).join(', ')}`);

const queue = [...pictures].map((x) => x.replace(LIVE, ''));
const broken = [];
const total = queue.length;
await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) { const u = queue.shift(); const r = await fetch(LIVE + u, { method: 'HEAD', signal: AbortSignal.timeout(60000) }).catch(() => null); if (!r?.ok || !/^image\//.test(r.headers.get('content-type') || '')) broken.push(u); } }));
check('every picture loads on the live site', !broken.length, `${total} pictures ${broken.slice(0, 4).join(' ')}`);

for (const p of ['/cart', '/checkout', '/search', '/policies/shipping-policy', '/policies/refund-policy', '/policies/privacy-policy', '/policies/terms-of-service', '/sitemap.xml', '/robots.txt']) {
  const r = await get(LIVE, p); if (r.status !== 200) check(`page ${p}`, false, `HTTP ${r.status}`);
}
const map = (await get(LIVE, '/sitemap.xml')).html;
check('sitemap uses the live address', map.includes(`${LIVE}/products/`) && !map.includes('pages.dev'));
check('unknown pages show the 404 page', (await get(LIVE, '/not-a-page')).status === 404);
await browser.close();
console.log(`${failures} failure(s)`);

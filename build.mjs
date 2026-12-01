// Builds a standalone copy of the HS Looms storefront into static-site/dist.
// Only READS from the Shopify store. Run from the project folder:  node static-site/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { gql, SHOP, ROOT } from '../scripts/lib/shopify.mjs';
import { POLICIES } from '../content/policies.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(HERE, 'dist');
const config = JSON.parse(fs.readFileSync(path.join(HERE, 'site-settings.json'), 'utf8'));
const SITE = config.siteUrl.replace(/\/$/, '');
const password = (fs.readFileSync(path.join(ROOT, '.env'), 'utf8').match(/store\s*password\s*:\s*(\S+)/i) || [])[1];
const ORIGIN = `https://${SHOP}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- read from the storefront ---------- */
const jar = {};
const keep = (res) => { for (const c of res.headers.getSetCookie()) { const [k, ...v] = c.split(';')[0].split('='); jar[k] = v.join('='); } };
const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
if (password) keep(await fetch(`${ORIGIN}/password`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ form_type: 'storefront_password', password }) }));
async function get(pathname) {
  for (let attempt = 1; ; attempt++) {
    try {
      let url = ORIGIN + pathname;
      for (let hop = 0; hop < 6; hop++) {
        const res = await fetch(url, { redirect: 'manual', headers: { cookie: cookie(), 'Accept-Language': 'en' }, signal: AbortSignal.timeout(60000) });
        keep(res);
        if (res.status >= 300 && res.status < 400) { url = new URL(res.headers.get('location'), url).href; continue; }
        if (url.includes('/password')) throw new Error('password page returned: check "Store password" in .env');
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await wait(120);
        return await res.text();
      }
      throw new Error('too many redirects');
    } catch (e) {
      if (attempt >= 5) throw new Error(`${pathname}: ${e.message}`);
      await wait(2500 * attempt);
    }
  }
}

/* ---------- extract only our own markup ---------- */
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ javaScriptEnabled: false });
await context.route('**/*', (r) => r.abort());
const dom = await context.newPage();
async function parse(html, mode) {
  await dom.setContent(html, { waitUntil: 'domcontentloaded' });
  return dom.evaluate((mode) => {
    document.querySelectorAll('script:not([type="application/json"]):not([type="application/ld+json"]), link, style[data-shopify], shopify-forms-embed, .shopify-challenge__container').forEach((e) => e.remove());
    // account features do not exist outside Shopify
    document.querySelectorAll('a[href*="/account"], a[href*="customer_authentication"], a[href*="shopify.com/authentication"]').forEach((e) => e.remove());
    document.querySelectorAll('form').forEach((f) => {
      const type = f.querySelector('[name=form_type]')?.value;
      if (type === 'contact') f.dataset.staticForm = f.hasAttribute('data-design-form') ? 'design' : 'contact';
      if (type === 'customer') f.dataset.staticForm = 'newsletter';
      if (f.dataset.staticForm || f.hasAttribute('data-product-form')) { f.removeAttribute('action'); f.querySelectorAll('input[name=form_type],input[name=utf8],input[name=product-id],input[name=section-id]').forEach((i) => i.remove()); }
    });
    document.querySelectorAll('img[srcset]').forEach((img) => { img.removeAttribute('srcset'); img.removeAttribute('sizes'); });
    if (mode === 'fragment') return document.body.innerHTML;
    const meta = (s) => document.querySelector(s)?.getAttribute('content') || '';
    const pick = (s) => document.querySelector(s)?.innerHTML || '';
    return {
      title: document.title.trim(), description: meta('meta[name=description]'), ogType: meta('meta[property="og:type"]'),
      header: pick('#header-group'), main: pick('#MainContent'), footer: pick('body footer'),
      drawer: document.querySelector('#shopify-section-hs-cart-drawer')?.outerHTML || '',
    };
  }, mode);
}

/* ---------- output ---------- */
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'assets/fonts'), { recursive: true });
const write = (rel, text) => { const f = path.join(DIST, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
/* pictures are copied into the site so it never depends on Shopify */
const pictures = new Map();
function localise(text) {
  // JSON inside the pages writes slashes and ampersands in escaped form
  const BS = String.fromCharCode(92);
  const plain = text.split(BS + '/').join('/').split(BS + 'u0026').join('&');
  const picture = /(https?:)?\/\/[\w.-]+(?:\/cdn\/shop|\/s\/files)\/[^"'\s,|<>()]+?\.(?:webp|jpe?g|png)(?:\?[^"'\s,|<>()]*)?/gi;
  return plain.replace(picture, (found, scheme) => {
    const url = new URL((scheme ? '' : 'https:') + found.replace(/&amp;/g, '&'));
    url.searchParams.delete('width');
    const local = `/assets/img/${path.basename(url.pathname).replace(/.w+$/, '')}.webp`;
    pictures.set(local, url.href);
    return scheme ? SITE + local : local;
  });
}
const clean = (html) => localise(html).split(ORIGIN).join(SITE).split(`//${SHOP}`).join(SITE.replace(/^https?:/, '')).split(SHOP).join(SITE.replace(/^https?:\/\//, ''))
  .replace(/The options available for your order are shown at checkout\. On WhatsApp orders, we share/g, 'Orders are placed on WhatsApp. We share')
  .replace(/Pay only through checkout or details sent from/g, 'Pay only using details sent from')
  .replace(/Add the piece to your cart and check out, or tap/g, 'Add pieces to your cart and send the order on WhatsApp, or tap')
  .replace(/Charges not shown at checkout/g, 'Charges not shown on the website')
  .replace(/Include your order number and the name used at checkout\./g, 'Include your name and the date of your order.');

for (const f of ['hs-theme.css', 'hs-theme.js', 'hs-3d.js', 'hs-furniture.js', 'hs-three.min.js', 'hs-tex-wood.webp', 'hs-tex-weave.webp', 'hs-tex-linen.webp', 'hs-tex-floor.webp', 'hs-favicon.svg']) fs.copyFileSync(path.join(ROOT, 'theme/assets', f), path.join(DIST, 'assets', f));
for (const f of ['base.css', 'static-shim.js']) fs.copyFileSync(path.join(HERE, 'src', f), path.join(DIST, 'assets', f));
let faces = '';
for (const [family, weights] of [['Poppins', [300, 400, 500, 600]], ['Roboto', [300, 400, 500, 600]]]) {
  for (const w of weights) {
    const name = `${family.toLowerCase()}-latin-${w}-normal.woff2`;
    fs.copyFileSync(path.join(ROOT, 'node_modules/@fontsource', family.toLowerCase(), 'files', name), path.join(DIST, 'assets/fonts', name));
    faces += `@font-face{font-family:${family};font-weight:${w};font-style:normal;font-display:swap;src:url(fonts/${name}) format("woff2")}\n`;
  }
}
write('assets/fonts.css', faces);

const settings = JSON.parse(fs.readFileSync(path.join(ROOT, 'theme/config/settings_data.json'), 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, '')).current;
const swatches = Object.fromEntries(String(settings.hs_swatches).split('\n').map((l) => l.split(':').map((x) => x.trim())).filter((p) => p[1]));
const vars = `:root{--hs-ivory:${settings.hs_ivory};--hs-sand:${settings.hs_sand};--hs-ink:${settings.hs_ink};--hs-walnut:${settings.hs_walnut};--hs-clay:${settings.hs_clay};--hs-sage:${settings.hs_sage};--hs-head:Poppins,sans-serif;--hs-body:Roboto,sans-serif}`;
const runtime = {
  viewer: '/assets/hs-3d.js',
  studio: { three: '/assets/hs-three.min.js', furniture: '/assets/hs-furniture.js', textures: Object.fromEntries(['wood', 'weave', 'linen', 'floor'].map((k) => [k, `/assets/hs-tex-${k}.webp`])) },
  moneyFormat: 'Rs.{{amount}}', whatsapp: String(settings.hs_whatsapp).replace(/\D/g, ''),
  routes: { add: '/cart/add.js', change: '/cart/change.js', update: '/cart/update.js', search: '/search' },
  strings: { add: 'Add to cart', unavailable: 'Unavailable', loading: 'Loading…', cartError: 'Could not update your cart. Please try again.', fileTooBig: 'Please choose an image smaller than 5 MB.', waProduct: settings.hs_wa_product_intro, waDesign: settings.hs_wa_design_intro },
};
const site = { formEndpoint: config.formEndpoint || '', brand: settings.hs_brand, cartIntro: settings.hs_wa_cart_intro, cartNote: 'Made to order: production begins after order confirmation. Delivery charges and payment are confirmed on WhatsApp.', swatches };

const esc = (s) => String(s).replace(/&(?!\w+;|#\d+;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
let chrome; // header, footer and cart drawer shared by pages made here
function page(url, p) {
  const canonical = SITE + (url === '/' ? '/' : url);
  const ld = { '@context': 'https://schema.org', '@type': 'FurnitureStore', name: settings.hs_brand, url: SITE, telephone: `+${runtime.whatsapp}`, areaServed: 'PK', priceRange: 'PKR' };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}</title>
${p.description ? `<meta name="description" content="${esc(p.description)}">` : ''}
${p.noindex ? '<meta name="robots" content="noindex">' : ''}
<link rel="canonical" href="${canonical}">
<meta property="og:site_name" content="${esc(settings.hs_brand)}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description || '')}">
<meta property="og:type" content="${p.ogType || 'website'}">
<meta property="og:url" content="${canonical}">
${shareImage(p.main)}
<link rel="icon" type="image/svg+xml" href="/assets/hs-favicon.svg">
<link rel="preload" href="/assets/fonts/poppins-latin-300-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/fonts.css">
<link rel="stylesheet" href="/assets/base.css">
<style>${vars}</style>
<link rel="stylesheet" href="/assets/hs-theme.css">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<script>document.documentElement.classList.add('hs-anim');window.HS=${JSON.stringify(runtime)};window.HSSITE=${JSON.stringify(site)};</script>
<script src="/assets/static-shim.js"></script>
<script src="/assets/hs-theme.js" defer></script>
</head>
<body>
<a class="hs-skip" href="#MainContent">Skip to content</a>
<div class="page-wrapper">
<div id="header-group">${p.header ?? chrome.header}</div>
<main id="MainContent">${p.main}</main>
<footer>${p.footer ?? chrome.footer}</footer>
</div>
${p.drawer ?? chrome.drawer}
</body>
</html>
`;
}
function shareImage(main) {
  const found = localise(main || '').match(new RegExp('<img[^>]+src="(/assets/img/[^"]+)"'));
  return found ? `<meta property="og:image" content="${SITE}${found[1]}">` : '';
}
const emit = (url, p) => write(url === '/' ? 'index.html' : `${url.replace(/^\//, '')}/index.html`, clean(page(url, p)));

/* ---------- pages ---------- */
const data = await gql(`{ products(first:100, query:"status:active"){ nodes{ legacyResourceId handle title createdAt } } collections(first:100){ nodes{ handle } } }`);
const urls = [];
const copy = async (url, from = url) => {
  const html = await get(from);
  if (!html) { console.log('! missing', from); return null; }
  const p = await parse(html);
  if (!p.main) throw new Error(`no content found on ${from}`);
  emit(url, p); urls.push(url);
  return p;
};

const home = await copy('/');
chrome = { header: home.header, footer: home.footer, drawer: home.drawer };
for (const h of ['about', 'faq', 'custom-design', 'complete-home-furniture', 'contact']) await copy(`/pages/${h}`);
await copy('/collections');
await copy('/cart');
await copy('/search');
console.log('main pages done');

const index = {};
for (const product of data.products.nodes) {
  const url = `/products/${product.handle}`;
  const p = await copy(url);
  if (!p) continue;
  await dom.setContent(p.main, { waitUntil: 'domcontentloaded' });
  const info = await dom.evaluate(() => ({
    variants: JSON.parse(document.querySelector('[data-variants]').textContent),
    options: [...document.querySelectorAll('[data-buy-box] [data-option]')].map((f) => f.dataset.option),
    recommend: document.querySelector('[data-recommend]')?.dataset.recommend || '',
  }));
  index[product.handle] = {
    title: product.title, created: product.createdAt, options: info.options,
    variants: info.variants.map((v) => { const src = v.featured_media?.preview_image?.src; return { id: v.id, price: v.price, compare: v.compare_at_price, available: v.available, values: v.options, image: src ? localise(`${src}${src.includes('?') ? '&' : '?'}width=240`) : '' }; }),
  };
  for (const section of ['hs-card', 'hs-quickview']) {
    const html = await get(`${url}?section_id=${section}`);
    write(`fragments/${section}/${product.handle}.html`, clean(await parse(html, 'fragment')));
  }
  if (info.recommend) {
    const html = await get(info.recommend.replace(/&amp;/g, '&'));
    if (html) write(`fragments/recommend/${product.legacyResourceId}.html`, clean(await parse(html, 'fragment')));
  }
  process.stdout.write('.');
}
console.log(`\nproducts done: ${Object.keys(index).length}`);

const handles = [...new Set(['all', ...data.collections.nodes.map((c) => c.handle)])];
for (const handle of handles) {
  const url = `/collections/${handle}`;
  const html = await get(url);
  if (!html) continue;
  const p = await parse(html);
  // gather every page of the collection into one grid; the browser shows them in steps
  const cards = [];
  await dom.setContent(p.main, { waitUntil: 'domcontentloaded' });
  let next = await dom.evaluate(() => document.querySelector('[data-load-more]')?.getAttribute('href') || '');
  while (next) {
    const more = await parse(await get(next.replace(/&amp;/g, '&')));
    await dom.setContent(more.main, { waitUntil: 'domcontentloaded' });
    const got = await dom.evaluate(() => ({ cards: [...document.querySelectorAll('[data-product-grid]>*')].map((e) => e.outerHTML), next: document.querySelector('[data-load-more]')?.getAttribute('href') || '' }));
    cards.push(...got.cards); next = got.next;
  }
  await dom.setContent(p.main, { waitUntil: 'domcontentloaded' });
  p.main = await dom.evaluate((extra) => {
    const grid = document.querySelector('[data-product-grid]');
    if (grid) grid.insertAdjacentHTML('beforeend', extra.join(''));
    document.querySelector('[data-load-more]')?.parentElement.remove();
    return document.body.innerHTML;
  }, cards);
  emit(url, p); urls.push(url);
  process.stdout.write('.');
}
console.log(`\ncollections done: ${handles.length}`);
await browser.close();

/* checkout, policies and not-found pages */
const simple = (inner) => `<div class="hs-section hs-s-ivory" style="--pt:56px;--pb:96px"><div class="hs-wrap hs-narrow hs-prose">${inner}</div></div>`;
emit('/checkout', { title: `Checkout | ${settings.hs_brand}`, noindex: true, main: simple(`<h1>Checkout</h1><p>Check your items, add your delivery details and send the order on WhatsApp. We confirm the price, delivery and payment with you before production begins.</p><div data-checkout></div>`) });
const PRIVACY = '<h2>What we collect</h2><p>When you send an order, enquiry or design request, we receive the details you include, such as your name, phone number, email, city, address and message.</p><h2>How we use it</h2><p>Only to reply to you, prepare quotations, make and deliver your order, and provide aftercare.</p><h2>WhatsApp and other services</h2><p>Messages are sent through WhatsApp and are covered by its own privacy terms. Our website host may keep standard technical logs.</p><h2>On your device</h2><p>Your cart and recently viewed items are saved in your own browser. You can clear them in your browser settings.</p><h2>Your choices</h2><p>Message us to ask what we hold about you, or to correct or delete it.</p>';
for (const [slug, title, body] of [['shipping-policy', 'Shipping Policy', POLICIES.SHIPPING_POLICY], ['refund-policy', 'Refund Policy', POLICIES.REFUND_POLICY], ['terms-of-service', 'Terms of Service', POLICIES.TERMS_OF_SERVICE], ['privacy-policy', 'Privacy Policy', PRIVACY]]) {
  emit(`/policies/${slug}`, { title: `${title} | ${settings.hs_brand}`, description: `${title} of ${settings.hs_brand}.`, main: simple(`<h1>${title}</h1>${body}`) }); urls.push(`/policies/${slug}`);
}
write('404.html', clean(page('/404', { title: `Page not found | ${settings.hs_brand}`, noindex: true, main: simple('<h1>Page not found</h1><p>That page does not exist. Browse our furniture or message us on WhatsApp.</p><p><a class="hs-btn hs-btn--solid" href="/collections/all">Browse furniture</a></p>') })));

write('assets/products.json', JSON.stringify(index));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.filter((u) => !['/cart', '/search'].includes(u)).map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nDisallow: /cart\nDisallow: /checkout\nDisallow: /search\nSitemap: ${SITE}/sitemap.xml\n`);
write('_headers', '/assets/*\n  Cache-Control: public, max-age=86400\n');

/* download every picture referenced by the pages */
fs.mkdirSync(path.join(DIST, 'assets/img'), { recursive: true });
const waiting = [...pictures];
console.log(`downloading ${waiting.length} pictures`);
await Promise.all(Array.from({ length: 8 }, async () => {
  while (waiting.length) {
    const [local, url] = waiting.shift();
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url, { headers: { Accept: 'image/webp,image/*', cookie: cookie() }, signal: AbortSignal.timeout(60000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        fs.writeFileSync(path.join(DIST, local.slice(1)), Buffer.from(await res.arrayBuffer()));
        break;
      } catch (e) { if (attempt >= 4) throw new Error(`${url}: ${e.message}`); await wait(2000 * attempt); }
    }
  }
}));

/* safety check: nothing private or Shopify-specific may be published */
const secrets = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n').filter((l) => /secret|password|client/i.test(l)).map((l) => l.split(/:(.*)/)[1]?.trim()).filter((v) => v && v.length > 3);
let files = 0, bytes = 0; const problems = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const full = path.join(d, f.name);
    if (f.isDirectory()) { walk(full); continue; }
    files++; bytes += fs.statSync(full).size;
    if (!/\.(html|js|json|css|xml|txt)$/.test(f.name)) continue;
    const text = fs.readFileSync(full, 'utf8');
    if (secrets.some((s) => (s.length > 12 ? text.includes(s) : new RegExp(`password["'=:\\s]+${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text)))) problems.push(`secret in ${f.name}`);
    if (/myshopify\.com|cdn\.shopify\.com|\/cdn\/shop\//.test(text)) problems.push(`shopify link in ${path.relative(DIST, full)}`);
  }
})(DIST);
console.log(`built ${files} files, ${(bytes / 1048576).toFixed(1)} MB, in static-site/dist`);
console.log(problems.length ? `CHECK: ${[...new Set(problems)].slice(0, 10).join(' | ')}` : 'safety check passed: no secrets and no Shopify links');

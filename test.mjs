// Tests the built site in Chrome and compares its layout with the Shopify store (read only).
// Start the preview first (node static-site/preview.mjs), then: node static-site/test.mjs [--compare]
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { SHOP, ROOT } from '../scripts/lib/shopify.mjs';

const BASE = process.env.BASE || 'http://localhost:8080';
const shots = ROOT + '/research/screenshots';
fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
let failures = 0;
const check = (name, ok, info = '') => { if (!ok) failures++; console.log(ok ? 'PASS' : 'FAIL', name, info); };

if (process.argv.includes('--compare')) {
  const password = fs.readFileSync(ROOT + '/.env', 'utf8').match(/store\s*password\s*:\s*(\S+)/i)[1];
  for (const [label, viewport] of [['desktop', { width: 1366, height: 800 }], ['mobile', { width: 390, height: 844 }]]) {
    console.log(`== layout comparison, ${label} (Shopify | free copy)`);
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', isMobile: label === 'mobile', hasTouch: label === 'mobile' });
    await context.request.post(`https://${SHOP}/password`, { form: { form_type: 'storefront_password', password } });
    const page = await context.newPage();
    for (const p of ['/', '/pages/about', '/pages/faq', '/pages/custom-design', '/pages/complete-home-furniture', '/pages/contact', '/collections', '/collections/living-room-furniture', '/products/sheesham-panel-bed']) {
      const measure = async (url, name) => {
        await page.goto(url, { waitUntil: 'load', timeout: 90000 });
        await page.addStyleTag({ content: '#preview-bar-iframe,#PBarNextFrameWrapper{display:none!important}' });
        await page.waitForTimeout(2500);
        await page.screenshot({ path: `${shots}/cmp-${name}-${label}-${p.replace(/\W+/g, '_')}.png` });
        return page.evaluate(() => ({
          sections: [...document.querySelectorAll('main .hs-section')].map((e) => e.offsetHeight),
          type: [...document.querySelectorAll('main h1, main h2, main p, .hs-nav__top, main .hs-btn')].slice(0, 40).map((e) => { const s = getComputedStyle(e); return `${e.tagName} ${s.fontFamily.split(',')[0].replace(/"/g, '')} ${s.fontSize} ${s.fontWeight} ${s.color}`; }),
        }));
      };
      const a = await measure(`https://${SHOP}${p}`, 'shopify');
      const b = await measure(`${BASE}${p}`, 'free');
      const worst = a.sections.reduce((m, h, i) => Math.max(m, Math.abs(h - (b.sections[i] ?? 0))), 0);
      const differs = a.type.map((t, i) => (t === b.type[i] ? null : `${t}  |  ${b.type[i]}`)).filter(Boolean);
      check(`${p}`, a.sections.length === b.sections.length && worst <= 40 && differs.length <= 1, `sections ${a.sections.length}|${b.sections.length}, biggest height gap ${worst}px, type differences ${differs.length}`);
      differs.slice(0, 3).forEach((d) => console.log('     ', d));
      if (worst > 40) console.log('      heights', a.sections.join(','), '\n      free   ', b.sections.join(','));
    }
    await context.close();
  }
} else {
  for (const [label, viewport] of [['desktop', { width: 1366, height: 800 }], ['mobile', { width: 390, height: 844 }]]) {
    console.log(`== ${label}`);
    const context = await browser.newContext({ viewport, isMobile: label === 'mobile', hasTouch: label === 'mobile' });
    const opened = [];
    await context.route('https://wa.me/**', (r) => { opened.push(decodeURIComponent(r.request().url())); r.fulfill({ body: 'whatsapp' }); });
    const external = [];
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
    page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url().slice(0, 100)}`));
    page.on('request', (r) => { const u = new URL(r.url()); if (!['localhost', '127.0.0.1', 'wa.me', new URL(BASE).hostname].includes(u.hostname) && u.protocol.startsWith('http')) external.push(u.hostname); });
    const go = async (p) => { await page.goto(BASE + p, { waitUntil: 'load' }); await page.waitForTimeout(1500); };
    const walk = async () => { const h = await page.evaluate(() => document.body.scrollHeight); for (let y = 0; y < h; y += viewport.height * 0.8) { await page.mouse.wheel(0, viewport.height * 0.8); await page.waitForTimeout(200); } await page.waitForTimeout(5000); };
    const drawer = () => page.evaluate(() => !!document.querySelector('#hs-cart[open]'));

    await go('/');
    await walk();
    const ph = await page.evaluate(() => { const imgs = [...document.querySelectorAll('main img')]; return { total: imgs.length, broken: imgs.filter((i) => i.complete && i.currentSrc && !i.naturalWidth).length, empty: document.querySelectorAll('main .hs-ph').length }; });
    check('real pictures, no drawing in the browser', ph.total > 40 && !ph.broken && !ph.empty, JSON.stringify(ph));
    const t0 = await page.evaluate(() => document.querySelector('.hs-orbit__ring').style.getPropertyValue('--turn'));
    await page.locator('[data-turn="1"]').click(); await page.waitForTimeout(500);
    check('carousel turns', t0 !== await page.evaluate(() => document.querySelector('.hs-orbit__ring').style.getPropertyValue('--turn')));
    check('no sideways overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: `${shots}/free-${label}-home.jpg`, fullPage: true, type: 'jpeg', quality: 55 });

    await go('/pages/faq');
    const items = page.locator('[data-faq] details.hs-acc');
    await items.nth(0).locator('summary').click(); await page.waitForTimeout(500); await items.nth(1).locator('summary').click(); await page.waitForTimeout(600);
    check('FAQ keeps one open', (await page.locator('[data-faq] details[open]').count()) === 1);

    await go('/products/tailored-three-seater-sofa');
    await page.locator('.hs-opt label').nth(2).click(); await page.waitForTimeout(500);
    check('variant selection', page.url().includes('variant='));
    await page.locator('[data-wa-product]').click(); await page.waitForTimeout(1200);
    check('product WhatsApp order', opened.at(-1)?.includes('923701449631') && opened.at(-1).includes('Tailored Three-Seater Sofa') && opened.at(-1).includes(new URL(BASE).hostname));
    for (const p of context.pages()) if (p !== page) await p.close();
    await page.locator('[data-add]').first().click(); await page.waitForTimeout(1500);
    check('add to cart opens drawer', (await drawer()) && (await page.locator('#hs-cart .hs-line').count()) === 1);
    await page.locator('#hs-cart [data-step="1"]').first().click(); await page.waitForTimeout(900);
    check('quantity updates', (await page.locator('#hs-cart [data-line-qty]').first().inputValue()) === '2' && (await page.locator('[data-cart-count]').first().innerText()) === '2');
    await page.screenshot({ path: `${shots}/free-${label}-drawer.png` });
    check('drawer WhatsApp link', (await page.locator('#hs-cart .hs-btn--wa').getAttribute('href')).includes('wa.me/923701449631'));

    await go('/cart');
    check('cart page kept after reload', (await page.locator('main .hs-line').count()) === 1 && (await page.locator('.hs-cart__summary').count()) === 1);
    await page.locator('.hs-cart__summary a.hs-btn--solid').click(); await page.waitForURL(/checkout/); await page.waitForTimeout(1200);
    for (const [n, v] of [['Name', 'Test Customer'], ['Phone', '03000000000'], ['City', 'Lahore'], ['Address', 'Test street 1']]) await page.fill(`[data-checkout] [name=${n}]`, v);
    await page.screenshot({ path: `${shots}/free-${label}-checkout.png`, fullPage: true });
    await page.locator('[data-checkout] button[type=submit]').click(); await page.waitForTimeout(1500);
    check('checkout sends order to WhatsApp', opened.at(-1)?.includes('Test Customer') && opened.at(-1).includes('Subtotal'));
    for (const p of context.pages()) if (p !== page) await p.close();
    await go('/cart'); await page.locator('main [data-remove]').first().click(); await page.waitForTimeout(900);
    check('remove item', (await page.locator('main .hs-line').count()) === 0);

    await go('/collections/all');
    check('load more shows first 12', (await page.locator('[data-product-grid] .hs-card').count()) === 12);
    await page.locator('[data-load-more]').click(); await page.waitForTimeout(1200);
    check('load more adds products', (await page.locator('[data-product-grid] .hs-card').count()) === 24);
    await page.selectOption('select[name=sort_by]', 'price-ascending'); await page.waitForTimeout(1200);
    const prices = await page.locator('[data-product-grid] .hs-price > span').allInnerTexts();
    const nums = prices.map((t) => Number(t.replace(/Rs\.|From|,|\s/g, '')));
    check('sort by price', nums.length === 12 && nums.every((n, i) => !i || n >= nums[i - 1]), nums.slice(0, 4).join(','));
    await page.locator('[data-open="hs-filters"]').click(); await page.locator('#hs-filters input[name="filter.v.price.gte"]').fill('200000'); await page.locator('#hs-filters input[name="filter.v.price.gte"]').press('Tab'); await page.waitForTimeout(1200);
    const filtered = await page.locator('[data-product-grid] .hs-card').count();
    check('price filter', filtered > 0 && filtered < 12, `${filtered} designs`);
    await page.keyboard.press('Escape');
    await page.locator('[data-quick]').first().click(); await page.waitForTimeout(1800);
    check('quick view', (await page.locator('#hs-quick[open] [data-add]').count()) === 1);
    await page.locator('#hs-quick [data-add]').click(); await page.waitForTimeout(1200);
    check('quick view add', await drawer());
    await page.keyboard.press('Escape');

    await go('/products/sheesham-panel-bed'); await walk();
    check('related products', (await page.locator('[data-recommend] .hs-card').count()) > 0);
    check('recently viewed', (await page.locator('[data-recent] .hs-card').count()) > 0);

    await go('/');
    await page.locator('[data-open="hs-search"]').click(); await page.locator('#hs-search input[name=q]').fill('sofa'); await page.waitForTimeout(1500);
    check('search suggestions', (await page.locator('#hs-search .hs-line').count()) > 0);
    await page.locator('#hs-search input[name=q]').press('Enter'); await page.waitForURL(/search/); await page.waitForTimeout(2000);
    check('search results page', (await page.locator('main .hs-card').count()) > 3);
    if (label === 'mobile') { await page.locator('[data-open="hs-mobile"]').click(); check('mobile menu', (await page.locator('#hs-mobile[open]').count()) === 1); await page.keyboard.press('Escape'); }

    await go('/pages/custom-design');
    for (const [n, v] of [['contact[name]', 'Test Customer'], ['contact[phone]', '03000000000'], ['contact[email]', 'test@example.com'], ['contact[City]', 'Lahore'], ['contact[Desired design]', 'Curved headboard']]) await page.fill(`#MainContent [name="${n}"]`, v);
    await page.selectOption('#MainContent [name="contact[Furniture type]"]', 'Bed');
    await page.locator('#MainContent [data-static-form="design"] button[type=submit]').click(); await page.waitForTimeout(1500);
    check('design form to WhatsApp', opened.at(-1)?.includes('Curved headboard'));
    for (const p of context.pages()) if (p !== page) await p.close();

    const links = new Set();
    for (const p of ['/', '/pages/complete-home-furniture', '/collections']) { await go(p); (await page.$$eval('a[href^="/"]', (a) => a.map((x) => x.getAttribute('href')))).forEach((h) => links.add(h.split(/[?#]/)[0])); }
    const broken = [];
    for (const l of links) { const r = await context.request.get(BASE + l); if (r.status() >= 400) broken.push(l); }
    check('no broken links', !broken.length, `${links.size} checked ${broken.join(' ')}`);
    check('no script or file errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '));
    check('no outside requests', !external.length, [...new Set(external)].join(' '));
    await context.close();
  }
}
await browser.close();
console.log(`${failures} failure(s)`);

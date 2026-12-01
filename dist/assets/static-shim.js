/* Replaces the Shopify services the storefront script calls (cart, search, filters, forms)
   with versions that run in the visitor's browser. Orders go to WhatsApp. */
(() => {
  const realFetch = window.fetch.bind(window);
  const HS = window.HS, SITE = window.HSSITE;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (c) => 'Rs.' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const wa = (text) => `https://wa.me/${HS.whatsapp}?text=${encodeURIComponent(text)}`;
  const reply = (body, type = 'text/html') => Promise.resolve(new Response(body, { status: 200, headers: { 'Content-Type': type } }));
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');

  const thumb = (src, title) => (src ? `<span class="hs-media" style="--ratio:1/1"><img src="${esc(src)}" alt="${esc(title)}" width="240" height="300" loading="lazy"></span>` : '<span class="hs-media hs-ph" style="--ratio:1/1"></span>');
  let catalogPromise;
  const catalog = () => (catalogPromise ||= realFetch('/assets/products.json').then((r) => r.json()));

  /* ---------- cart saved in this browser ---------- */
  const KEY = 'hsCart';
  const read = () => { try { const c = JSON.parse(localStorage.getItem(KEY)); return c && Array.isArray(c.items) ? c : { items: [], note: '' }; } catch { return { items: [], note: '' }; } };
  let memory = read();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch {} };

  async function lines() {
    const all = await catalog();
    const byId = new Map();
    Object.entries(all).forEach(([handle, p]) => p.variants.forEach((v) => byId.set(v.id, { handle, p, v })));
    memory.items = memory.items.filter((i) => byId.has(i.id) && i.quantity > 0);
    return memory.items.map((i) => {
      const { handle, p, v } = byId.get(i.id);
      const options = p.options.map((name, k) => ({ name, value: v.values[k] }));
      return { id: i.id, image: v.image, quantity: i.quantity, handle, title: p.title, options, price: v.price, total: v.price * i.quantity, color: options.map((o) => SITE.swatches[o.value]).find(Boolean) || '' };
    });
  }
  function orderText(list, details = []) {
    const out = [SITE.cartIntro, ''];
    list.forEach((l, i) => {
      out.push(`${i + 1}. ${l.title}${l.options.length ? ` (${l.options.map((o) => `${o.name}: ${o.value}`).join(', ')})` : ''}`);
      out.push(`   Qty ${l.quantity} x ${money(l.price)} = ${money(l.total)}`);
    });
    out.push('', `Subtotal: ${money(list.reduce((n, l) => n + l.total, 0))}`);
    if (memory.note) out.push(`Note: ${memory.note}`);
    if (details.length) out.push('', ...details);
    return out.join('\n');
  }
  const linesHtml = (list) => `<div data-cart-lines>${list.map((l) => `
    <div class="hs-line" data-key="${l.id}">
      <a href="/products/${l.handle}?variant=${l.id}">${thumb(l.image, l.title)}</a>
      <div>
        <a href="/products/${l.handle}?variant=${l.id}"><strong>${esc(l.title)}</strong></a>
        ${l.options.length ? `<div class="hs-line__opts">${l.options.map((o) => `${esc(o.name)}: ${esc(o.value)}`).join(' · ')}</div>` : ''}
        <div class="hs-line__opts">${money(l.price)} each</div>
        <div class="hs-line__row">
          <div class="hs-qty"><button type="button" data-step="-1" aria-label="Decrease quantity">−</button><input type="number" min="0" value="${l.quantity}" data-line-qty aria-label="Quantity of ${esc(l.title)}"><button type="button" data-step="1" aria-label="Increase quantity">+</button></div>
          <strong>${money(l.total)}</strong>
        </div>
        <button type="button" class="hs-remove" data-remove>Remove</button>
        <div class="hs-note hs-note--err" data-line-error role="alert" hidden></div>
      </div>
    </div>`).join('')}</div>`;
  const summary = (list) => `<div class="hs-total"><span>Subtotal</span><strong>${money(list.reduce((n, l) => n + l.total, 0))}</strong></div>
    <small>${esc(SITE.cartNote)}</small>
    <a class="hs-btn hs-btn--solid hs-btn--block" href="/checkout">Checkout</a>
    <a class="hs-btn hs-btn--wa hs-btn--block" target="_blank" rel="noopener" href="${wa(orderText(list))}">Order via WhatsApp</a>`;
  const countOf = (list) => list.reduce((n, l) => n + l.quantity, 0);

  function drawerHtml(list) {
    const empty = '<div class="hs-drawer__body"><p>Your cart is empty. Start with a piece you love.</p><a class="hs-btn hs-btn--solid" href="/collections/all">Browse furniture</a></div>';
    return `<div data-drawer-content><span hidden data-cart-count-source="${countOf(list)}"></span>${list.length ? `<div class="hs-drawer__body">${linesHtml(list)}</div><div class="hs-drawer__foot">${summary(list)}<button type="button" class="hs-remove" data-close>Continue shopping</button></div>` : empty}</div>`;
  }
  function cartPageHtml(id, list) {
    const body = list.length
      ? `<div class="hs-cart"><div>${linesHtml(list)}<label class="hs-field" style="margin-top:22px">Order note (sizes, finish requests)<textarea class="hs-input" rows="3" data-cart-note>${esc(memory.note)}</textarea></label></div><aside class="hs-cart__summary"><h2>Order summary</h2>${summary(list)}<a class="hs-link" href="/collections/all">Continue shopping</a></aside></div>`
      : '<p>Your cart is empty.</p><a class="hs-btn hs-btn--solid" href="/collections/all">Browse furniture</a>';
    return `<div data-cart-section="${id}"><span hidden data-cart-count-source="${countOf(list)}"></span><h1 style="font-size:clamp(2rem,4vw,3.4rem)">Your cart</h1>${body}</div>`;
  }

  async function cartApi(action, body) {
    memory = read();
    if (action === 'add') for (const item of body.items) { const found = memory.items.find((i) => i.id === item.id); if (found) found.quantity += item.quantity; else memory.items.unshift({ id: item.id, quantity: item.quantity }); }
    if (action === 'change') { const found = memory.items.find((i) => String(i.id) === String(body.id)); if (found) found.quantity = body.quantity; }
    if (action === 'update' && 'note' in body) memory.note = String(body.note).slice(0, 600);
    const list = await lines();
    save(); paintCheckout(list);
    const sections = {};
    for (const id of body.sections || []) sections[id] = id === 'hs-cart-drawer' ? drawerHtml(list) : cartPageHtml(id, list);
    return reply(JSON.stringify({ sections }), 'application/json');
  }

  async function paintCart() {
    memory = read();
    const list = await lines();
    const drawer = document.querySelector('[data-drawer-content]');
    if (drawer) drawer.innerHTML = parse(drawerHtml(list)).querySelector('[data-drawer-content]').innerHTML;
    const section = document.querySelector('[data-cart-section]');
    if (section) section.innerHTML = parse(cartPageHtml(section.dataset.cartSection, list)).querySelector('[data-cart-section]').innerHTML;
    document.querySelectorAll('[data-cart-count]').forEach((b) => { b.textContent = countOf(list); b.dataset.count = countOf(list); });
    paintCheckout(list);
    return list;
  }
  function paintCheckout(list) {
    const box = document.querySelector('[data-checkout]');
    if (!box) return;
    if (!list.length) { box.innerHTML = '<p>Your cart is empty.</p><p><a class="hs-btn hs-btn--solid" href="/collections/all">Browse furniture</a></p>'; return; }
    const rows = list.map((l) => `<tr><th scope="row">${esc(l.title)}<br><small>${l.options.map((o) => esc(o.value)).join(' · ')}</small></th><td data-label="Quantity">${l.quantity}</td><td data-label="Total">${money(l.total)}</td></tr>`).join('');
    const table = `<div class="hs-table"><table><thead><tr><th>Item</th><th>Qty</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table></div><div class="hs-total" style="margin:20px 0 32px"><span>Subtotal</span><strong>${money(list.reduce((n, l) => n + l.total, 0))}</strong></div>`;
    const existing = box.querySelector('[data-checkout-items]');
    if (existing) { existing.innerHTML = table; return; }
    const field = (label, name, extra = '', wide = false) => `<label class="hs-field${wide ? ' hs-wide' : ''}">${label}<input class="hs-input" name="${name}" ${extra}></label>`;
    box.innerHTML = `<div data-checkout-items>${table}</div><h2>Delivery details</h2><form class="hs-form" data-static-form="order">${field('Full name *', 'Name', 'required autocomplete="name"')}${field('Phone / WhatsApp *', 'Phone', 'required type="tel" autocomplete="tel"')}${field('City *', 'City', 'required autocomplete="address-level2"')}${field('Area', 'Area')}${field('Delivery address *', 'Address', 'required autocomplete="street-address"', true)}<button class="hs-btn hs-btn--wa hs-wide" type="submit">Send order on WhatsApp</button><p class="hs-wide"><small>${esc(SITE.cartNote)}</small></p></form>`;
  }

  /* ---------- forms: open WhatsApp with the details (and send to an optional free endpoint) ---------- */
  document.addEventListener('submit', async (e) => {
    const form = e.target.closest?.('form[data-static-form]');
    if (!form) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!form.reportValidity()) return;
    const kind = form.dataset.staticForm, fields = {};
    for (const [k, v] of new FormData(form)) {
      if (typeof v !== 'string' || !v.trim() || k === 'contact[tags]') continue;
      const name = (k.match(/^contact\[(.+)\]$/) || [])[1] || k;
      fields[name === 'body' ? 'Message' : name.charAt(0).toUpperCase() + name.slice(1)] = v.trim();
    }
    const detail = Object.entries(fields).map(([k, v]) => `${k}: ${v}`);
    const intro = { design: HS.strings.waDesign, contact: `Hello ${SITE.brand}, I have an enquiry:`, newsletter: `Hello ${SITE.brand}, please add me to your updates.` }[kind];
    const text = kind === 'order' ? orderText(await lines(), detail) : [intro, ...detail].join('\n');
    const link = wa(text.slice(0, 3500));
    window.open(link, '_blank', 'noopener');
    if (SITE.formEndpoint) realFetch(SITE.formEndpoint, { method: 'POST', mode: 'no-cors', body: JSON.stringify({ form: kind, fields }) }).catch(() => {});
    let note = form.querySelector('[data-sent]');
    if (!note) { note = document.createElement('div'); note.className = 'hs-note hs-wide'; note.dataset.sent = ''; note.setAttribute('role', 'status'); form.prepend(note); }
    note.innerHTML = `Almost done: press <strong>send</strong> in WhatsApp so we receive it. <br><a class="hs-link" target="_blank" rel="noopener" href="${link}">Open WhatsApp again</a>`;
    note.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, true);

  /* ---------- search ---------- */
  async function matches(query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return Object.entries(await catalog()).filter(([handle, p]) => { const hay = `${p.title} ${handle} ${p.variants.map((v) => v.values.join(' ')).join(' ')}`.toLowerCase(); return words.length && words.every((w) => hay.includes(w.replace(/s$/, ''))); });
  }
  const card = (handle) => realFetch(`/fragments/hs-card/${handle}.html`).then((r) => (r.ok ? r.text() : ''));
  async function predictive(query) {
    const found = await matches(query);
    const rows = found.slice(0, 6).map(([handle, p]) => `<div class="hs-line"><a href="/products/${handle}">${thumb(p.variants[0].image, p.title)}</a><div><a href="/products/${handle}"><strong>${esc(p.title)}</strong></a><div class="hs-line__opts">${money(Math.min(...p.variants.map((v) => v.price)))}</div></div></div>`).join('');
    const end = found.length ? `<p><a class="hs-btn hs-btn--block" href="/search?q=${encodeURIComponent(query)}">See all results</a></p>` : `<p>Nothing matched “${esc(query)}”. Ask us on WhatsApp.</p>`;
    return `<div data-predictive>${rows}${end}</div>`;
  }
  async function searchPage() {
    if (!/^\/search\/?$/.test(location.pathname)) return;
    const query = new URLSearchParams(location.search).get('q') || '';
    const input = document.querySelector('#MainContent input[name=q]');
    if (!query || !input) return;
    input.value = query;
    const found = await matches(query);
    document.querySelector('#MainContent h1').textContent = `Results for “${query}”`;
    const wrap = input.closest('.hs-wrap');
    const html = await Promise.all(found.map(([h]) => card(h)));
    wrap.insertAdjacentHTML('beforeend', `<p>${found.length} found</p><div class="hs-grid">${html.map((h) => parse(h).querySelector('.hs-card')?.outerHTML || '').join('')}</div>`);
    wrap.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('is-in'));
    paintShots(wrap);
  }
  function paintShots(root) {
    const go = () => root.querySelectorAll('[data-hs-shot]:not([data-init])').forEach((e) => { e.dataset.init = '1'; import(HS.viewer).then((m) => m.shot(e, HS.studio)).catch(() => {}); });
    if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
  }

  /* ---------- collection sorting, filters and "load more" ---------- */
  const STEP = 12;
  let allCards = null, current = null;
  function grid() { return document.querySelector('[data-collection] [data-product-grid]'); }
  async function view(params) {
    const data = await catalog();
    let list = [...allCards];
    const info = (el) => data[el.querySelector('a[href*="/products/"]').getAttribute('href').split('/products/')[1].split('?')[0]];
    const min = Number(params.get('filter.v.price.gte') || 0) * 100, max = Number(params.get('filter.v.price.lte') || 0) * 100;
    const stock = params.getAll('filter.v.availability');
    list = list.filter((el) => { const p = info(el); if (!p) return true; const prices = p.variants.map((v) => v.price); const available = p.variants.some((v) => v.available) ? '1' : '0'; return prices.some((x) => x >= min && (!max || x <= max)) && (!stock.length || stock.includes(available)); });
    const sort = params.get('sort_by');
    const key = { 'price-ascending': (a, b) => low(a) - low(b), 'price-descending': (a, b) => low(b) - low(a), 'title-ascending': (a, b) => a.title.localeCompare(b.title), 'title-descending': (a, b) => b.title.localeCompare(a.title), 'created-ascending': (a, b) => a.created.localeCompare(b.created), 'created-descending': (a, b) => b.created.localeCompare(a.created) }[sort];
    function low(p) { return Math.min(...p.variants.map((v) => v.price)); }
    if (key) list.sort((a, b) => key(info(a), info(b)));
    return list;
  }
  const more = (page, params) => { const q = new URLSearchParams(params); q.set('page', page); return `${location.pathname}?${q}`; };
  const moreButton = (page, params) => `<div class="hs-actions hs-center"><a class="hs-btn" href="${esc(more(page, params))}" data-load-more>Load more</a></div>`;
  async function collectionResponse(url) {
    const params = new URLSearchParams(url.search);
    const page = Number(params.get('page') || 1);
    params.delete('section_id'); params.delete('page');
    const list = await view(params);
    const slice = list.slice((page - 1) * STEP, page * STEP).map((e) => e.outerHTML).join('');
    const next = list.length > page * STEP ? moreButton(page + 1, params) : '';
    const empty = list.length ? '' : '<p>No pieces match yet. Clear the filters, or <a class="hs-link" href="/pages/custom-design">ask us to design one for you</a>.</p>';
    return reply(`<div data-results><p style="font-size:.82rem;opacity:.7">${list.length} ${list.length === 1 ? 'design' : 'designs'}</p><div class="hs-grid" style="${current}" data-product-grid>${slice}</div>${empty}${next}</div>`);
  }
  async function setupCollection() {
    const g = grid();
    if (!g || allCards) return;
    allCards = [...g.children].map((e) => e.cloneNode(true));
    current = g.getAttribute('style') || '';
    const params = new URLSearchParams(location.search);
    for (const [k, v] of params) document.querySelectorAll(`[data-filters] [name="${k}"]`).forEach((i) => { if (i.type === 'checkbox') i.checked = params.getAll(k).includes(i.value); else i.value = v; });
    const list = [...params].length ? await view(params) : null;
    if (list) g.replaceChildren(...list.map((e) => g.ownerDocument.importNode(e, true)));
    const shown = [...g.children];
    shown.slice(STEP).forEach((e) => e.remove());
    if (shown.length > STEP) g.parentElement.insertAdjacentHTML('beforeend', moreButton(2, params));
  }

  /* ---------- answer the storefront script's requests ---------- */
  window.fetch = (input, options = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.origin);
    if (url.origin !== location.origin) return realFetch(input, options);
    const action = url.pathname.match(/^\/cart\/(add|change|update)\.js$/);
    if (action) return cartApi(action[1], JSON.parse(options.body || '{}'));
    const section = url.searchParams.get('section_id');
    if (url.pathname === '/search/suggest') return predictive(url.searchParams.get('q') || '').then(reply);
    const product = url.pathname.match(/^\/products\/([\w-]+)\/?$/);
    if (product && section) return realFetch(`/fragments/${section}/${product[1]}.html`);
    if (url.pathname === '/recommendations/products') return realFetch(`/fragments/recommend/${url.searchParams.get('product_id')}.html`).then((r) => (r.ok ? r : reply('')));
    if (url.pathname.startsWith('/collections/') && (section || url.searchParams.has('page'))) return collectionResponse(url);
    return realFetch(input, options);
  };

  /* keep the page in step with the address and the saved cart */
  function selectVariant() {
    const id = new URLSearchParams(location.search).get('variant');
    const box = document.querySelector('[data-main] [data-buy-box]');
    if (!id || !box) return;
    const data = JSON.parse(box.querySelector('[data-variants]').textContent).find((v) => String(v.id) === id);
    if (!data) return;
    box.querySelectorAll('[data-option]').forEach((f, i) => { const input = [...f.querySelectorAll('input')].find((x) => x.value === data.options[i]); if (input) { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); } });
  }
  document.addEventListener('DOMContentLoaded', async () => {
    await setupCollection();
    await paintCart();
    paintShots(document);
    await searchPage();
  });
  addEventListener('load', selectVariant);
  addEventListener('storage', (e) => { if (e.key === KEY) paintCart().then(() => paintShots(document)); });
})();

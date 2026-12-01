/* HS Looms storefront behaviour. Vanilla JS, no dependencies. */
(() => {
  const cfg = window.HS || {};
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');

  const money = (cents) => (cfg.moneyFormat || '{{amount}}').replace(/\{\{\s*(\w+)\s*\}\}/, (_, k) => {
    const d = k.includes('no_decimals') ? 0 : 2;
    let s = (cents / 100).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    if (d === 2 && cents % 100 === 0) s = s.slice(0, -3);
    return s;
  }).replace(/<[^>]+>/g, '');

  /* reveal, parallax, tilt */
  function motion(root = document) {
    const items = $$('[data-reveal]:not(.is-in)', root);
    if (!('IntersectionObserver' in window) || reduced) return items.forEach((e) => e.classList.add('is-in'));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    items.forEach((e) => io.observe(e));
  }
  let ticking = false;
  const parallax = () => {
    ticking = false;
    $$('[data-parallax]').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || !el.querySelector('img')) return;
      const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
      el.firstElementChild.style.transform = `translate3d(0,${(p * -28).toFixed(1)}px,0) scale(1.1)`;
    });
  };
  if (!reduced) document.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(parallax); } }, { passive: true, capture: true });
  /* accordions slide, and opening one closes the others in the same group */
  function slide(item, open) {
    const head = item.querySelector('summary'), body = head.nextElementSibling;
    if (reduced || !item.animate || !body) { item.open = open; return; }
    const from = item.offsetHeight;
    item.running?.cancel();
    if (open) item.open = true;
    item.classList.toggle('is-closing', !open);
    const edge = item.offsetHeight - head.offsetHeight - (item.open ? body.offsetHeight : 0);
    const to = head.offsetHeight + (open ? body.offsetHeight : 0) + Math.max(0, edge);
    item.style.overflow = 'hidden';
    item.running = item.animate({ height: [`${from}px`, `${to}px`] }, { duration: 340, easing: 'cubic-bezier(.2,.7,.1,1)' });
    item.running.onfinish = () => { item.open = open; item.classList.remove('is-closing'); item.style.overflow = ''; item.running = null; };
  }
  document.addEventListener('click', (e) => {
    const head = e.target.closest?.('.hs-acc > summary');
    if (!head) return;
    e.preventDefault();
    const item = head.parentElement;
    const open = !item.open || item.classList.contains('is-closing');
    if (open) $$('details.hs-acc[open]', item.closest('[data-faq], .hs-product__info, .hs-section') || document).forEach((o) => o !== item && slide(o, false));
    slide(item, open);
  });

  /* product cards turn through their other pictures on hover */
  if (!reduced && matchMedia('(hover:hover)').matches) {
    document.addEventListener('pointerover', (e) => {
      const card = e.target.closest?.('.hs-card');
      const box = card?.querySelector('[data-frames]');
      if (!box || card.turning || !box.dataset.frames) return;
      const frames = box.dataset.frames.split('|').map((src) => box.querySelector(`img[data-frame="${src}"]`) || box.appendChild(Object.assign(new Image(), { src, alt: '', className: 'hs-frame', })));
      frames.forEach((img) => (img.dataset.frame = img.getAttribute('src')));
      let i = -1;
      const next = () => { i = (i + 1) % (frames.length + 1); frames.forEach((img, k) => img.classList.toggle('is-on', k === i && img.complete)); };
      card.turning = setInterval(next, 800);
      setTimeout(() => card.turning && i < 0 && next(), 180);
      card.addEventListener('pointerleave', () => { clearInterval(card.turning); card.turning = 0; frames.forEach((img) => img.classList.remove('is-on')); }, { once: true });
    });
  }

  /* lazy 3D */
  function init3d(root = document) {
    const els = $$('[data-hs-3d]:not([data-init])', root);
    if (!els.length || !cfg.viewer || navigator.connection?.saveData) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      e.target.dataset.init = '1';
      import(cfg.viewer).then((m) => m.mount(e.target, cfg.studio)).catch(() => {});
    }), { rootMargin: '200px' });
    els.forEach((e) => io.observe(e));
  }

  /* 3D placeholder canvases, painted only when near the screen */
  const painter = 'IntersectionObserver' in window && new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    painter.unobserve(e.target); if (e.target.dataset.init) return; e.target.dataset.init = '1';
    import(cfg.viewer).then((m) => m.shot(e.target, cfg.studio)).catch(() => {});
  }), { rootMargin: '250px' });
  function shots(root = document) {
    if (!painter || !cfg.viewer || navigator.connection?.saveData) return;
    /* never delay the page itself: draw once everything else has loaded */
    if (document.readyState !== 'complete') return addEventListener('load', () => setTimeout(() => shots(root), 150), { once: true });
    $$('[data-hs-shot]:not([data-init])', root).forEach((e) => painter.observe(e));
  }

  /* cart (Shopify Ajax API + Section Rendering) */
  const sectionIds = () => ['hs-cart-drawer', ...$$('[data-cart-section]').map((e) => e.dataset.cartSection)];
  function paint(sections) {
    if (!sections) return;
    for (const [id, html] of Object.entries(sections)) {
      if (!html) continue;
      const fresh = parse(html);
      const target = id === 'hs-cart-drawer' ? $('[data-drawer-content]') : $(`[data-cart-section="${id}"]`);
      const source = id === 'hs-cart-drawer' ? $('[data-drawer-content]', fresh) : $('[data-cart-section]', fresh);
      if (target && source) { target.innerHTML = source.innerHTML; shots(target); }
      const count = $('[data-cart-count-source]', fresh)?.dataset.cartCountSource;
      if (count !== undefined) $$('[data-cart-count]').forEach((b) => { b.textContent = count; b.dataset.count = count; });
    }
  }
  async function cartRequest(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...body, sections: sectionIds(), sections_url: location.pathname }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.description || data.message || cfg.strings.cartError);
    paint(data.sections);
    return data;
  }
  const open = (id) => { const d = document.getElementById(id); if (d && !d.open) { $$('dialog.hs-drawer[open]').forEach((x) => x.close()); d.showModal(); } };

  async function add(form, buyNow) {
    const id = form.querySelector('[name=id]').value;
    const quantity = Math.max(1, parseInt(form.querySelector('[name=quantity]')?.value, 10) || 1);
    const err = $('[data-form-error]', form);
    if (err) err.hidden = true;
    form.classList.add('is-loading');
    try {
      await cartRequest(cfg.routes.add, { items: [{ id: Number(id), quantity }] });
      if (buyNow) location.href = '/checkout'; else open('hs-cart');
    } catch (e) {
      if (err) { err.textContent = e.message; err.hidden = false; }
    } finally { form.classList.remove('is-loading'); }
  }
  async function change(line, quantity) {
    const box = line.closest('[data-cart-lines]');
    box?.classList.add('is-loading');
    try { await cartRequest(cfg.routes.change, { id: line.dataset.key, quantity }); }
    catch (e) { const n = $('[data-line-error]', line); if (n) { n.textContent = e.message; n.hidden = false; } }
    finally { box?.classList.remove('is-loading'); }
  }

  /* product options */
  function updateProduct(root) {
    const data = JSON.parse($('[data-variants]', root).textContent);
    const chosen = $$('[data-option]', root).map((f) => $('input:checked', f)?.value);
    const v = data.find((x) => x.options.every((o, i) => o === chosen[i]));
    $$('[data-option]', root).forEach((f, i) => { $('[data-selected]', f).textContent = chosen[i]; });
    const btns = $$('[data-add],[data-buy]', root);
    const label = $('[data-add]', root);
    if (!v) { btns.forEach((b) => (b.disabled = true)); label.textContent = cfg.strings.unavailable; return; }
    $('[name=id]', root).value = v.id;
    btns.forEach((b) => (b.disabled = !v.available));
    label.textContent = v.available ? cfg.strings.add : cfg.strings.unavailable;
    const scope = root.closest('[data-product-scope]') || root;
    const price = $('[data-price]', scope);
    if (price) price.innerHTML = `<span>${money(v.price)}</span>${v.compare_at_price > v.price ? `<s>${money(v.compare_at_price)}</s>` : ''}`;
    const sku = $('[data-sku]', scope); if (sku) sku.textContent = v.sku || '';
    if (v.featured_media) showMedia(scope, v.featured_media.id);
    if (root.dataset.url && scope.dataset.main) history.replaceState({}, '', `${root.dataset.url}?variant=${v.id}`);
    const swatch = $$('[data-option] input:checked', root).find((i) => i.dataset.color);
    if (swatch) {
      $$('[data-hs-3d]', scope).forEach((el) => { el.dataset.color = swatch.dataset.color; el.dispatchEvent(new CustomEvent('hs:color')); });
      $$('[data-hs-shot]', scope).forEach((el) => { el.dataset.color = swatch.dataset.color; el.querySelector('canvas')?.remove(); el.classList.remove('is-rendered'); delete el.dataset.init; painter?.unobserve(el); });
      shots(scope);
    }
  }
  function showMedia(scope, id) {
    const g = $('[data-gallery]', scope); const slide = g && $(`[data-media="${id}"]`, g);
    if (!slide) return;
    g.scrollTo({ left: slide.offsetLeft - g.offsetLeft, behavior: reduced ? 'auto' : 'smooth' });
    $$('[data-thumb]', scope).forEach((t) => t.setAttribute('aria-current', t.dataset.thumb === String(id)));
  }
  function whatsappProduct(btn) {
    const root = btn.closest('[data-buy-box]');
    const lines = [cfg.strings.waProduct, `Product: ${root.dataset.title}`];
    $$('[data-option]', root).forEach((f) => lines.push(`${f.dataset.option}: ${$('input:checked', f)?.value}`));
    const variants = JSON.parse($('[data-variants]', root).textContent);
    const v = variants.find((x) => String(x.id) === $('[name=id]', root).value);
    const q = Math.max(1, parseInt($('[name=quantity]', root)?.value, 10) || 1);
    lines.push(`Quantity: ${q}`, `Price (each): ${money(v.price)}`, `Link: ${location.origin}${root.dataset.url}?variant=${v.id}`);
    window.open(`https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');
  }

  async function quickView(url) {
    const box = $('#hs-quick [data-quick-body]');
    box.innerHTML = `<p>${cfg.strings.loading}</p>`;
    open('hs-quick');
    try {
      const res = await fetch(`${url.split('?')[0]}?section_id=hs-quickview`);
      box.innerHTML = $('[data-quick-content]', parse(await res.text())).innerHTML; shots(box);
    } catch { location.href = url; }
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('button,a,dialog,[data-zoom]');
    if (!t) return;
    if (t.matches('dialog.hs-drawer') && e.target === t) return t.close();
    if (t.dataset.open) { e.preventDefault(); open(t.dataset.open); if (t.dataset.open === 'hs-search') $('#hs-search input')?.focus(); }
    else if (t.hasAttribute('data-close')) t.closest('dialog').close();
    else if (t.dataset.quick) { e.preventDefault(); quickView(t.dataset.quick); }
    else if (t.dataset.quickAdd) { t.classList.add('is-loading'); cartRequest(cfg.routes.add, { items: [{ id: Number(t.dataset.quickAdd), quantity: 1 }] }).then(() => open('hs-cart')).catch((x) => alert(x.message)).finally(() => t.classList.remove('is-loading')); }
    else if (t.hasAttribute('data-buy')) { e.preventDefault(); add(t.closest('form'), true); }
    else if (t.hasAttribute('data-wa-product')) whatsappProduct(t);
    else if (t.dataset.step) {
      const i = t.parentElement.querySelector('input');
      const next = Math.max(Number(i.min || 0), (parseInt(i.value, 10) || 0) + Number(t.dataset.step));
      i.value = next; i.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (t.hasAttribute('data-remove')) change(t.closest('[data-key]'), 0);
    else if (t.dataset.thumb) showMedia(t.closest('[data-product-scope]'), t.dataset.thumb);
    else if (t.dataset.filterTab !== undefined) {
      const s = t.closest('[data-tabs]');
      $$('[data-filter-tab]', s).forEach((b) => b.setAttribute('aria-pressed', b === t));
      $$('[data-group]', s).forEach((c) => (c.hidden = t.dataset.filterTab && c.dataset.group !== t.dataset.filterTab));
    } else if (t.hasAttribute('data-load-more')) { e.preventDefault(); loadMore(t); }
    else if (t.matches('[data-zoom]')) { const d = $('#hs-zoom'); if (d) { $('img', d).src = t.dataset.zoom; open('hs-zoom'); } }
  });

  document.addEventListener('submit', (e) => {
    if (e.target.matches('[data-product-form]')) { e.preventDefault(); add(e.target, false); }
    if (e.target.matches('[data-design-form]')) designSubmit(e);
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.closest('[data-option]')) updateProduct(t.closest('[data-buy-box]'));
    else if (t.matches('[data-line-qty]')) change(t.closest('[data-key]'), Math.max(0, parseInt(t.value, 10) || 0));
    else if (t.matches('[name=quantity]')) t.value = Math.max(1, parseInt(t.value, 10) || 1);
    else if (t.form?.matches('[data-filters]')) applyFilters(t.form);
    else if (t.matches('[data-cart-note]')) fetch(cfg.routes.update, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: t.value }) });
  });

  /* collection filters, sorting, load more */
  async function applyFilters(form) {
    const section = form.closest('[data-collection]') || $('[data-collection]');
    const params = new URLSearchParams();
    $$('[data-filters]', section).forEach((f) => { for (const [k, v] of new FormData(f)) if (v !== '') params.append(k, v); });
    section.classList.add('is-loading');
    const url = `${location.pathname}?${params}`;
    const doc = parse(await (await fetch(`${url}&section_id=${section.dataset.collection}`)).text());
    $('[data-results]', section).innerHTML = $('[data-results]', doc).innerHTML;
    history.replaceState({}, '', url);
    section.classList.remove('is-loading'); motion(section); shots(section);
  }
  async function loadMore(link) {
    link.classList.add('is-loading');
    const section = link.closest('[data-collection]');
    const doc = parse(await (await fetch(`${link.href}&section_id=${section.dataset.collection}`)).text());
    $('[data-product-grid]', section).append(...$$('[data-product-grid]>*', doc));
    const next = $('[data-load-more]', doc);
    if (next) { link.href = next.href; link.classList.remove('is-loading'); } else link.parentElement.remove();
    motion(section); shots(section);
  }

  /* predictive search */
  let timer;
  document.addEventListener('input', (e) => {
    if (e.target.matches('[data-faq-search]')) {
      const q = e.target.value.toLowerCase(); const s = e.target.closest('[data-faq]');
      $$('details', s).forEach((d) => (d.hidden = !d.textContent.toLowerCase().includes(q)));
      $$('[data-faq-group]', s).forEach((g) => (g.hidden = !$('details:not([hidden])', g)));
    }
    if (!e.target.matches('[data-predict]')) return;
    clearTimeout(timer);
    const out = $('[data-predict-results]');
    timer = setTimeout(async () => {
      const q = e.target.value.trim(); if (q.length < 2) return (out.innerHTML = '');
      const res = await fetch(`${cfg.routes.search}/suggest?q=${encodeURIComponent(q)}&resources[type]=product,collection&resources[limit]=6&section_id=hs-predictive`);
      out.innerHTML = $('[data-predictive]', parse(await res.text()))?.innerHTML || ''; shots(out);
    }, 250);
  });

  /* custom design form: optional free endpoint (saves to admin + email), then WhatsApp */
  async function designSubmit(e) {
    const form = e.target; const data = new FormData(form);
    const summary = [cfg.strings.waDesign];
    for (const [k, v] of data) { const m = k.match(/^contact\[(.+)\]$/); if (m && typeof v === 'string' && v.trim()) summary.push(`${m[1]}: ${v.trim()}`); }
    try { sessionStorage.setItem('hsDesign', summary.join('\n').slice(0, 1500)); } catch {}
    if (!form.dataset.endpoint) return;
    e.preventDefault(); form.classList.add('is-loading');
    const file = form.querySelector('[type=file]')?.files[0];
    const fields = {}; for (const [k, v] of data) { const m = k.match(/^contact\[(.+)\]$/); if (m) fields[m[1]] = v; }
    try {
      if (file && file.size > 5 * 1048576) throw new Error('size');
      const image = file && await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok({ name: file.name, type: file.type, data: String(r.result).split(',')[1] }); r.onerror = no; r.readAsDataURL(file); });
      const res = await fetch(form.dataset.endpoint, { method: 'POST', body: JSON.stringify({ fields, image, page: location.href }) });
      if (!(await res.json()).ok) throw new Error('server');
      form.querySelector('[data-design-success]').hidden = false;
      $$('.hs-field,[type=submit]', form).forEach((x) => (x.hidden = true));
      designWhatsapp();
    } catch (x) {
      if (x.message === 'size') alert(cfg.strings.fileTooBig); else { form.dataset.endpoint = ''; form.submit(); }
    } finally { form.classList.remove('is-loading'); }
  }
  function designWhatsapp() {
    let text; try { text = sessionStorage.getItem('hsDesign'); } catch {}
    if (text) $$('[data-wa-design]').forEach((a) => (a.href = `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(text)}`));
  }

  /* recently viewed, recommendations */
  async function lazySections(root = document) {
    $$('[data-recommend]', root).forEach(async (el) => {
      const doc = parse(await (await fetch(el.dataset.recommend)).text());
      const fresh = $('[data-recommend]', doc); if (fresh?.innerHTML.trim()) { el.innerHTML = fresh.innerHTML; motion(el); shots(el); }
    });
    const current = $('[data-product-handle]')?.dataset.productHandle;
    let seen = []; try { seen = JSON.parse(localStorage.getItem('hsRecent')) || []; } catch {}
    const wrap = $('[data-recent]', root);
    if (wrap) {
      const list = seen.filter((h) => h !== current).slice(0, 4);
      const cards = await Promise.all(list.map((h) => fetch(`/products/${h}?section_id=hs-card`).then((r) => (r.ok ? r.text() : '')).then((t) => $('.hs-card', parse(t))?.outerHTML || '')));
      if (cards.join('')) { $('[data-recent-grid]', wrap).innerHTML = cards.join(''); wrap.hidden = false; motion(wrap); shots(wrap); }
    }
    if (current) try { localStorage.setItem('hsRecent', JSON.stringify([current, ...seen.filter((h) => h !== current)].slice(0, 8))); } catch {}
  }

  function announce() {
    $$('[data-rotate]').forEach((el) => {
      if (el.dataset.init || el.children.length < 2) return; el.dataset.init = '1';
      let i = 0; setInterval(() => { if (el.parentElement.matches(':hover, :focus-within')) return; el.children[i].hidden = true; i = (i + 1) % el.children.length; el.children[i].hidden = false; }, Number(el.dataset.rotate) * 1000);
    });
  }

  /* hero slideshow */
  function sliders(root = document) {
    $$('[data-slider]', root).forEach((el) => {
      if (el.dataset.ready) return; el.dataset.ready = '1';
      const tabs = $$('[data-go]', el), seconds = reduced ? 0 : Number(el.dataset.slider);
      if (tabs.length < 2) return;
      el.style.setProperty('--dur', `${seconds || 0.01}s`);
      let now = 1, timer;
      const show = (n) => {
        now = n > tabs.length ? 1 : n;
        $$('[data-slide]', el).forEach((s) => s.classList.toggle('is-on', Number(s.dataset.slide) === now));
        tabs.forEach((t) => t.setAttribute('aria-current', Number(t.dataset.go) === now));
        clearTimeout(timer); if (seconds && !window.Shopify?.designMode) timer = setTimeout(() => show(now + 1), seconds * 1000);
      };
      el.addEventListener('click', (e) => { const t = e.target.closest('[data-go]'); if (t) show(Number(t.dataset.go)); });
      el.addEventListener('shopify:block:select', (e) => { const s = e.target.closest('[data-slide]'); if (s) show(Number(s.dataset.slide)); });
      const stage = $('[data-depth]', el);
      if (stage && !reduced && matchMedia('(hover:hover)').matches) {
        stage.addEventListener('pointermove', (e) => { const r = stage.getBoundingClientRect(); stage.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`); stage.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 12}deg`); });
        stage.addEventListener('pointerleave', () => { stage.style.removeProperty('--rx'); stage.style.removeProperty('--ry'); });
      }
      let startX = null, startY = 0;
      el.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; startY = e.touches[0].clientY; }, { passive: true });
      el.addEventListener('touchend', (e) => {
        if (startX === null) return;
        const dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY; startX = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) show(dx < 0 ? now + 1 : now - 1 || tabs.length);
      }, { passive: true });
      show(1);
    });
  }
  /* 3D carousel: autoplays, follows the finger or mouse, and snaps to a card */
  function orbits(root = document) {
    $$('[data-orbit]', root).forEach((el) => {
      if (el.dataset.ready) return; el.dataset.ready = '1';
      const ring = el.firstElementChild, cards = [...ring.children], n = cards.length;
      if (!n) return;
      const angle = 360 / n, box = el.parentElement;
      let step = 0, timer, drag = null, moved = false, visible = false, paused = reduced;
      const size = () => (ring.style.height = `${cards[0].offsetHeight}px`);
      const front = (at) => ((Math.round(at) % n) + n) % n;
      const paint = (at = step) => {
        ring.style.setProperty('--turn', `${-angle * at}deg`);
        cards.forEach((c, i) => { c.classList.toggle('is-front', i === front(at)); c.tabIndex = i === front(at) ? 0 : -1; });
      };
      const stop = () => clearInterval(timer);
      const play = () => { stop(); const s = Number(el.dataset.orbit); if (s && visible && !paused && !drag && !document.hidden) timer = setInterval(() => { step++; paint(); }, s * 1000); };
      const turn = (d) => { step += d; paint(); play(); };
      const toggle = $('[data-turn-toggle]', box);
      const label = () => { if (!toggle) return; toggle.textContent = paused ? '▶' : '❚❚'; toggle.setAttribute('aria-label', paused ? 'Play' : 'Pause'); };
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-turn]');
        if (b) turn(Number(b.dataset.turn));
        if (e.target.closest('[data-turn-toggle]')) { paused = !paused; label(); play(); }
      });
      el.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        drag = { x: e.clientX, y: e.clientY, start: step, at: step, last: e.clientX, time: e.timeStamp, speed: 0, on: false };
        moved = false; stop();
      });
      el.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        if (!drag.on) {
          if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - drag.y)) return;
          drag.on = moved = true; el.setPointerCapture(e.pointerId); el.classList.add('is-dragging');
        }
        const gap = e.timeStamp - drag.time || 16;
        drag.speed = (e.clientX - drag.last) / gap; drag.last = e.clientX; drag.time = e.timeStamp;
        drag.at = drag.start - dx / (cards[0].offsetWidth * 0.85);
        paint(drag.at);
      });
      const release = (e) => {
        if (!drag) return;
        if (drag.on) {
          /* a quick flick carries on to the next card */
          const flick = e.timeStamp - drag.time > 120 ? 0 : Math.max(-2, Math.min(2, (-drag.speed * 180) / cards[0].offsetWidth));
          step = Math.round(drag.at + flick);
          if (step === drag.start && Math.abs(drag.at - drag.start) > 0.15) step += Math.sign(drag.at - drag.start);
        }
        drag = null; el.classList.remove('is-dragging'); paint(); play();
      };
      addEventListener('pointerup', release); addEventListener('pointercancel', release);
      el.addEventListener('dragstart', (e) => e.preventDefault());
      el.addEventListener('click', (e) => {
        if (moved) { e.preventDefault(); moved = false; return; }
        const c = e.target.closest('.hs-orbit__card');
        if (!c || c.classList.contains('is-front')) return;
        e.preventDefault();
        let d = (cards.indexOf(c) - front(step) + n) % n; if (d > n / 2) d -= n; turn(d);
      });
      el.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') turn(-1); if (e.key === 'ArrowRight') turn(1); });
      document.addEventListener('visibilitychange', play);
      new IntersectionObserver(([x]) => { visible = x.isIntersecting; play(); }, { threshold: 0.2 }).observe(el);
      new ResizeObserver(size).observe(cards[0]);
      size(); label(); paint();
    });
  }
  /* swatch switcher and FAQ topic line */
  document.addEventListener('click', (e) => {
    const show = e.target.closest?.('[data-show]');
    if (show) { const box = show.closest('[data-switcher]'); $$('[data-show]', box).forEach((b) => b.setAttribute('aria-pressed', b === show)); $$('[data-panel]', box).forEach((p) => (p.hidden = p.dataset.panel !== show.dataset.show)); }
    const arrow = e.target.closest?.('[data-scroll]');
    if (arrow) arrow.parentElement.querySelector('.hs-tabs__line').scrollBy({ left: Number(arrow.dataset.scroll) * 240, behavior: reduced ? 'auto' : 'smooth' });
    const topic = e.target.closest?.('.hs-tabs__line a');
    if (topic) { $$('a', topic.parentElement).forEach((a) => a.classList.toggle('is-active', a === topic)); topic.parentElement.scrollTo({ left: topic.offsetLeft - topic.parentElement.offsetLeft - 20, behavior: reduced ? 'auto' : 'smooth' }); }
  });

  window.HSready = true;
  function boot(root) { motion(root); init3d(root); shots(root); sliders(root); orbits(root); announce(); parallax(); }
  boot(document); lazySections(); designWhatsapp();
  document.addEventListener('shopify:section:load', (e) => { boot(e.target); lazySections(e.target); });
})();

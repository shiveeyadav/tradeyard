// Tradeyard shop: home, search, product and store pages, basket (one flat shipping per seller), checkout, orders, accounts.
// The seller side (Seller Hub, verification, bulk upload, admin) is in sell.js and adds its own routes to ROUTES.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = p => '£' + (p / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let META = { cats: [], ship: 500 }, ME = null;
async function api(p, o = {}) {
  const r = await fetch('/api/' + p, { method: o.method || (o.body !== undefined || o.raw ? 'POST' : 'GET'), headers: o.raw ? { 'Content-Type': o.type || 'application/octet-stream' } : (o.body !== undefined ? { 'Content-Type': 'application/json' } : {}), body: o.raw || (o.body !== undefined ? JSON.stringify(o.body) : undefined) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Please try again.'), { status: r.status, data: j }); return j;
}
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3200); }
const go = (u, replace) => { history[replace ? 'replaceState' : 'pushState']({}, '', u); route(); };
document.addEventListener('click', e => { const a = e.target.closest('a[data-nav]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return; e.preventDefault(); go(a.getAttribute('href')); });
addEventListener('popstate', route);
const need = () => { if (!ME) { go('/login?next=' + encodeURIComponent(location.pathname + location.search), true); return true; } return false; };
const title = t => { document.title = t ? t + ' | Tradeyard' : 'Tradeyard | Buy from verified UK businesses'; };

// ---------- basket (in this browser) ----------
let BAG = []; try { BAG = JSON.parse(localStorage.getItem('ty_bag') || '[]'); } catch (_) {}
const saveBag = () => { try { localStorage.setItem('ty_bag', JSON.stringify(BAG)); } catch (_) {} header(); };
function addToBag(id, qty) { const x = BAG.find(b => b.id === id); if (x) x.qty = Math.min(999, x.qty + qty); else BAG.push({ id, qty }); saveBag(); }

function header() {
  const n = BAG.reduce((a, b) => a + b.qty, 0);
  $('#acts').innerHTML = (ME ? `${ME.seller && ME.seller.status === 'verified' ? '<a href="/sell" data-nav class="sellbtn">Seller Hub</a>' : '<a href="/sell/start" data-nav class="sellbtn">Sell</a>'}<a href="/watchlist" data-nav><span class="lbl">Watchlist</span><span class="sr">Watchlist</span></a><a href="/orders" data-nav><span class="lbl">Orders</span><span class="sr">Orders</span></a>${ME.admin ? '<a href="/admin" data-nav>Admin</a>' : ''}<button id="lo" type="button"><span class="lbl">Log out</span><span class="sr">Log out</span></button>`
    : '<a href="/sell/start" data-nav class="sellbtn">Sell</a><a href="/login" data-nav>Log in</a>') + `<a class="bag" href="/basket" data-nav aria-label="Basket, ${n} items"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12H6.2z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 8V6a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="2"/></svg>${n ? `<i>${n}</i>` : ''}</a>`;
  if ($('#lo')) $('#lo').onclick = async () => { await api('logout', { body: {} }); ME = null; header(); go('/'); };
}
function cats() { const on = new URLSearchParams(location.search).get('cat'); $('#cats').innerHTML = `<a href="/search" data-nav class="${location.pathname === '/search' && !on ? 'on' : ''}">All</a>` + META.cats.map(c => `<a href="/search?cat=${encodeURIComponent(c)}" data-nav class="${on === c ? 'on' : ''}">${esc(c)}</a>`).join(''); }
$('#topsearch').onsubmit = e => { e.preventDefault(); const q = $('#tq').value.trim(); go('/search' + (q ? '?q=' + encodeURIComponent(q) : '')); };

const pcard = p => `<a class="pc" href="/p/${p.id}" data-nav><div class="ph">${p.img ? `<img src="${esc(p.img)}" alt="" loading="lazy">` : ''}</div><div class="pb"><span class="pt">${esc(p.title)}</span><span class="cond">${esc(p.condition)}${p.qty ? '' : ' · out of stock'}</span><span class="pp">${money(p.price)}</span><span class="ps"><span class="vtick" aria-hidden="true">✓</span>${esc(p.store || '')}</span></div></a>`;

// ---------- pages ----------
async function home() {
  title('');
  $('#view').innerHTML = `<section class="hero"><div><h1>Buy from real UK businesses. Nobody else can sell here.</h1>
    <p class="lead">Every seller on Tradeyard is a UK registered company that we've checked with Companies House. You pay one flat ${money(META.ship)} shipping per seller, however much you buy from them.</p>
    <div class="row"><a class="btn go" href="/search" data-nav>Start shopping</a><a class="btn" href="/sell/start" data-nav>Sell as a UK business</a></div></div>
    <aside class="stamp" aria-label="What every seller badge means"><span class="tag">✓ Verified UK business</span><div class="big">On every seller's shop</div>
      <dl><dt>Company</dt><dd>Registered at Companies House</dd><dt>Status</dt><dd>Active, checked when they join</dd><dt>Seller</dt><dd>A named director or owner</dd><dt>Document</dt><dd>Registration checked for edits and AI</dd></dl>
      <div class="ship">Shipping: ${money(META.ship)} per seller per order. Buy one item or fifty, it's still ${money(META.ship)}.</div></aside></section>
    <div class="facts"><div><b>Only UK companies sell</b><span>Each seller's company name and number is on their shop.</span></div><div><b>${money(META.ship)} flat shipping</b><span>Per seller, per order. Fill the basket, the shipping stays the same.</span></div><div><b>Secure checkout</b><span>Card, Apple Pay and Google Pay through Stripe.</span></div></div>
    <section class="sec"><div class="sech"><h2>Shop by category</h2></div><div class="tiles">${META.cats.map(c => `<a href="/search?cat=${encodeURIComponent(c)}" data-nav>${esc(c)}</a>`).join('')}</div></section>
    <section class="sec"><div class="sech"><h2>Just listed</h2><a href="/search?sort=new" data-nav>See all</a></div><div id="latest" class="pgrid"></div></section>`;
  try { const r = await api('products?sort=new'); $('#latest').outerHTML = r.items.length ? `<div class="pgrid">${r.items.slice(0, 12).map(pcard).join('')}</div>` : `<div class="empty"><b>The first sellers are joining now.</b><br>Run a UK company? <a href="/sell/start" data-nav>List your products</a> and be one of the first shops on Tradeyard.</div>`; } catch (e) { $('#latest').innerHTML = ''; }
}
async function search() {
  const q = new URLSearchParams(location.search), set = (k, v) => { const n = new URLSearchParams(location.search); v ? n.set(k, v) : n.delete(k); n.delete('page'); return '/search?' + n; };
  $('#tq').value = q.get('q') || ''; title(q.get('q') || q.get('cat') || 'All items');
  $('#view').innerHTML = `<div class="slay"><aside class="filters" aria-label="Filters"><h3>Category</h3><a class="opt ${!q.get('cat') ? 'on' : ''}" href="${set('cat', '')}" data-nav>All</a>${META.cats.map(c => `<a class="opt ${q.get('cat') === c ? 'on' : ''}" href="${set('cat', c)}" data-nav>${esc(c)}</a>`).join('')}
    <h3>Condition</h3>${['', ...META.conds].map(c => `<a class="opt ${(q.get('cond') || '') === c ? 'on' : ''}" href="${set('cond', c)}" data-nav>${c ? c[0].toUpperCase() + c.slice(1) : 'Any'}</a>`).join('')}
    <h3>Price</h3><form class="pr" id="prf"><label class="sr" for="pmin">Min price</label><input id="pmin" type="number" min="0" placeholder="£ min" value="${esc(q.get('min') || '')}"><span>to</span><label class="sr" for="pmax">Max price</label><input id="pmax" type="number" min="0" placeholder="£ max" value="${esc(q.get('max') || '')}"><button class="btn sm">Go</button></form></aside>
    <section><div class="shead"><h1 style="font-size:1.8rem;margin:0">${esc(q.get('q') ? `“${q.get('q')}”` : q.get('cat') || 'All items')}</h1><div class="row"><span class="dim" id="cnt"></span><label class="sr" for="srt">Sort</label><select id="srt"><option value="">Best match</option><option value="new">Newly listed</option><option value="low">Price: lowest first</option><option value="high">Price: highest first</option></select></div></div>
    <div id="res"><p class="dim">Loading…</p></div></section></div>`;
  $('#srt').value = q.get('sort') || ''; $('#srt').onchange = () => go(set('sort', $('#srt').value));
  $('#prf').onsubmit = e => { e.preventDefault(); const n = new URLSearchParams(location.search); for (const k of ['min', 'max']) { const v = $('#p' + k).value; v ? n.set(k, v) : n.delete(k); } go('/search?' + n); };
  const r = await api('products?' + q); $('#cnt').textContent = r.total.toLocaleString('en-GB') + ' result' + (r.total === 1 ? '' : 's');
  $('#res').innerHTML = r.items.length ? `<div class="pgrid">${r.items.map(pcard).join('')}</div>` + (r.pages > 1 ? `<nav class="pager" aria-label="Pages">${r.page > 1 ? `<a class="btn sm" href="${(() => { const n = new URLSearchParams(location.search); n.set('page', r.page - 1); return '/search?' + n; })()}" data-nav>Previous</a>` : ''}<span class="dim" style="padding:6px">Page ${r.page} of ${r.pages}</span>${r.page < r.pages ? `<a class="btn sm" href="${(() => { const n = new URLSearchParams(location.search); n.set('page', r.page + 1); return '/search?' + n; })()}" data-nav>Next</a>` : ''}</nav>` : '')
    : `<div class="empty">Nothing matches yet. Try fewer words or another category.</div>`;
}
const stars = r => r ? `<span class="stars" title="${r.stars} out of 5 from ${r.count} buyer${r.count === 1 ? '' : 's'}"><span aria-hidden="true">${'★'.repeat(Math.round(r.stars))}${'☆'.repeat(5 - Math.round(r.stars))}</span> ${r.stars} <span class="dim">(${r.count})</span></span>` : '<span class="dim">No ratings yet</span>';
async function product(id) {
  let r; try { r = await api('products/' + id); } catch (e) { $('#view').innerHTML = `<div class="empty">${esc(e.message)} <a href="/search" data-nav>Keep shopping</a></div>`; return; }
  const p = r.product, s = p.store; title(p.title);
  $('#view').innerHTML = `<div class="pview"><div class="gal"><div class="main"><img id="mimg" src="${esc(p.images[0] || '')}" alt="${esc(p.title)}"></div>${p.images.length > 1 ? `<div class="thumbs">${p.images.map((u, i) => `<button type="button" class="${i ? '' : 'on'}" data-i="${i}" aria-label="Photo ${i + 1}"><img src="${esc(u)}" alt=""></button>`).join('')}</div>` : ''}</div>
    <div class="buy"><h1 style="font-size:clamp(1.5rem,3vw,2.1rem)">${esc(p.title)}</h1><div class="dim" style="text-transform:capitalize">${esc(p.condition)}${p.brand ? ' · ' + esc(p.brand) : ''}</div>
      <div class="price">${money(p.price)}</div>
      <div class="shipline"><b>${money(META.ship)} shipping</b> for everything you buy from ${esc(s.name)} in one order.</div>
      ${p.qty ? `<div class="qty"><label for="q" style="margin:0">Quantity</label><input id="q" type="number" min="1" max="${p.qty}" value="1"><span class="dim">${p.qty > 20 ? 'More than 20' : p.qty} available</span></div>
      <div class="row"><button class="btn go" id="buy" type="button">Buy now</button><button class="btn" id="add" type="button">Add to basket</button></div>` : '<p class="bad-t"><b>Out of stock</b></p>'}
      <div class="row" style="margin-top:10px"><button class="btn sm" id="watch" type="button" aria-pressed="${r.watching}">${r.watching ? '♥ Watching' : '♡ Watch this item'}</button>${r.watchers > 1 ? `<span class="dim">${r.watchers} people are watching</span>` : ''}</div>
      <div class="sellerbox"><div class="row between"><div><b><a href="/store/${esc(s.slug)}" data-nav>${esc(s.name)}</a></b><div class="ps"><span class="vtick" aria-hidden="true">✓</span>Verified UK business</div><div style="margin-top:4px">${stars(s.rating)}</div></div><a class="btn sm" href="/store/${esc(s.slug)}" data-nav>Visit shop</a></div>
        <div class="co" style="margin-top:8px">${esc(s.company)} · Company no. ${esc(s.number)}</div></div>
      <dl class="kv" style="margin-top:18px"><dt>Category</dt><dd>${esc(p.category)}</dd><dt>Condition</dt><dd style="text-transform:capitalize">${esc(p.condition)}</dd>${p.brand ? `<dt>Brand</dt><dd>${esc(p.brand)}</dd>` : ''}<dt>Item ref.</dt><dd>${esc(p.sku)}</dd></dl></div></div>
    ${p.description ? `<section class="sec"><h2>About this item</h2><div class="desc panel">${esc(p.description)}</div></section>` : ''}
    ${r.more.length ? `<section class="sec"><div class="sech"><h2>More from ${esc(s.name)}</h2><a href="/store/${esc(s.slug)}" data-nav>Visit shop</a></div><div class="pgrid">${r.more.map(pcard).join('')}</div><p class="dim">Same ${money(META.ship)} shipping when you add these to the same order.</p></section>` : ''}`;
  $$('.thumbs button').forEach(b => b.onclick = () => { $('#mimg').src = p.images[b.dataset.i]; $$('.thumbs button').forEach(x => x.classList.toggle('on', x === b)); });
  const qty = () => Math.max(1, Math.min(p.qty, parseInt($('#q').value, 10) || 1));
  $('#watch').onclick = async () => { if (need()) return; const on = $('#watch').getAttribute('aria-pressed') !== 'true'; const j = await api('watch', { body: { id: p.id, on } }); $('#watch').setAttribute('aria-pressed', j.watching); $('#watch').textContent = j.watching ? '♥ Watching' : '♡ Watch this item'; toast(j.watching ? 'Added to your watchlist. We will e-mail you if the price drops.' : 'Removed from your watchlist'); };
  if ($('#add')) { $('#add').onclick = () => { addToBag(p.id, qty()); toast('Added to your basket'); }; $('#buy').onclick = () => { addToBag(p.id, qty()); go('/basket'); }; }
}
async function storePage(slug) {
  let r; try { r = await api('stores/' + slug); } catch (e) { $('#view').innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const s = r.store; title(s.name); const [items, fb] = await Promise.all([api('products?store=' + encodeURIComponent(slug) + '&sort=new'), api('stores/' + slug + '/feedback')]);
  $('#view').innerHTML = `<section class="panel" style="display:flex;gap:20px;justify-content:space-between;flex-wrap:wrap;align-items:center"><div><h1 style="font-size:2rem;margin:0 0 6px">${esc(s.name)}</h1><div class="ps" style="font-size:.95rem"><span class="vtick" aria-hidden="true">✓</span>Verified UK business · ${esc(s.company)} · Company no. ${esc(s.number)}</div><div style="margin-top:8px">${stars(s.rating)}</div>${s.about ? `<p style="margin:12px 0 0;max-width:70ch">${esc(s.about)}</p>` : ''}</div>
    <div class="shipline" style="margin:0"><b>${money(META.ship)} shipping</b> per order from this shop,<br>however many items you buy.</div></section>
    <section class="sec"><h2>${items.total} item${items.total === 1 ? '' : 's'}</h2>${items.items.length ? `<div class="pgrid">${items.items.map(pcard).join('')}</div>` : '<div class="empty">No items for sale right now.</div>'}</section>
    ${fb.feedback.length ? `<section class="sec"><h2>What buyers say</h2>${fb.feedback.map(f => `<div class="panel" style="margin-bottom:10px"><div class="row between"><b class="stars">${'★'.repeat(f.stars)}${'☆'.repeat(5 - f.stars)}</b><span class="dim">${esc(f.by)}, ${new Date(f.at).toLocaleDateString('en-GB')}</span></div>${f.text ? `<p style="margin:6px 0 0">${esc(f.text)}</p>` : ''}<div class="dim" style="font-size:.85rem">${esc(f.item)}</div></div>`).join('')}</section>` : ''}`;
}
async function basket() {
  title('Basket');
  if (!BAG.length) { $('#view').innerHTML = `<h1>Your basket</h1><div class="empty">Your basket is empty. <a href="/search" data-nav>Start shopping</a></div>`; return; }
  const r = await api('basket', { body: { items: BAG } });
  for (const pr of r.probs) { if (pr.problem === 'gone' || !pr.left) BAG = BAG.filter(b => b.id !== pr.id); else { const x = BAG.find(b => b.id === pr.id); if (x) x.qty = pr.left; } }
  if (r.probs.length) { saveBag(); toast('Some items changed: your basket is updated.'); }
  const by = {}; for (const l of r.lines) (by[l.slug] = by[l.slug] || []).push(l);
  $('#view').innerHTML = `<h1>Your basket</h1><div class="blay"><div>${r.groups.map(g => `<section class="parcel"><div class="ph2"><b>From <a href="/store/${esc(g.slug)}" data-nav>${esc(g.store)}</a></b><span>Items ${money(g.items)} · shipping <b>${money(g.shipping)}</b></span></div>
      ${by[g.slug].map(l => `<div class="line"><img src="${esc(l.img)}" alt=""><div><a href="/p/${l.pid}" data-nav>${esc(l.title)}</a><div class="ctl"><label class="sr" for="q${l.pid}">Quantity</label><input id="q${l.pid}" type="number" min="1" max="999" value="${l.qty}" data-id="${l.pid}"><button type="button" data-rm="${l.pid}">Remove</button></div></div><b>${money(l.price * l.qty)}</b></div>`).join('')}
      <div class="ph2 dim" style="border:0;border-top:1px solid var(--line)">Add more from this shop: the shipping stays ${money(META.ship)}.</div></section>`).join('')}</div>
    <aside class="panel sum"><h2>Order summary</h2><div class="t"><span>Items</span><span>${money(r.items)}</span></div><div class="t"><span>Shipping (${r.groups.length} seller${r.groups.length > 1 ? 's' : ''} × ${money(META.ship)})</span><span>${money(r.shipping)}</span></div>
      <div class="t tot"><span>Total</span><span>${money(r.total)}</span></div><button class="btn go wide" id="co" type="button" style="margin-top:14px">Go to checkout</button><p class="err" id="coerr"></p><p class="dim" style="font-size:.86rem;margin:0">You'll pay securely with Stripe and add your UK delivery address there.</p></aside></div>`;
  $$('[data-rm]').forEach(b => b.onclick = () => { BAG = BAG.filter(x => x.id !== b.dataset.rm); saveBag(); basket(); });
  $$('.ctl input').forEach(i => i.onchange = () => { const x = BAG.find(b => b.id === i.dataset.id); if (x) x.qty = Math.max(1, Math.min(999, parseInt(i.value, 10) || 1)); saveBag(); basket(); });
  $('#co').onclick = async () => { if (need()) return; $('#co').disabled = true; $('#co').textContent = 'Opening secure checkout…';
    try { const j = await api('checkout', { body: { items: BAG } }); location.href = j.url; } catch (e) { $('#coerr').textContent = e.message; $('#co').disabled = false; $('#co').textContent = 'Go to checkout'; if (e.status === 409) setTimeout(basket, 1200); } };
}
async function watchlist() { if (need()) return; title('Watchlist'); const r = await api('watch');
  $('#view').innerHTML = `<h1>Your watchlist</h1>${r.items.length ? `<div class="pgrid">${r.items.map(pcard).join('')}</div><p class="dim">We e-mail you when the price of something you watch drops.</p>` : '<div class="empty">Nothing here yet. Tap ♡ Watch on any item to keep an eye on it.</div>'}`; }
async function orders() {
  if (need()) return; title('Your orders'); const r = await api('orders');
  $('#view').innerHTML = `<h1>Your orders</h1>${r.orders.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th></th><th>Order</th><th>Date</th><th>Items</th><th>Total</th><th>Status</th></tr></thead><tbody>${r.orders.map(o => `<tr><td>${o.img ? `<img src="${esc(o.img)}" alt="">` : ''}</td><td><a href="/orders/${o.id}" data-nav>${o.id}</a></td><td>${new Date(o.created).toLocaleDateString('en-GB')}</td><td>${o.n}</td><td>${money(o.total)}</td><td>${pill(o.status)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No orders yet. <a href="/search" data-nav>Start shopping</a></div>'}`;
}
const pill = s => `<span class="pill ${{ paid: 'ok', dispatched: 'ok', verified: 'ok', pending: 'warn', review: 'warn', checking: 'warn', cancelled: 'bad', rejected: 'bad', suspended: 'bad' }[s] || ''}">${esc({ paid: 'Paid', dispatched: 'Sent', pending: 'Waiting for payment', cancelled: 'Cancelled' }[s] || s)}</span>`;
async function order(id) {
  if (need()) return; title('Order ' + id); let r; try { r = await api('orders/' + id); } catch (e) { $('#view').innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const o = r.order; if (o.status === 'paid' && new URLSearchParams(location.search).get('paid')) { const ids = o.parcels.flatMap(p => p.lines.map(l => l.pid)); BAG = BAG.filter(b => !ids.includes(b.id)); saveBag(); }
  $('#view').innerHTML = `<div class="row between"><h1 style="margin:0">Order ${o.id}</h1>${pill(o.status)}</div>${o.status === 'paid' ? `<p class="lead">Thanks! Each shop sends its part of the order and e-mails you when it's on its way.</p>` : o.status === 'pending' ? '<p>We are waiting for the payment to go through. This page updates when you reload it.</p>' : ''}
    <div class="blay"><div>${o.parcels.map(g => `<section class="parcel"><div class="ph2"><b>From <a href="/store/${esc(g.slug)}" data-nav>${esc(g.store)}</a></b><span>${g.status === 'dispatched' ? `Sent ${new Date(g.dispatchedAt).toLocaleDateString('en-GB')}${g.tracking ? ` · ${esc(g.carrier || 'Tracking')}: <b>${esc(g.tracking)}</b>` : ''}` : g.status === 'paid' ? 'Being packed' : ''}</span></div>
      ${g.lines.map(l => `<div class="line"><img src="${esc(l.img)}" alt=""><div><a href="/p/${l.pid}" data-nav>${esc(l.title)}</a><div class="dim">Qty ${l.qty}</div></div><b>${money(l.price * l.qty)}</b></div>`).join('')}<div class="ph2 dim" style="border:0;border-top:1px solid var(--line)"><span>Shipping</span><span>${money(g.shipping)}</span></div>${g.status === 'dispatched' ? `<form class="ph2 fbf" data-store="${esc(g.slug)}" style="border:0;border-top:1px solid var(--line);flex-wrap:wrap;gap:8px"><span>${g.feedback ? 'Your rating' : 'Rate this shop'}</span><span class="pick" role="radiogroup" aria-label="Stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-label="${n} star${n > 1 ? 's' : ''}" class="${n <= g.feedback ? 'on' : ''}">★</button>`).join('')}</span><input name="text" placeholder="A few words (optional)" maxlength="500" style="flex:1;min-width:160px"><button class="btn sm">${g.feedback ? 'Update' : 'Send'}</button></form>` : ''}</section>`).join('')}</div>
    <aside class="panel sum"><h2>Summary</h2><div class="t"><span>Items</span><span>${money(o.items)}</span></div><div class="t"><span>Shipping</span><span>${money(o.shipping)}</span></div><div class="t tot"><span>Total</span><span>${money(o.total)}</span></div>${o.address ? `<h3 style="margin-top:16px">Delivery to</h3><p class="dim" style="margin:0">${esc(o.address.name)}<br>${esc(o.address.lines)}</p>` : ''}</aside></div>`;
  $$('.fbf').forEach(f => { let n = $$('.pick .on', f).length; $$('.pick button', f).forEach(b => b.onclick = () => { n = +b.dataset.n; $$('.pick button', f).forEach(x => x.classList.toggle('on', +x.dataset.n <= n)); });
    f.onsubmit = async ev => { ev.preventDefault(); if (!n) return toast('Pick 1 to 5 stars'); try { await api('orders/' + o.id + '/feedback', { body: { store: f.dataset.store, stars: n, text: f.text.value } }); toast('Thanks for your feedback'); } catch (e) { toast(e.message); } }; });
}
function loginPage(mode) {
  const next = new URLSearchParams(location.search).get('next') || '/'; title(mode === 'register' ? 'Create an account' : 'Log in');
  $('#view').innerHTML = `<div class="panel narrow"><h1 style="font-size:2rem">${mode === 'register' ? 'Create your account' : 'Log in'}</h1><p class="dim">${mode === 'register' ? 'One account to buy, and to sell if you run a UK company.' : 'Welcome back.'}</p>
    <form id="af">${mode === 'register' ? '<label for="an">Your full name</label><input id="an" type="text" autocomplete="name" maxlength="60" required>' : ''}<label for="ae">E-mail</label><input id="ae" type="email" autocomplete="email" required><label for="ap">Password ${mode === 'register' ? '<small>(8 characters or more)</small>' : ''}</label><input id="ap" type="password" autocomplete="${mode === 'register' ? 'new' : 'current'}-password" required>
    <button class="btn go wide" style="margin-top:18px">${mode === 'register' ? 'Create account' : 'Log in'}</button><p class="err" id="aerr"></p></form>
    <p style="margin:0">${mode === 'register' ? `Have an account? <a href="/login?next=${encodeURIComponent(next)}" data-nav>Log in</a>` : `New here? <a href="/register?next=${encodeURIComponent(next)}" data-nav>Create an account</a> · <a href="/forgot" data-nav>Forgot password?</a>`}</p></div>`;
  $('#af').onsubmit = async e => { e.preventDefault(); try { const j = await api(mode === 'register' ? 'register' : 'login', { body: { name: $('#an') && $('#an').value, email: $('#ae').value, password: $('#ap').value } }); ME = j.me; header(); go(next, true); } catch (er) { $('#aerr').textContent = er.message; } };
}
function forgot() {
  const t = new URLSearchParams(location.search).get('t'); title('Password');
  $('#view').innerHTML = t ? `<div class="panel narrow"><h1 style="font-size:2rem">Choose a new password</h1><form id="ff"><label for="np">New password</label><input id="np" type="password" autocomplete="new-password" required><button class="btn go wide" style="margin-top:16px">Save and log in</button><p class="err" id="ferr"></p></form></div>`
    : `<div class="panel narrow"><h1 style="font-size:2rem">Forgot your password?</h1><p class="dim">We'll e-mail you a link to choose a new one.</p><form id="ff"><label for="fe">E-mail</label><input id="fe" type="email" required><button class="btn go wide" style="margin-top:16px">Send the link</button><p class="err" id="ferr"></p></form></div>`;
  $('#ff').onsubmit = async e => { e.preventDefault(); try { if (t) { const j = await api('reset', { body: { token: t, password: $('#np').value } }); ME = j.me; header(); go('/', true); toast('Password changed'); } else { await api('forgot', { body: { email: $('#fe').value } }); $('#ff').innerHTML = '<p>If there is an account with that e-mail, a link is on its way. Check your inbox.</p>'; } } catch (er) { $('#ferr').textContent = er.message; } };
}
function help() {
  title('How Tradeyard works');
  $('#view').innerHTML = `<div class="help"><h1>How Tradeyard works</h1>
    <h2>Shipping</h2><p>Each shop charges one flat ${money(META.ship)} for shipping per order. If you buy £5 of items from a shop you pay ${money(META.ship)} shipping, and if you buy £50 of items from the same shop you still pay ${money(META.ship)}. Buying from two shops in one order means ${money(META.ship * 2)} shipping in total.</p>
    <h2>Delivery and returns</h2><p>Every shop is a UK business and sends its own parcel. They e-mail you when it's on its way, often with a tracking number. As a UK buyer you have the right to cancel most online orders within 14 days of delivery. Contact the shop through your order page.</p>
    <h2 id="verify">How we check sellers</h2><ol><li>The seller gives their company number. We look it up at Companies House: the company must exist and be active.</li><li>The person opening the shop must be one of the company's directors, secretaries or owners listed at Companies House.</li><li>They upload their company registration document. We check the file and its data, compare its company number, name and date with Companies House, and use AI to look for signs that it was edited or made with AI. Anything unclear is checked by a person.</li></ol>
    <h2>Selling</h2><p>Run a UK registered company? <a href="/sell/start" data-nav>Start selling</a>. List items one by one, or upload hundreds at once from a spreadsheet.</p></div>`;
}

const ROUTES = [[/^\/$/, home], [/^\/search$/, search], [/^\/p\/([a-f0-9]{10})/, product], [/^\/store\/([a-z0-9-]+)/, storePage], [/^\/basket$/, basket], [/^\/orders$/, orders], [/^\/watchlist$/, watchlist], [/^\/orders\/(TY[0-9A-F]{8})/, order],
  [/^\/login$/, () => loginPage('login')], [/^\/register$/, () => loginPage('register')], [/^\/forgot$/, forgot], [/^\/reset$/, forgot], [/^\/help$/, help]];
async function route() {
  const p = location.pathname; cats(); if (p !== '/search') $('#tq').value = '';
  const hit = ROUTES.find(([r]) => r.test(p)); const m = hit ? p.match(hit[0]) : null;
  try { await (hit ? hit[1](...m.slice(1)) : home()); } catch (e) { $('#view').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  if (!location.hash) scrollTo(0, 0); else { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
}
(async () => { try { [META, { me: ME }] = await Promise.all([api('meta'), api('me')]); } catch (_) {} header(); route(); })();

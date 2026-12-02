// Desk app: plain JS, static (GitHub Pages). No server, no /api. Data = AES-GCM ciphertext files in a secret gist,
// decrypted here. The link carries #d=<gistId>.<key> once; it is stored in localStorage and removed from the URL bar.
const GIST_OWNER = 'enzo20071302-sketch';
(() => {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('d')) { localStorage.setItem('desk_d', h.get('d')); history.replaceState(null, '', location.pathname + location.search); }
})();
const D = () => { const [id, key] = (localStorage.getItem('desk_d') || '').split('.'); return { id, key }; };
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
let _key = null, _keyFor = '';
async function cryptoKey() {
  const { key } = D(); if (!key) throw new Error('Not signed in · open the link with #d= once');
  if (_keyFor !== key) { _key = await crypto.subtle.importKey('raw', b64u(key), 'AES-GCM', false, ['decrypt']); _keyFor = key; }
  return _key;
}
async function fetchOne(name, id) {
  const r = await fetch(`https://gist.githubusercontent.com/${GIST_OWNER}/${id}/raw/${name}?cb=${Math.random().toString(36).slice(2)}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(name + ' · HTTP ' + r.status);
  const raw = b64u((await r.text()).trim());
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: new TextEncoder().encode(name) }, await cryptoKey(), raw.slice(12));
  return JSON.parse(new TextDecoder().decode(pt));
}
// The raw CDN can serve a stale copy: ask twice in parallel and keep the newest `seq`.
const cache = {}, inflight = {}, best = {};
async function feed(name, ttl = 8000) {
  const c = cache[name]; if (c && Date.now() - c.at < ttl) return c.v;
  if (inflight[name]) return inflight[name];
  const { id } = D(); if (!id) throw new Error('Not signed in · open the link with #d= once');
  return inflight[name] = (async () => {
    try {
      const rs = (await Promise.allSettled([fetchOne(name, id), fetchOne(name, id)])).filter(x => x.status === 'fulfilled').map(x => x.value);
      if (!rs.length) throw new Error('data unreachable');
      let v = rs.reduce((a, b) => (b.seq > a.seq ? b : a));
      if (best[name] && best[name].seq > v.seq) v = best[name];
      best[name] = v;
      cache[name] = { v, at: Date.now() }; return v;
    } finally { delete inflight[name]; }
  })();
}
const $ = s => document.querySelector(s), V = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = v => v == null ? '—' : (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const px = v => v == null ? '—' : '$' + (v >= 1 ? v.toFixed(4) : v.toPrecision(4));
const hm = ts => ts ? new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
const k = v => v == null ? '—' : v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + v.toFixed(0);
let lastOk = 0, retryIn = 5, S = { tab: 'home', range: 'LIVE', stack: [] }, last = {};
const BOT = { scanner: 'Scanner', analyst: 'Analyst', brain: 'Brain', executor: 'Executor', risk: 'Risk' };

const RO = 'Read-only here · pause and settings go through Telegram';
async function api(path, opt = {}) {
  try {
    if (opt.method && opt.method !== 'GET') throw new Error(RO);
    const [p, qs] = path.split('?'), q = new URLSearchParams(qs || '');
    let out, seq;
    if (p === '/state') { const f = await feed('state.enc'); out = f.d; seq = f.seq; }
    else if (p === '/chart') { const f = await feed('chart.enc'); out = f.d.ranges[q.get('range') || 'LIVE'] || f.d.ranges.LIVE; }
    else if (p === '/activity') { out = (await feed('activity.enc')).d; }
    else if (p.startsWith('/bots/')) { out = (await feed('state.enc')).d.decisions[p.split('/')[2]]; }
    else if (p === '/audits') { out = { rows: (await feed('state.enc')).d.audits }; }
    else if (p === '/account') { out = (await feed('state.enc')).d.account; }
    else if (p === '/settings') { out = (await feed('state.enc')).d.settings; }
    else if (p === '/pushes') { out = { rows: (await feed('state.enc')).d.pushes }; }
    else if (p === '/search') {
      const t = (q.get('q') || '').toLowerCase();
      out = { rows: (await feed('state.enc')).d.coins.filter(c => [c.mint, c.name, c.symbol].some(x => (x || '').toLowerCase().includes(t))).slice(0, 10) };
    }
    else if (p.startsWith('/coin/') || p.startsWith('/audit/')) {
      const mint = p.split('/')[2];
      const f = await feed(`coin_${mint}.enc`).catch(() => { throw new Error('Not published yet · only open, recent and audited coins are'); });
      out = p.startsWith('/coin/') ? f.d.coin : f.d.audit;
    }
    else throw new Error('unknown ' + p);
    lastOk = Date.now(); retryIn = 5;
    const age = Math.round(Date.now() / 1000 - (best['state.enc']?.ts || 0));
    const o = $('#offline'); o.hidden = age < 90;
    if (age >= 90) o.textContent = `Desk data is ${age}s old · the desk may be offline · last update ${new Date(best['state.enc'].ts * 1000).toLocaleTimeString()}`;
    return out;
  } catch (e) {
    if (e.message === RO) throw e;
    const o = $('#offline'); o.hidden = false;
    o.textContent = `Desk offline · retrying in 15s · last update ${lastOk ? new Date(lastOk).toLocaleTimeString() : 'never'} · ${e.message}`;
    throw e;
  }
}
const skel = n => Array.from({ length: n }, () => '<div class="skel"></div>').join('');

function odometer(el, text) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, old = el.dataset.v || '';
  el.dataset.v = text;
  if (reduce || !old || old.length !== text.length) { el.textContent = text; return; }
  el.innerHTML = [...text].map((ch, i) => ch === old[i] || !/\d/.test(ch) ? esc(ch) :
    `<span style="display:inline-block;transition:transform .6s ease-out ${(text.length - i) * 30}ms;transform:translateY(-.4em)">${ch}</span>`).join('');
  requestAnimationFrame(() => el.querySelectorAll('span').forEach(s => s.style.transform = 'translateY(0)'));
}

async function home() {
  if (!last.state) V.innerHTML = skel(4);
  let st, ch;
  try { [st, ch] = await Promise.all([api('/state'), api('/chart?range=' + S.range)]); last.state = st; } catch { return; }
  const act = await api('/activity').catch(() => ({ rows: [] }));
  const up = (st.todayPct || 0) >= 0;
  V.innerHTML = `<div class="nav"><div class="av" data-go="account">E</div><div class="ttl">Grok Bot ›</div>
    <input id="q" placeholder="Search name, symbol, mint"><button class="bell" data-go="pushes">🔔${st.unread ? '<i></i>' : ''}</button></div>
    <div class="bal"><span id="bal"></span>${st.mode === 'PAPER' ? '<span class="pill paper">PAPER</span>' : ''}</div>
    <div><span class="${up ? 'up' : 'down'}">${st.todayPct == null ? '' : (up ? '+' : '') + st.todayPct.toFixed(2) + '%'} today</span>
    ${st.multiplier ? `<span class="pill mult">${st.multiplier.toFixed(2)}×</span>` : ''} <span class="sub">cash ${usd(st.cash)}${st.reserved ? ' · ' + usd(st.reserved) + ' waiting for a dip' : ''}</span></div>
    <canvas id="line"></canvas>
    <div class="ranges">${['LIVE', '1H', '4H', '1D', '1W', 'ALL'].map(r => `<button data-range="${r}" class="${r === S.range ? 'on' : ''}">${r}</button>`).join('')}</div>
    <h2>Bots · ${st.bots.filter(b => b.status === 'running').length} running</h2>
    <div class="carousel">${st.bots.map(card).join('')}</div>
    <h2>Activity · <a data-go="activity">See all</a></h2>
    ${act.rows.slice(0, 5).map(actRow).join('') || '<div class="sub">Nothing yet tonight</div>'}`;
  odometer($('#bal'), usd(st.balance));
  Chart.line($('#line'), ch.points, ch.start, ch.marks);
  $('#q').addEventListener('change', e => search(e.target.value));
}

function card(b) {
  let body = '';
  if (b.name === 'scanner') body = (b.feed || []).map(f => `<div><span class="${f.verdict === 'kill' ? 'kill' : ''}">${esc(f.name || (f.mint || '').slice(0, 6))}</span><span class="sub">${f.verdict === 'pass' ? '→ analyst' : esc(f.reason)}</span></div>`).join('')
    || '<div class="sub">Listening for graduations</div>';
  if (b.name === 'analyst') body = b.last ? `<div><span>${esc((b.last.mint || '').slice(0, 6))}</span><span class="${b.last.passed ? 'up' : 'sub'}">${esc(b.last.reason)}</span></div>` : '<div class="sub">No coin taken apart yet</div>';
  if (b.name === 'risk') body = `<div><span class="pill" style="background:rgba(255,69,58,.18);color:var(--red)">${esc(b.pills[0])}</span><span class="pill" style="background:rgba(0,211,90,.16);color:var(--green)">${esc(b.pills[1])}</span></div>`;
  return `<div class="card" data-bot="${b.name}"><div class="h"><span class="dot ${b.status}"></span><span style="color:${b.color}">${BOT[b.name]}</span><span class="sub" style="margin-left:auto">${b.today} today</span></div>
    <div class="big">${esc(b.title)}</div><div class="sub">${esc(b.sub || '')}</div><div class="feed">${body}</div></div>`;
}

function actRow(a) {
  const pos = /^\+/.test(a.value || ''), neg = /^-/.test(a.value || '');
  return `<div class="row" data-coin="${a.mint}" data-kind="${a.kind}"><div class="l"><div>${esc(a.title)}</div><div class="sub">${esc(a.subtitle)} · ${hm(a.ts)}</div></div>
    <div class="r ${pos ? 'up' : neg ? 'down' : 'sub'}">${esc(a.value)}</div></div>`;
}

async function bots(quiet) {
  if (!quiet) V.innerHTML = skel(5);
  const st = await api('/state').catch(() => null); if (!st) return;
  const ds = await Promise.all(st.bots.map(b => api(`/bots/${b.name}/decisions`).catch(() => ({ rows: [] }))));
  V.innerHTML = '<h2>Bots</h2>' + st.bots.map((b, i) => `<div class="card" style="margin-bottom:14px">
    <div class="h"><span class="dot ${b.status}"></span><span style="color:${b.color}">${BOT[b.name]}</span><span class="sub">${b.today} today</span>
    <button class="pill" style="margin-left:auto;background:var(--c2);color:var(--t);border:0;min-height:44px" data-toggle="${b.name}" data-paused="${b.status === 'paused'}" disabled title="Via Telegram">${b.status === 'paused' ? 'Paused' : 'Running'} · Telegram</button></div>
    <div class="sub">${esc(b.title)} · ${esc(b.sub || '')}</div>
    ${ds[i].rows.map(d => `<div class="row" data-coin="${d.mint || ''}" data-kind="${b.name === 'analyst' ? 'audit' : 'coin'}"><div class="l"><div>${esc(d.name || (d.mint || '').slice(0, 6))}</div><div class="sub">${hm(d.ts)} · ${esc(d.verdict)}</div></div><div class="r sub" style="white-space:normal;max-width:55%">${esc(d.reason)}</div></div>`).join('') || '<div class="sub" style="padding:10px 0">No decisions yet</div>'}
    <a data-go="account">Settings</a></div>`).join('');
}

async function activity(quiet) {
  if (!quiet) V.innerHTML = skel(6);
  const a = await api('/activity').catch(() => null); if (!a) return;
  V.innerHTML = '<h2>Activity</h2>' + (a.rows.map(actRow).join('') || '<div class="sub">Nothing yet tonight</div>');
}

async function account() {
  V.innerHTML = skel(4);
  let ac, se; try { [ac, se] = await Promise.all([api('/account'), api('/settings')]); } catch { return; }
  const groups = {};
  Object.entries(se.settings).forEach(([key, v]) => (groups[key.split('.')[0]] ||= []).push([key, v]));
  V.innerHTML = `<h2>Account</h2>
    <div class="row"><div class="l"><div>Mode</div><div class="sub">LIVE is not available in this phase · settings are read-only here (Telegram later)</div></div><div class="r"><span class="pill paper">${ac.mode}</span></div></div>
    <a class="row" href="${esc(ac.profile_url)}" target="_blank" rel="noopener"><div class="l"><div>Your FOMO profile</div><div class="sub">@${esc(ac.fomo_handle)}</div></div><div class="r">›</div></a>
    <div class="row" id="invite"><div class="l"><div>Invite a friend</div><div class="sub">${esc(ac.signup_url)}</div></div><div class="r">Share</div></div>
    <div class="row"><div class="l"><div>Social</div><div class="sub">plan C · score uses 4 parts</div></div><div class="r sub">Social: ${ac.social}</div></div>
    <div class="row"><div class="l"><div>Pushes</div><div class="sub">${esc(ac.notifier)}</div></div></div>
    ${Object.entries(groups).map(([g, items]) => `<h2>${g[0].toUpperCase() + g.slice(1)}</h2>` + items.map(([key, v]) => setRow(key, v, se.ranges[key], se.readOnly.includes(key))).join('')).join('')}`;
  $('#invite').onclick = async () => { try { await navigator.share({ url: ac.signup_url }); } catch { await navigator.clipboard?.writeText(ac.signup_url); alert('Link copied'); } };
  V.querySelectorAll('[data-set]').forEach(inp => inp.addEventListener('change', async e => {
    const key = e.target.dataset.set, val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    try { await api('/settings', { method: 'POST', body: JSON.stringify({ [key]: val }) }); V.querySelectorAll(`[data-set="${key}"]`).forEach(x => { if (x !== e.target && x.type !== 'checkbox') x.value = val; }); }
    catch (err) { alert(err.message); }
  }));
}

function setRow(key, v, r, ro) {
  const name = key.split('.')[1].replace(/_/g, ' ');
  if (typeof v === 'boolean') return `<div class="set"><span>${name}</span><input type="checkbox" data-set="${key}" ${v ? 'checked' : ''} disabled></div>`;
  if (typeof v === 'number' && r[0] != null) return `<div class="set"><span>${name}</span><input type="number" step="any" data-set="${key}" value="${v}" disabled><input type="range" min="${r[0]}" max="${r[1]}" step="${(r[1] - r[0]) / 200}" data-set="${key}" value="${v}" disabled></div>`;
  return `<div class="set"><span>${name}</span><input type="text" data-set="${key}" value="${esc(v)}" disabled></div>`;
}

async function coin(mint) {
  V.innerHTML = skel(4);
  const c = await api('/coin/' + mint).catch(() => null); if (!c) return;
  const p = c.position, open = p && p.status === 'open', price = c.last?.price;
  const age = c.coin.migrated_at ? Math.round((Date.now() / 1000 - c.coin.migrated_at) / 3600 * 10) / 10 + 'h old' : '';
  const since = open && price ? (price / p.entry_price - 1) * 100 : null;
  V.innerHTML = `<div class="nav"><button class="bell" data-back>‹</button><div class="ttl">${esc(c.coin.name || mint.slice(0, 6))}</div>${last.state?.mode === 'PAPER' ? '<span class="pill paper">PAPER</span>' : ''}</div>
    <div class="sub">${esc(c.coin.symbol || '')} · Solana · ${age} <span class="pill" style="background:var(--c2)">🛡 ${c.layersGreen}/8</span></div>
    <div class="bal" style="font-size:48px">${px(price)}</div>
    ${since != null ? `<div class="${since >= 0 ? 'up' : 'down'}">${since >= 0 ? '▲' : '▼'} ${since.toFixed(1)}% since entry</div>` : ''}
    <canvas id="cd"></canvas>
    <div class="stats"><div><span class="sub">Market cap</span><b>${k(c.scan?.liquidityUsd && c.scan.liqMcap ? c.scan.liquidityUsd / c.scan.liqMcap : null)}</b></div>
    <div><span class="sub">Liquidity</span><b>${k(c.last?.liq)}</b></div><div><span class="sub">Volume 5m</span><b>${k(c.last?.volume_m5)}</b></div>
    <div><span class="sub">Holders</span><b>${c.coin.holders ?? 'n/a'}</b></div></div>
    ${open ? `<div class="card"><div>Your position · ${usd(p.usd_in)} in · Executor</div><div class="sub">stop ${px(c.exit.stopLine)} · ${c.exit.trailLine ? 'trail ' + px(c.exit.trailLine) : 'take profit at ' + px(c.exit.tpLine)} · timeout ${hm(c.exit.timeoutAt)}</div></div>` : ''}
    <a class="row" data-coin="${mint}" data-kind="audit"><div class="l"><div>Analyst · 8 layers</div><div class="sub">${esc(c.coin.reason || '')}</div></div><div class="r">›</div></a>
    <a class="btn ${open ? 'sell' : ''}" href="${esc(c.coin_url)}" target="_blank" rel="noopener">${open ? 'Sell on FOMO' : 'Buy on FOMO'}</a>`;
  const lines = open ? [{ v: c.exit.stopLine, c: '#ff453a', t: 'stop' }, { v: c.exit.trailLine, c: '#ff9f0a', t: 'Risk trailing stop' }] : [];
  Chart.candles($('#cd'), c.candles, lines);
}

async function audit(mint) {
  V.innerHTML = skel(8);
  const a = await api('/audit/' + mint).catch(() => null); if (!a) return;
  const L = a.layers.length ? a.layers : [];
  const red = L.find(l => !l.pass);
  V.innerHTML = `<div class="nav"><button class="bell" data-back>‹</button><div class="ttl">${esc(a.label)} · Analyst</div><canvas class="ring" id="ring" style="width:64px"></canvas></div>
    ${!L.length ? '<div class="sub">No coin taken apart yet</div>' : ''}
    <div id="layers">${Array.from({ length: 8 }, (_, i) => { const l = L.find(x => x.n === i + 1);
      return `<div class="layer"><div class="disc" data-n="${i + 1}" data-pass="${l ? l.pass : ''}">${i + 1}</div><div style="flex:1"><div>${esc(l?.name || '')}</div><div class="sub">${esc(l?.value || 'not checked')}</div></div><div class="ter" style="font-size:11px;max-width:35%;text-align:right">${esc(l?.source || '')}</div></div>`; }).join('')}</div>
    <div class="card" style="margin-top:14px">${red ? `Rejected · ${esc(red.value)}<div class="sub">Grok Bot won't buy ${esc(a.label)}</div>` :
      a.score ? `${a.score.passed ? 'Cleared · 8/8 parts' : 'Rejected · ' + esc(a.score.reason)}<div class="sub">alive ${a.score.alive} · organic ${a.score.organic} (${esc(a.score.organic_src)}) · flush ${a.score.flush} (${esc(a.score.flush_src)}) · chase ${a.score.chase} · social ${a.score.social ?? 'off'}</div>
      ${a.sizing ? `<div class="sub">${a.sizing.size_usd ? 'Sent to Executor · ' + usd(a.sizing.size_usd) : 'Brain: ' + esc(a.sizing.reason)}</div>` : ''}` : 'Taking apart…'}</div>
    <a class="btn" href="${esc(a.coin_url)}" target="_blank" rel="noopener">Open on FOMO</a>`;
  Chart.ring($('#ring'), a.score?.score ?? null);
  beam();
}

function beam() { // 350ms per layer, then 150ms to green or red. Never shows a result the server didn't send.
  const discs = [...V.querySelectorAll('.disc')], reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  discs.forEach((d, i) => {
    const res = () => { d.classList.remove('beam'); if (d.dataset.pass === '1') d.classList.add('ok'); else if (d.dataset.pass === '0') d.classList.add('red'); };
    if (reduce) return res();
    if (d.dataset.pass === '') return;
    setTimeout(() => d.classList.add('beam'), i * 350); setTimeout(res, i * 350 + 350 + 150);
  });
}

async function pushes() {
  const p = await api('/pushes').catch(() => null); if (!p) return;
  api('/pushes/read', { method: 'POST' }).catch(() => {});
  V.innerHTML = `<div class="nav"><button class="bell" data-back>‹</button><div class="ttl">Pushes</div></div>` +
    (p.rows.map(r => `<div class="row"><div class="l"><div>${esc(r.text)}</div><div class="sub">Grok Bot · ${hm(r.ts)}</div></div>${r.link ? `<a class="r" href="${esc(r.link)}" target="_blank" rel="noopener">FOMO</a>` : ''}</div>`).join('') || '<div class="sub">No pushes yet</div>');
}

async function search(q) {
  if (!q) return;
  const r = await api('/search?q=' + encodeURIComponent(q)).catch(() => null); if (!r) return;
  if (r.rows.length === 1) return go('coin', r.rows[0].mint);
  V.innerHTML = `<div class="nav"><button class="bell" data-back>‹</button><div class="ttl">Search</div></div>` + (r.rows.map(x => `<div class="row" data-coin="${x.mint}" data-kind="coin"><div class="l"><div>${esc(x.name)} · ${esc(x.symbol)}</div><div class="sub">${esc(x.mint)}</div></div><div class="r sub">${esc(x.status)}</div></div>`).join('') || '<div class="sub">No coin matches. Send the mint.</div>');
}

const VIEWS = { home, bots, activity, account, pushes };
function go(v, arg) {
  if (S.cur) S.stack.push(S.cur);
  S.cur = [v, arg];
  if (VIEWS[v]) { S.tab = v; S.stack = []; document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === v)); }
  render();
}
function render() { const [v, arg] = S.cur || ['home']; ({ ...VIEWS, coin, audit })[v](arg); window.scrollTo(0, 0); }

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab],[data-go],[data-range],[data-coin],[data-back],[data-toggle],[data-bot]');
  if (!t) return;
  if (t.dataset.tab) return go(t.dataset.tab);
  if (t.dataset.go) return go(t.dataset.go);
  if (t.dataset.range) { S.range = t.dataset.range; return home(); }
  if (t.dataset.back !== undefined) { S.cur = S.stack.pop() || ['home']; return render(); }
  if (t.dataset.toggle) { try { await api(`/bots/${t.dataset.toggle}/${t.dataset.paused === 'true' ? 'resume' : 'pause'}`, { method: 'POST' }); } catch (err) { alert(err.message); } return bots(); }
  if (t.dataset.bot) return go('bots');
  if (t.dataset.coin) return go(t.dataset.kind === 'rejected' || t.dataset.kind === 'audit' ? 'audit' : 'coin', t.dataset.coin);
});

// Live: poll the encrypted feed every 15s (no SSE, no server). Silent refresh for list views.
async function tick() {
  Object.keys(cache).forEach(k => delete cache[k]);
  const v = S.cur?.[0] || 'home';
  if (v === 'home') home(); else if (v === 'bots') bots(true); else if (v === 'activity') activity(true);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
go('home');
setInterval(tick, 15000);

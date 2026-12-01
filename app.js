// Plan B app: polls JSON under d/{DATA_PATH}/ every 15 s. DATA_PATH comes once via #d= and stays in localStorage.
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => /^https:\/\/fomo\.family\//.test(u || '') ? u : '#';
  // Data lives in ONE secret GitHub gist; its id (the secret) arrives once as #d=<gist id> and stays in localStorage.
  const GIST_USER = 'enzo20071302-sketch';
  const h = location.hash.match(/[#&]d=([a-f0-9]{20,40})/);
  if (h) { localStorage.setItem('dp', h[1]); history.replaceState(null, '', location.pathname + location.search); }
  const DP = localStorage.getItem('dp');
  const base = DP ? `https://gist.githubusercontent.com/${GIST_USER}/${DP}/raw/` : null;
  const S = { tab: 'home', range: 'LIVE', data: {}, lastOk: null, fails: 0, prevBal: null };
  const money = v => v == null ? '–' : (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const k = v => v == null ? '–' : v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + Math.round(v);
  const tm = ts => ts ? new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '';
  const price = p => p == null ? '–' : p >= 1 ? '$' + p.toFixed(4) : '$' + p.toPrecision(4);

  async function get(name) {
    const r = await fetch(base + name.replace('coin/', 'coin_').replace('audit/', 'audit_') + '?t=' + Date.now(), { cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(r.status); return r.json();
  }
  let retryIn = 30;
  async function poll() {
    if (!base) { showErr('No data link. Open the app once with its #d= link.'); render(); return; }
    try {
      const [state, chart, activity, agents, account] = await Promise.all(['state.json', 'chart.json', 'activity.json', 'agents.json', 'account.json'].map(get));
      S.data = { state, chart, activity, agents, account }; S.lastOk = new Date(); S.fails = 0;
      const age = (Date.now() - Date.parse(state.updatedAt)) / 1000;
      if (age > 240) showErr(`Desk offline · retrying in 30s · last update ${tm(state.updatedAt)}`); else $('#err').classList.add('hidden');
    } catch (e) { S.fails++; retryIn = 30; tickErr(); }
    render();
  }
  function showErr(t) { const e = $('#err'); e.textContent = t; e.classList.remove('hidden'); }
  function tickErr() {
    if (!S.fails) return;
    showErr(`Desk offline · retrying in ${retryIn}s · last update ${S.lastOk ? tm(S.lastOk) : 'never'}`);
    if (retryIn-- > 0) setTimeout(tickErr, 1000);
  }

  // ---------- odometer ----------
  function odometer(v) {
    const s = money(v);
    return `<div class="big" aria-label="${esc(s)}">` + [...s].map((ch, i) => /\d/.test(ch)
      ? `<span class="digit" data-i="${i}"><span style="transform:translateY(-${ch}em)">${'0123456789'.split('').join('<br>')}</span></span>`
      : `<span>${esc(ch)}</span>`).join('') + `</div>`;
  }

  // ---------- screens ----------
  const skel = (hh, n = 1) => Array(n).fill(`<div class="skel" style="height:${hh}px;margin:12px 0"></div>`).join('');
  function home() {
    const st = S.data.state, ch = S.data.chart, act = S.data.activity;
    const nav = `<div class="nav"><button class="avatar" data-go="account">E</button><span class="brand">Grok Bot ›</span>
      <input class="search" id="q" placeholder="Name, symbol or mint" autocomplete="off"><button class="bell" aria-label="Alerts">🔔${st && st.unread ? '<i class="dot"></i>' : ''}</button></div>`;
    if (!st) return nav + skel(80) + skel(220) + skel(300);
    const pct = st.todayPct || 0;
    let html = nav + `<div class="bal">${odometer(st.balance)}${st.mode === 'PAPER' ? '<span class="pill paper">PAPER</span>' : ''}</div>
      <div class="sub"><span class="${pct >= 0 ? 'up' : 'down'}">${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% today</span>
      <span class="pill mult">${(st.multiplier || 1).toFixed(2)}×</span></div>
      <canvas class="chart" id="line"></canvas>
      <div class="ranges">${['LIVE', '1H', '4H', '1D', '1W', 'ALL'].map(r => `<button data-range="${r}" class="${r === S.range ? 'on' : ''}">${r}</button>`).join('')}</div>
      <h2>Agents · ${Object.values(st.paused).filter(p => !p).length} running</h2><div class="carousel">${cards(st)}</div>
      <h2>Activity <small data-go="activity">See all</small></h2>${rows((act.rows || []).slice(0, 5))}`;
    return html;
  }
  function cards(st) {
    const a = st.agents, la = a.auditor.last, an = a.analyst.last, ex = a.executor;
    const strip = (la && la.layers || Array.from({ length: 8 }, (_, i) => ({ n: i + 1 }))).map(l =>
      `<div class="strip ${l.pass === true ? 'ok' : l.pass === false ? 'bad' : 'off'}">${l.n}</div>`).join('');
    const feed = a.scanner.feed.length ? a.scanner.feed.map(f => f.verdict === 'kill'
      ? `<div class="row kill"><span class="n">${esc(f.name || f.mint.slice(0, 6))}</span><span class="r">${esc(f.reason)}</span></div>`
      : `<div class="row"><span class="n">${esc(f.name)} · liq ${k(f.liq)}</span><span style="color:var(--cyan)">→ auditor</span></div>`).join('')
      : `<div class="k">Listening for graduations</div>`;
    const audLine = !la ? 'No coin taken apart yet' : la.passed ? `${la.layersChecked}/${la.layersChecked} → Executor` : esc(la.reason);
    return `
    <div class="card" style="color:var(--cyan)"><div class="hd"><span>Scanner</span><span>${a.scanner.waiting} waiting</span></div>
      <div class="num" style="color:#fff">${a.scanner.pools} pools</div><div class="feed">${feed}</div></div>
    <div class="card"><div class="hd"><span>Auditor</span><span>${a.auditor.rejected} rejected</span></div>
      <div class="num">${a.auditor.takenApart} taken apart</div><div class="strips">${strip}</div>
      <div class="k">${la ? esc(la.name) + ' · ' : ''}${audLine}</div><div class="k" style="margin-top:auto">Layer 8 disabled (no getProgramAccounts RPC)</div></div>
    <div class="card"><div class="hd"><span style="color:var(--yellow)">Analyst · rules</span><span>${a.analyst.scored} scored</span></div>
      <div class="num">Scoring</div><canvas class="ring" id="ring"></canvas>
      <div class="k" style="text-align:center">${an ? esc(an.name) + (an.passed ? ' · pass' : ' · ' + esc(an.failed[0])) : 'Nothing scored yet'}</div></div>
    <div class="card"><div class="hd"><span style="color:var(--green)">Executor</span><span>${ex.stackPct}% of stack</span></div>
      <div class="num">${ex.trades} trades</div><div class="k">${ex.last ? money(ex.last.size_usd) + ' · ' + ex.last.stack_pct + '% of stack' : 'next ticket ' + money(ex.nextSize)}</div>
      <div class="bar"><i id="exbar" style="width:${ex.last ? 100 : 0}%"></i></div><div class="k" style="margin-top:8px">${ex.last ? '✓ Filled' : 'Waiting for a signal'}</div></div>
    <div class="card"><div class="hd"><span style="color:var(--pink)">Risk</span><span>${a.risk.guarding} open</span></div>
      <div class="num">${a.risk.guarding ? 'Guarding' : 'Idle'}</div><div class="k">${a.risk.lastExit ? (a.risk.lastExit === 'trail' ? 'Trailed out' : a.risk.lastExit === 'stop' ? 'Stopped' : 'Last exit: ' + esc(a.risk.lastExit)) : 'No exit yet'}</div>
      <div class="pills"><span class="tp r">stop -${a.risk.stopPct}%</span><span class="tp g">trail ${a.risk.trailPct}%</span></div></div>`;
  }
  const ICON = { bought: '↗', sold: '$', stopped: '↓', rejected: '✕' };
  function rows(list) {
    if (!list.length) return `<div class="list"><div class="empty">Nothing yet tonight</div></div>`;
    return `<div class="list">` + list.map(r => `<a class="item" data-${r.kind === 'rejected' ? 'audit' : 'coin'}="${esc(r.mint)}">
      <div class="ic ${esc(r.kind)}">${ICON[r.kind] || '•'}</div><div class="tx"><div class="t">${esc(r.title)}</div><div class="s">${esc(r.subtitle)}</div></div>
      <div class="v ${r.kind === 'sold' ? 'up' : r.kind === 'stopped' ? 'down' : ''}">${esc(r.value)}</div></a>`).join('') + `</div>`;
  }
  function agentsTab() {
    const ag = S.data.agents;
    if (!ag) return `<div class="title">Agents</div>` + skel(220, 3);
    const names = { scanner: 'Scanner', auditor: 'Auditor', analyst: 'Analyst (rules)', executor: 'Executor', risk: 'Risk' };
    return `<div class="title">Agents</div><div class="note">Pause and resume: write "pause Scanner" to Grok Bot in the app chat. This view is read-only (plan B).</div>` +
      Object.entries(names).map(([key, label]) => {
        const a = ag[key];
        return `<div class="acard"><div class="top"><span class="sdot ${a.paused ? 'p' : ''}"></span><b>${label}</b>
        <span class="k" style="color:var(--t2)">${a.today} today</span><span class="sw ${a.paused ? 'off' : ''} ${a.locked ? 'lock' : ''}" title="read-only"></span></div>
        <div style="margin-top:10px">${a.decisions.length ? a.decisions.map(d => `<div class="dec ${esc(d.verdict)}"><span class="tm">${tm(d.ts)}</span>
        <a href="${safeUrl(d.link)}" target="_blank" rel="noopener">${esc(d.name || (d.mint || '').slice(0, 8))}</a><span class="rs">${esc(d.verdict)}${d.reason ? ' · ' + esc(d.reason) : ''}</span></div>`).join('')
            : '<div class="empty">No decisions yet</div>'}</div></div>`;
      }).join('');
  }
  function activityTab() {
    const act = S.data.activity;
    return `<div class="title">Activity</div>` + (act ? rows(act.rows || []) : skel(60, 6));
  }
  function accountTab() {
    const a = S.data.account;
    if (!a) return `<div class="title">Account</div>` + skel(200, 2);
    return `<div class="title">Account</div>
      <div class="acard"><div class="row2"><span class="l">Mode</span><span>${a.mode === 'PAPER' ? '<span class="pill paper" style="margin:0">PAPER</span>' : 'LIVE'}</span></div>
      <div class="row2"><span class="l">Stack</span><span>${money(a.stack)}</span></div>
      <div class="row2"><span class="l">Your FOMO profile</span><a href="${safeUrl(a.profileUrl)}" target="_blank" rel="noopener">@${esc(a.fomoHandle)} ›</a></div>
      <div class="row2"><span class="l">Invite a friend</span><button id="invite" style="color:var(--blue);min-height:44px">Share ›</button></div>
      <div class="row2"><span class="l">Alerts</span><span>${esc(a.notifier)}</span></div>
      <div class="row2"><span class="l">Web push</span><span class="k" style="color:var(--t2)">off · plan B</span></div></div>
      <div class="note">${esc(a.commandsNote)} ${esc(a.webPushNote)}</div>` +
      Object.entries(a.settings).map(([g, list]) => `<h2>${esc(g[0].toUpperCase() + g.slice(1))}</h2><div class="acard">` + list.map(s => {
        const num = typeof s.value === 'number' && s.min != null;
        return `<div class="set"><div class="h"><span>${esc(s.name)}</span><b>${esc(s.value)}</b></div>${num ? `<input type="range" min="${s.min}" max="${s.max}" step="any" value="${s.value}" disabled>` : ''}</div>`;
      }).join('') + `</div>`).join('');
  }

  // ---------- overlays ----------
  async function openCoin(mint) {
    const o = $('#overlay'); o.classList.remove('hidden');
    o.innerHTML = `<button class="back" data-close>‹ Back</button>` + skel(60) + skel(240) + skel(120);
    let c; try { c = await get(`coin/${mint}.json`); } catch (e) { o.innerHTML = `<button class="back" data-close>‹ Back</button><div class="err">Desk offline · this coin has no data file yet</div>`; return; }
    const pos = c.position && ['open', 'exiting'].includes(c.position.status) ? c.position : null;
    const age = c.migratedAt ? Math.round((Date.now() - Date.parse(c.migratedAt)) / 3600000) + 'h old' : '';
    const since = pos && c.price ? (100 * (c.price / pos.entry_price - 1)) : null;
    const layers = c.audit && c.audit.layers.filter(l => l.pass !== null);
    o.innerHTML = `<button class="back" data-close>‹ Back</button>
      <div style="display:flex;align-items:center;gap:8px"><div class="title" style="margin:6px 0">${esc(c.name || mint.slice(0, 6))}</div>
      ${S.data.state && S.data.state.mode === 'PAPER' ? '<span class="pill paper" style="margin:0">PAPER</span>' : ''}</div>
      <div class="sub" style="margin-top:0">${esc(c.symbol || '')} · Solana · ${age} ${layers && layers.length ? `<span class="chip">${layers.filter(l => l.pass).length}/${layers.length}</span>` : ''}</div>
      <div class="big" style="font-size:44px">${price(c.price)}</div>
      ${since != null ? `<div class="${since >= 0 ? 'up' : 'down'}" style="margin-top:6px">${since >= 0 ? '▲' : '▼'} ${Math.abs(since).toFixed(2)}% since entry</div>` : ''}
      <canvas class="chart" id="candles" style="height:240px"></canvas>
      <div class="stats"><div class="stat"><div class="l">Market cap</div><div class="v">${k(c.marketCap)}</div></div>
      <div class="stat"><div class="l">Liquidity</div><div class="v">${k(c.liquidity)}</div></div>
      <div class="stat"><div class="l">24h volume</div><div class="v">${k(c.volume24h)}</div></div>
      <div class="stat"><div class="l">Holders</div><div class="v">n/a</div></div></div>
      ${pos ? `<h2>Your position · ${money(pos.size_usd)} in · Executor</h2><div class="acard">
        <div class="row2"><span class="l">Stop line</span><span class="down">${price(c.exitLines.stop)} · -${pos.stop_pct}%</span></div>
        <div class="row2"><span class="l">Trail line</span><span>${c.exitLines.trail ? price(c.exitLines.trail) : 'not active yet'}</span></div>
        <div class="row2"><span class="l">Timeout</span><span>${tm(c.exitLines.timeoutAt)}</span></div></div>` : ''}
      <a class="btn" href="${safeUrl(c.link)}" target="_blank" rel="noopener">${pos ? 'Sell on FOMO' : 'Buy on FOMO'}</a>`;
    requestAnimationFrame(() => Charts.candles($('#candles'), c.candles || [], c.exitLines && c.exitLines.current));
  }
  async function openAudit(mint) {
    const o = $('#overlay'); o.classList.remove('hidden');
    o.innerHTML = `<button class="back" data-close>‹ Back</button>` + skel(300);
    let a; try { a = await get(`audit/${mint}.json`); } catch (e) { o.innerHTML = `<button class="back" data-close>‹ Back</button><div class="empty">No coin taken apart yet</div>`; return; }
    const red = a.layers.find(l => l.pass === false), checked = a.layers.filter(l => l.pass !== null).length;
    o.innerHTML = `<button class="back" data-close>‹ Back</button><div class="title">${esc(a.name)}</div>
      <div class="discs">${a.layers.map(l => `<div class="disc" data-n="${l.n}">${l.n} · ${esc(l.name)}</div>`).join('')}</div>
      <div>${a.layers.map(l => `<div class="lrow"><span>${l.n} ${esc(l.name)}</span><span class="lv ${l.pass === true ? 'ok' : l.pass === false ? 'bad' : 'na'}">${esc(l.value)}</span></div>`).join('')}</div>
      <h2 style="margin-top:16px">${red ? 'Rejected · ' + esc(red.value) : `Cleared · ${checked}/${checked} parts`}</h2>
      <div class="note">${red ? `Grok Bot won't buy ${esc(a.name)}` : a.sentSize ? 'Sent to Executor · ' + money(a.sentSize) : 'Sent to Analyst'}</div>
      <div class="row2"><span>Take apart before buying</span><span class="sw ${a.enabled ? '' : 'off'}" title="read-only"></span></div>
      <a class="btn" href="${safeUrl(a.link)}" target="_blank" rel="noopener">Open on FOMO</a>`;
    // beam: 350 ms per layer, then 150 ms to its result. Only results the server sent.
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const discs = [...o.querySelectorAll('.disc')];
    discs.forEach((d, i) => {
      const l = a.layers[i], fin = () => { d.classList.remove('beam'); if (l.pass === true) d.classList.add('ok'); if (l.pass === false) d.classList.add('bad'); };
      if (reduce) return fin();
      setTimeout(() => d.classList.add('beam'), i * 350); setTimeout(fin, i * 350 + 500);
    });
  }

  // ---------- render ----------
  function render() {
    const m = $('#screen');
    m.innerHTML = { home, agents: agentsTab, activity: activityTab, account: accountTab }[S.tab]();
    document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
    if (S.tab === 'home' && S.data.state) {
      const ch = S.data.chart;
      Charts.line($('#line'), ch.ranges[S.range] || [], ch.start, ch.marks.map(x => ({ ...x, label: x.kind === 'stopped' ? `-${S.data.state.agents.risk.stopPct}% · ${x.label}` : x.label })));
      const an = S.data.state.agents.analyst.last; Charts.ring($('#ring'), an ? an.score : null, 70);
    }
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab],[data-go],[data-range],[data-coin],[data-audit],[data-close],#invite');
    if (!t) return;
    if (t.dataset.tab || t.dataset.go) { S.tab = t.dataset.tab || t.dataset.go; render(); scrollTo(0, 0); }
    else if (t.dataset.range) { S.range = t.dataset.range; render(); }
    else if (t.dataset.coin) openCoin(t.dataset.coin);
    else if (t.dataset.audit) openAudit(t.dataset.audit);
    else if (t.hasAttribute('data-close')) $('#overlay').classList.add('hidden');
    else if (t.id === 'invite') {
      const url = S.data.account.signupUrl;
      if (navigator.share) navigator.share({ url }).catch(() => { });
      else navigator.clipboard.writeText(url).then(() => { t.textContent = 'Link copied'; });
    }
  });
  document.addEventListener('keydown', e => {
    if (e.target.id !== 'q' || e.key !== 'Enter') return;
    const q = e.target.value.trim().toLowerCase(); if (!q) return;
    const hit = (S.data.activity.rows || []).find(r => r.mint.toLowerCase() === q || (r.title || '').toLowerCase().includes(q));
    if (hit) openCoin(hit.mint);
  });
  const p = new URLSearchParams(location.search);
  if (p.get('tab')) S.tab = p.get('tab');
  render(); poll().then(() => { if (p.get('coin')) openCoin(p.get('coin')); if (p.get('audit')) openAudit(p.get('audit')); });
  setInterval(poll, 30000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();

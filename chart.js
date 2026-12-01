// Hand-drawn canvas charts (no library). devicePixelRatio aware.
const Charts = (() => {
  function setup(cv) {
    const dpr = window.devicePixelRatio || 1, r = cv.getBoundingClientRect();
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g, w: r.width, h: r.height };
  }
  function line(cv, pts, start, marks, opts = {}) {
    const { g, w, h } = setup(cv);
    const top = 34, bot = h - 8;
    g.clearRect(0, 0, w, h);
    const vals = pts.map(p => p[1]).concat(start != null ? [start] : []);
    if (!pts.length) {
      const y = (top + bot) / 2;
      g.strokeStyle = 'rgba(235,235,245,.3)'; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      g.setLineDash([]); g.fillStyle = 'rgba(235,235,245,.6)'; g.font = '15px -apple-system,system-ui'; g.textAlign = 'center';
      g.fillText(opts.emptyText || 'Waiting for the first trade', w / 2, y - 12); return;
    }
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
    const t0 = Date.parse(pts[0][0]), t1 = Date.parse(pts[pts.length - 1][0]) || t0 + 1;
    const X = t => pts.length < 2 ? w : (t - t0) / Math.max(1, t1 - t0) * w;
    const Y = v => bot - (v - lo) / (hi - lo) * (bot - top);
    if (start != null) {
      g.strokeStyle = 'rgba(235,235,245,.3)'; g.setLineDash([4, 5]); g.beginPath();
      g.moveTo(0, Y(start)); g.lineTo(w, Y(start)); g.stroke(); g.setLineDash([]);
    }
    const grad = g.createLinearGradient(0, top, 0, bot);
    grad.addColorStop(0, 'rgba(0,211,90,.28)'); grad.addColorStop(1, 'rgba(0,211,90,0)');
    g.beginPath(); pts.forEach((p, i) => { const x = X(Date.parse(p[0])), y = Y(p[1]); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.lineTo(X(Date.parse(pts[pts.length - 1][0])), bot); g.lineTo(X(t0), bot); g.closePath(); g.fillStyle = grad; g.fill();
    g.beginPath(); pts.forEach((p, i) => { const x = X(Date.parse(p[0])), y = Y(p[1]); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.strokeStyle = '#00d35a'; g.lineWidth = 2; g.stroke();
    // marks: never overlap, a later mark moves up a row
    const rows = []; g.font = '600 11px -apple-system,system-ui'; g.textAlign = 'left';
    (marks || []).filter(m => Date.parse(m.ts) >= t0).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts)).forEach(m => {
      const col = m.kind === 'bought' ? '#0a84ff' : m.kind === 'sold' ? '#00d35a' : '#ff453a';
      const tw = g.measureText(m.label).width + 12; let x = Math.min(Math.max(0, X(Date.parse(m.ts)) - tw / 2), w - tw);
      let row = 0; while ((rows[row] || -1e9) > x) row++; rows[row] = x + tw + 4;
      const y = 2 + row * 18; if (y > top + 30) return;
      g.fillStyle = col + '33'; g.beginPath(); g.roundRect ? g.roundRect(x, y, tw, 16, 8) : g.rect(x, y, tw, 16); g.fill();
      g.fillStyle = col; g.fillText(m.label, x + 6, y + 12);
    });
  }
  function candles(cv, cs, exitLine) {
    const { g, w, h } = setup(cv);
    g.clearRect(0, 0, w, h);
    const ph = h * 0.75, vh = h * 0.2;
    if (!cs.length) { g.fillStyle = 'rgba(235,235,245,.6)'; g.font = '14px -apple-system'; g.textAlign = 'center'; g.fillText('No prices yet', w / 2, h / 2); return; }
    let lo = Math.min(...cs.map(c => c.l)), hi = Math.max(...cs.map(c => c.h));
    if (exitLine) { lo = Math.min(lo, exitLine); hi = Math.max(hi, exitLine); }
    if (hi - lo < 1e-15) { hi *= 1.01; lo *= 0.99; }
    const Y = v => 8 + (hi - v) / (hi - lo) * (ph - 16), bw = Math.max(2, w / Math.max(cs.length, 20) * 0.7), step = w / Math.max(cs.length, 20);
    const vmax = Math.max(1, ...cs.map(c => c.v));
    cs.forEach((c, i) => {
      const x = i * step + step / 2, col = c.c >= c.o ? '#00d35a' : '#ff453a';
      g.strokeStyle = col; g.beginPath(); g.moveTo(x, Y(c.h)); g.lineTo(x, Y(c.l)); g.stroke();
      g.fillStyle = col; g.fillRect(x - bw / 2, Math.min(Y(c.o), Y(c.c)), bw, Math.max(1, Math.abs(Y(c.o) - Y(c.c))));
      g.globalAlpha = .45; const vhh = c.v / vmax * vh; g.fillRect(x - bw / 2, h - vhh, bw, vhh); g.globalAlpha = 1;
    });
    if (exitLine) {
      g.globalAlpha = 1; g.lineWidth = 1.5; g.strokeStyle = '#ff9f0a'; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(0, Y(exitLine)); g.lineTo(w, Y(exitLine)); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ff9f0a'; g.font = '600 11px -apple-system,system-ui,sans-serif'; g.textAlign = 'right'; g.fillText('Risk trailing stop', w - 4, Y(exitLine) - 5);
    }
  }
  function ring(cv, score, threshold) {
    const { g, w, h } = setup(cv); const r = Math.min(w, h) / 2 - 8, cx = w / 2, cy = h / 2;
    g.clearRect(0, 0, w, h); g.lineWidth = 10; g.lineCap = 'round';
    g.strokeStyle = '#2c2c2e'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    if (score != null) {
      g.strokeStyle = score >= threshold ? '#00d35a' : '#ffd60a';
      g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * score / 100); g.stroke();
    }
    g.fillStyle = '#fff'; g.font = '600 34px -apple-system,system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(score == null ? '–' : score, cx, cy);
  }
  return { line, candles, ring };
})();

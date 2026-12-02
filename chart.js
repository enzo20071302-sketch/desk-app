// Hand-drawn canvas charts (no library). devicePixelRatio aware.
const Chart = {
  fit(cv, h) {
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 340;
    cv.style.height = h + 'px'; cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return [g, w, h];
  },
  line(cv, pts, start, marks) {
    const [g, w, h] = this.fit(cv, 220);
    g.clearRect(0, 0, w, h);
    const ys = pts.map(p => p.value).filter(v => v != null);
    if (!ys.length) {
      g.setLineDash([4, 4]); g.strokeStyle = 'rgba(235,235,245,.3)'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
      g.setLineDash([]); g.fillStyle = 'rgba(235,235,245,.6)'; g.font = '15px -apple-system'; g.textAlign = 'center';
      g.fillText('Waiting for the first trade', w / 2, h / 2 - 12); return;
    }
    const lo = Math.min(...ys, start ?? ys[0]), hi = Math.max(...ys, start ?? ys[0]), pad = (hi - lo) * .15 || 1;
    const t0 = pts[0].ts, t1 = pts[pts.length - 1].ts || t0 + 1;
    const X = t => (t1 === t0 ? w : (t - t0) / (t1 - t0) * w), Y = v => h - 24 - (v - lo + pad) / (hi - lo + 2 * pad) * (h - 48);
    if (start != null) { g.setLineDash([4, 4]); g.strokeStyle = 'rgba(235,235,245,.3)'; g.beginPath(); g.moveTo(0, Y(start)); g.lineTo(w, Y(start)); g.stroke(); g.setLineDash([]); }
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, 'rgba(0,211,90,.28)'); grd.addColorStop(1, 'rgba(0,211,90,0)');
    g.beginPath(); pts.forEach((p, i) => { if (p.value == null) return; i ? g.lineTo(X(p.ts), Y(p.value)) : g.moveTo(X(p.ts), Y(p.value)); });
    g.strokeStyle = '#00d35a'; g.lineWidth = 2; g.stroke();
    g.lineTo(X(t1), h); g.lineTo(X(t0), h); g.closePath(); g.fillStyle = grd; g.fill();
    const rows = [];
    (marks || []).forEach(m => {
      if (m.ts < t0) return;
      const x = X(m.ts), txt = m.kind === 'bought' ? m.title : m.value, col = m.kind === 'bought' ? '#0a84ff' : (m.kind === 'stopped' ? '#ff453a' : '#00d35a');
      g.font = '600 11px -apple-system'; const tw = g.measureText(txt).width + 10;
      let r = 0; while (rows[r] && rows[r] > x - tw / 2) r++; rows[r] = x + tw / 2;
      const y = 4 + r * 18; g.fillStyle = col; g.beginPath(); g.roundRect(Math.max(0, x - tw / 2), y, tw, 16, 8); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(txt, Math.max(tw / 2, x), y + 12);
    });
  },
  candles(cv, cs, lines) {
    const [g, w, h] = this.fit(cv, 240);
    g.clearRect(0, 0, w, h);
    if (!cs.length) { g.fillStyle = 'rgba(235,235,245,.6)'; g.font = '15px -apple-system'; g.textAlign = 'center'; g.fillText('No prices yet', w / 2, h / 2); return; }
    const vals = cs.flatMap(c => [c.h, c.l]).concat((lines || []).map(l => l.v).filter(Boolean));
    const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * .1 || hi * .05 || 1;
    const Y = v => 10 + (hi + pad - v) / (hi - lo + 2 * pad) * (h - 60), bw = Math.max(2, w / cs.length * .7);
    const vmax = Math.max(...cs.map(c => c.v || 0)) || 1;
    cs.forEach((c, i) => {
      const x = (i + .5) * w / cs.length, col = c.c >= c.o ? '#00d35a' : '#ff453a';
      g.strokeStyle = col; g.beginPath(); g.moveTo(x, Y(c.h)); g.lineTo(x, Y(c.l)); g.stroke();
      g.fillStyle = col; g.fillRect(x - bw / 2, Math.min(Y(c.o), Y(c.c)), bw, Math.max(1, Math.abs(Y(c.o) - Y(c.c))));
      g.globalAlpha = .35; const vh = (c.v || 0) / vmax * 40; g.fillRect(x - bw / 2, h - vh, bw, vh); g.globalAlpha = 1;
    });
    (lines || []).forEach(l => { if (!l.v) return; g.setLineDash([5, 4]); g.strokeStyle = l.c; g.beginPath(); g.moveTo(0, Y(l.v)); g.lineTo(w, Y(l.v)); g.stroke(); g.setLineDash([]);
      g.fillStyle = l.c; g.font = '600 11px -apple-system'; g.textAlign = 'left'; g.fillText(l.t, 4, Y(l.v) - 4); });
  },
  ring(cv, score) {
    const [g, w, h] = this.fit(cv, 64), r = 26, cx = w / 2, cy = h / 2;
    g.lineWidth = 6; g.strokeStyle = '#2c2c2e'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
    if (score == null) return;
    g.strokeStyle = score >= 70 ? '#00d35a' : '#ffd60a'; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + score / 100 * 2 * Math.PI); g.stroke();
    g.fillStyle = '#fff'; g.font = '600 17px -apple-system'; g.textAlign = 'center'; g.fillText(score, cx, cy + 6);
  }
};

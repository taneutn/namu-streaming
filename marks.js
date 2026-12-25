/* 터치 아이콘과 그림: 잠깐 나타났다가 사라짐 */
(() => {
const ICONS = ['❤️', '😂', '😮', '😭', '👍', '👏', 'aim'], LIFE = 2200, life = s => s.e === 'aim' ? 3200 : LIFE, num = v => typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
window.Marks = class {
  constructor(cv, rect, light = false) { this.cv = cv; this.rect = rect; this.light = light; this.pic = new Map(); this.dirty = null; this.lastLine = 0; this.st = []; this.ln = new Map(); this.on = false; }
  static icons = ICONS;
  static clean(m) { // 상대가 보낸 값은 확인하고 사용
    if (!m || m.t !== 'mark') return null;
    if (m.k === 's') return ICONS.includes(m.e) ? { t: 'mark', k: 's', e: m.e, x: num(m.x), y: num(m.y) } : null;
    if (m.k === 'd' && Array.isArray(m.p)) return { t: 'mark', k: 'd', i: String(m.i).slice(0, 24), p: m.p.slice(0, 64).filter(Array.isArray).map(q => [num(q[0]), num(q[1])]) };
    return null;
  }
  add(m) {
    const now = performance.now();
    if (m.k === 's') { this.st.push({ ...m, at: now, r: (Math.random() - .5) * .35 }); const max = this.light ? 5 : 12; if (this.st.length > max) this.st.splice(0, this.st.length - max); }
    else { let l = this.ln.get(m.i); if (!l) { if (this.ln.size > 20) return; this.ln.set(m.i, l = []); } for (const [x, y] of m.p) l.push([x, y, now]); if (l.length > 1500) l.splice(0, l.length - 1500); }
    if (m.k === 'd') this.lastLine = now;
    if (!this.on) { this.on = true; requestAnimationFrame(() => this.draw()); } else if (this.light && m.k === 's') { clearTimeout(this.tm); this.tm = setTimeout(() => this.draw(), 0); } else if (this.light) this.next();
  }
  emoji(e, z) { // 이모지는 한 번만 그려 두고 재사용
    const k = e + Math.round(z), old = this.pic.get(k); if (old) return old; if (this.pic.size > 24) this.pic.clear();
    const c = document.createElement('canvas'), n = c.width = c.height = Math.ceil(z * 1.6), g = c.getContext('2d'); g.font = `${Math.round(z)}px "Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(e, n / 2, n / 2); this.pic.set(k, c); return c;
  }
  aim(g, X, Y, z, t) { // 조준점: 정확히 누른 자리가 한가운데
    const R = z * (t < .12 ? 1.5 - t * 6 : .78), arms = (col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(X, Y, R * .62, 0, 7); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(X + a * R * .34, Y + b * R * .34); g.lineTo(X + a * R, Y + b * R); } g.stroke(); };
    g.lineCap = 'round'; arms('#fff', z * .2); arms('#ff2f74', z * .1); g.fillStyle = '#fff'; g.beginPath(); g.arc(X, Y, z * .12, 0, 7); g.fill(); g.fillStyle = '#ff2f74'; g.beginPath(); g.arc(X, Y, z * .07, 0, 7); g.fill();
  }
  next() { // 공유하는 PC에서는 꼭 필요한 순간에만 다시 그림: 나타날 때, 흐려질 때, 사라질 때
    if (!this.light) return void requestAnimationFrame(() => this.draw());
    const now = performance.now(); let w = this.ln.size ? (now - this.lastLine < 200 ? 60 : 250) : 1e9; for (const s of this.st) { const a = now - s.at, L = life(s); w = Math.min(w, a < L * .75 ? L * .75 - a : L - a); }
    clearTimeout(this.tm); this.tm = setTimeout(() => this.draw(), Math.max(16, w + 4));
  }
  draw() {
    const c = this.cv, d = this.light ? 1 : Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d), g = c.getContext('2d'), now = performance.now(); this.drawn = (this.drawn || 0) + 1; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this.dirty = null; }
    if (this.dirty) g.clearRect(...this.dirty); const B = [1e9, 1e9, -1e9, -1e9], grow = (x, y, q) => { B[0] = Math.min(B[0], x - q); B[1] = Math.min(B[1], y - q); B[2] = Math.max(B[2], x + q); B[3] = Math.max(B[3], y + q); }; // 바뀐 부분만 지움
    g.save(); g.scale(d, d); const r = this.rect(), u = Math.max(5, Math.min(r.w, r.h) / 110); g.lineCap = g.lineJoin = 'round';
    for (const [k, l] of this.ln) { while (l.length && now - l[0][2] > LIFE) l.shift(); if (!l.length) { this.ln.delete(k); continue; } for (const q of l) grow(r.x + q[0] * r.w, r.y + q[1] * r.h, u * 2);
      for (const [wd, col] of [[u * 1.75, '#fff'], [u, '#ff6f9f']]) for (let i = 1; i < l.length; i++) { const a = 1 - (now - l[i][2]) / LIFE; g.globalAlpha = Math.min(1, a * 2.2); g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); g.moveTo(r.x + l[i - 1][0] * r.w, r.y + l[i - 1][1] * r.h); g.lineTo(r.x + l[i][0] * r.w, r.y + l[i][1] * r.h); g.stroke(); } }
    this.st = this.st.filter(s => now - s.at < life(s));
    for (const s of this.st) { const t = (now - s.at) / life(s), z = Math.max(38, Math.min(r.w, r.h) / 8), X = r.x + s.x * r.w, Y = r.y + s.y * r.h, still = this.light; grow(X, Y, z * 1.8); g.globalAlpha = still ? (t >= .75 ? .45 : 1) : t > .7 ? (1 - t) / .3 : 1;
      if (s.e === 'aim') { this.aim(g, X, Y, z * .8, still ? 1 : t); continue; }
      const pop = still ? 1 : t < .1 ? t * 12 : t < .17 ? 1.2 - (t - .1) * 2.9 : 1; if (!still) { g.save(); g.globalAlpha = (1 - t) * .8; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(X, Y, z * (.45 + t * .9), 0, 7); g.stroke(); g.restore(); }
      g.save(); g.translate(X, Y - (still ? 0 : t * z * .55)); g.rotate(s.r); g.scale(pop, pop); const im = this.emoji(s.e, z * d), q = im.width / d; g.drawImage(im, -q / 2, -q / 2, q, q); g.restore(); }
    g.restore(); this.dirty = B[2] > B[0] ? [Math.floor(B[0] * d) - 2, Math.floor(B[1] * d) - 2, Math.ceil((B[2] - B[0]) * d) + 4, Math.ceil((B[3] - B[1]) * d) + 4] : null;
    if (this.st.length || this.ln.size) this.next(); else this.on = false;
  }
};
})();

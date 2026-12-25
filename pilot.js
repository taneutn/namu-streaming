/* 화면 공유 자동 화질: 1초마다 실제로 들어오는 프레임, 압축 속도, 인터넷을 보고 크기·프레임·용량·압축 방식을 정함 (화면과 상관없는 계산만) */
(() => {
const TIER = { still: { h: 1600, fps: 30, bpp: .3, per: 10, deg: 'res' }, film: { h: 1600, fps: 36, bpp: .2, per: 24, deg: 'res' }, mid: { h: 1440, fps: 40, bpp: .15, per: 30, deg: 'bal' }, fast: { h: 1080, fps: 60, bpp: .13, per: 60, deg: 'fps' } };
const CUT = [1, .8, .667, .5], clamp = (a, b, x) => Math.max(a, Math.min(b, x)), avg = a => a.reduce((x, y) => x + y, 0) / a.length, DAY = 864e5;
class Pilot {
  // o: send 보내는 쪽이 잘하는 압축 [], mem 이 상대와 기억한 것 {ok, bad:{}, can}
  constructor(o = {}) { this.mode = 'mid'; this.caps = []; this.n = 0; this.cpu = this.net = 0; this.cpuBad = this.netBad = this.good = this.netGood = 0; this.cpuAt = this.upAt = -99; this.cpuWait = 40; this.hi = false; this.hiOk = 0; this.hiNo = -999; this.safe = 1; this.can = 0; this.probe = 0; this.probeAt = 0; this.rtt0 = 0;
    this.send = o.send || []; this.mem = { ...(o.mem || {}) }; this.mem.bad = { ...(this.mem.bad || {}) }; this.view = null; this.vq = null; this.vqN = -99; this.try_ = null; this.codec = 'h264'; this.begin = false; }
  seen(q) { this.vq = q; this.vqN = this.n; }
  pickCodec() { const d = (this.view && this.view.c) || []; return this.send.filter(c => d.includes(c) && !(this.mem.bad[c] > Date.now() - 14 * DAY)); } // send는 좋은 순서
  first() { if (!this.begin) { this.begin = true; const ok = this.pickCodec(), c = this.mem.ok; const pick = c && ok.includes(c) ? c : ok[0]; if (pick && pick !== 'h264') { this.codec = pick; this.try_ = { c: pick, at: this.n }; } } return this.codec; } // 호환되면 AV1부터 (지난번에 잘 된 게 있으면 그것부터)
  tier(cap) { // 들어오는 프레임으로 무엇을 보고 있는지. 빠르게 올리고 천천히 내림
    const C = this.caps; C.push(cap); if (C.length > 8) C.shift(); const L = k => C.slice(-k), all = (k, f) => C.length >= k && L(k).every(f), m = this.mode, w = L(3), a = avg(w); let to = m;
    const film = C.length >= 3 && a >= 22.3 && a <= 25.8 && w.every(x => x >= 20.5 && x <= 27.5);
    if (m === 'film') { if (all(3, x => x >= 31)) to = avg(L(3)) >= 42 ? 'fast' : 'mid'; else if (all(5, x => x < 8)) to = 'still'; else if (all(5, x => x > 27.5 || x < 20.5) && avg(L(5)) >= 8) to = 'mid'; }
    else if (m !== 'fast' && all(2, x => x >= 42)) to = 'fast';
    else if (m === 'fast') { if (all(6, x => x < 38)) to = film ? 'film' : avg(L(4)) < 8 ? 'still' : 'mid'; }
    else if (film) to = 'film'; else if (m === 'mid') { if (all(4, x => x < 8)) to = 'still'; } else if (all(2, x => x >= 10)) to = 'mid';
    if (to !== m) { this.mode = to; this.hi = false; this.hiOk = 0; this.cpuBad = this.netBad = 0; if (to !== 'fast') this.cpu = Math.max(0, this.cpu - 1); } }
  step(s) { // s: {cap, enc, why, est, tx(bps), loss, rtt, hot, low, call, w, h, codec, fixed, paused}
    this.n++; const C = s.cap || 0, hot = s.hot || 0; if (!s.paused) this.tier(C); const T = TIER[this.mode], fx = s.fixed, big = Math.max(s.w, s.h) || 1920, small = Math.min(s.w, s.h) || 1080;
    if (s.rtt) this.rtt0 = this.rtt0 ? Math.min(this.rtt0 * 1.01, s.rtt) : s.rtt; if (s.est) this.can = Math.max(this.can * .995, s.est);
    const settle = this.n - this.cpuAt < 4 || this.n < 4, full = Math.min(C, this.fps || T.fps), behind = C > 14 && s.enc > 0 && s.enc < full * .78 && s.why !== 'bandwidth';
    if (!fx && !s.paused) {
      /* 압축이 못 따라가면 크기를 줄여 프레임을 지킴 */
      this.cpuBad = !settle && (behind || s.why === 'cpu') ? this.cpuBad + 1 : 0; this.good = !settle && !behind && s.why !== 'cpu' ? this.good + 1 : 0;
      if (this.cpuBad >= 3) { if (this.hi) { this.hi = false; this.hiNo = this.n; } else if (this.cpu < 3) { this.cpu++; if (this.n - this.upAt < 25) this.cpuWait = Math.min(600, this.cpuWait * 2); } this.cpuAt = this.n; this.cpuBad = this.good = 0; }
      else if (this.cpu && this.good >= this.cpuWait && !hot) { this.cpu--; this.upAt = this.cpuAt = this.n; this.good = 0; }
      /* 빠른 화면: 여유가 있으면 1440p 60까지 */
      if (this.mode === 'fast' && !this.cpu && !this.net && !hot && !s.low && this.n - this.hiNo > 300) { this.hiOk = C >= 42 && s.enc >= full * .92 && (!s.est || s.est > 24e6) ? this.hiOk + 1 : 0; if (!this.hi && this.hiOk >= 10) { this.hi = true; this.cpuAt = this.n; } } else if (hot || s.low || this.net) this.hi = false;
      /* 인터넷: 필요한 용량에 많이 못 미치면 한 단계씩 줄이고, 좋아지면 되돌림 */
      const need = this.want || 12e6, lim = T.deg === 'res' ? .28 : .45; this.netBad = s.est && s.est < need * lim && (s.why === 'bandwidth' || s.tx > s.est * .7) ? this.netBad + 1 : 0; if (this.netBad >= 3) { if (this.net < 3) this.net++; this.netBad = this.netGood = 0; } this.netGood = this.net && s.est && s.est > need / (CUT[this.net] ** 2) * CUT[this.net - 1] ** 2 * (lim + .15) ? this.netGood + 1 : 0; if (this.netGood >= 8) { this.net--; this.netGood = 0; }
    }
    if (s.call && ((s.loss || 0) > .03 || (s.rtt && s.rtt > this.rtt0 + .15))) this.safe = Math.max(.25, this.safe * .75); else this.safe = Math.min(1, this.safe * 1.06); // 통화 중에는 화면이 먼저 양보
    /* 상대 화면보다 크게 보내지 않음 */
    const v = this.view, kv = v && v.w ? Math.min(1, Math.max(v.w, v.h) / big, Math.min(v.w, v.h) / small) : 1; let h = this.mode === 'fast' && this.hi ? 1440 : T.h, fps = T.fps; if (hot >= 2) { h = Math.min(h, 1080); fps = Math.min(fps, 36); } else if (s.low && this.mode !== 'film') h = Math.min(h, 1080);
    let k = fx ? Math.min(1, fx.h / small, fx.h * 16 / 9 / big) : Math.min(1, kv, h / small, h * 16 / 9 / big) * Math.min(CUT[this.cpu], CUT[this.net]); if (this.k && k !== this.k && Math.abs(k / this.k - 1) < .03 && this.src === big + small) k = this.k; this.src = big + small; this.k = k; this.fps = fps = fx ? fx.fps : fps;
    const px = big * small * k * k; this.want = fx ? fx.br : clamp(px * Math.min(T.per, fps) * T.bpp, 3e6, 32e6); let br = this.want * this.safe;
    if (!fx && !s.call && this.mode !== 'still' && s.est && this.n - this.probeAt > 30 && s.est > br * .9 && !(s.loss > .02)) { this.probeAt = this.n; this.probe = 3; } if (this.probe > 0) { this.probe--; if (!fx && !s.call) br *= 1.5; } // 가끔 잠깐 더 보내 보며 여유를 확인
    this.codecStep(s, C); return this.out = { k, fps, br: Math.round(br), deg: fx ? 'res' : T.deg, codec: this.codec, mode: fx ? 'fixed' : this.mode, p: Math.round(small * k), can: this.can, tx: s.tx || 0, cap: C }; }
  codecStep(s, C) { // AV1 → 불안정하면 H265 → 그래도 불안정하면 H264
    const t = this.try_, now = this.codec, lim = Math.min(C, this.fps || 60); if (s.paused) { if (t) t.at++; return; }
    if (t) {
      const age = this.n - t.at, fresh = this.n - this.vqN <= 3 && this.vq, real = s.codec === t.c, ok = real && !s.sw && s.enc >= lim * .75 && !!fresh && this.vq.fps >= Math.min(s.enc, lim) * .65;
      if (age < 4) return;
      if (!real) t.n = (t.n || 0) + 1; else if (fresh) { if (ok) t.y = (t.y || 0) + 1; else t.n = (t.n || 0) + 1; }
      if ((t.n || 0) >= 3 || (age > 8 && !real)) {
        this.mem.bad[t.c] = Date.now(); if (this.mem.ok === t.c) delete this.mem.ok; this.dirty = true; this.cpuAt = this.n; this.try_ = null;
        const nxt = this.pickCodec()[0];
        if (nxt) { this.codec = nxt; this.try_ = { c: nxt, at: this.n }; this.wait = this.n; } else { this.codec = 'h264'; this.wait = this.n + 8; }
      } else if ((t.y || 0) >= 5) { this.mem.ok = t.c; this.try_ = null; this.dirty = true; }
      return;
    }
    if (now !== 'h264') {
      this.worse = C > 14 && s.enc < lim * .55 && s.why !== 'bandwidth' && this.cpu >= 2 ? (this.worse || 0) + 1 : 0;
      if (this.worse > 5) {
        this.mem.bad[now] = Date.now(); delete this.mem.ok; this.worse = 0; this.dirty = true; this.cpuAt = this.n;
        const nxt = this.pickCodec()[0];
        if (nxt) { this.codec = nxt; this.try_ = { c: nxt, at: this.n }; this.wait = this.n; } else { this.codec = 'h264'; this.wait = this.n + 8; }
      }
      return;
    }
    if (this.n < 2 || this.n < (this.wait || 0) || !C || this.n - this.vqN > 3 || this.cpu || this.netBad) return;
    const c = this.pickCodec()[0]; if (c) { this.codec = c; this.try_ = { c, at: this.n }; this.cpuAt = this.n; }
  }
}
window.Pilot = Pilot;
})();

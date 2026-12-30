/* 효과음: 고른 악기로 미리 만들어 두고 재생. 기본은 기기에 설정된 소리를 그대로 따라감 */
(() => {
const SR = 44100, KINDS = ['one', 'bell', 'wood', 'drop', 'keys', 'wide'], LEVEL = { ring: .3, msg: .16, in: .14, back: .1, bye: .16, on: .05, off: .045 };
const T1 = { ring: [[659.3, 0, 1.1], [987.8, .2, 1.1], [880, .4, 1.1], [1318.5, .6, 1.2], [1174.7, 1, 1.1], [987.8, 1.2, 1.4]], back: [[587.3, 0, .9, .15], [880, .16, 1, .11]], in: [[784, 0, .6], [1174.7, .11, 1]], bye: [[880, 0, .5], [587.3, .13, 1]], msg: [[1174.7, 0, .4, .17], [1568, .08, .9, .17]], on: [[784, 0, .32, .12], [1174.7, .075, .5, .1]], off: [[987.8, 0, .28, .12], [659.3, .07, .45, .1]] };
const T2 = { ring: [[523.3, 0], [784, .15], [1046.5, .3], [880, .6], [1174.7, .75], [784, 1.05], [1046.5, 1.2], [1318.5, 1.5]].map(x => [...x, 1.2]), back: [[659.3, 0, .9, .14], [784, .18, 1, .14]], in: [[784, 0, .6], [1046.5, .09, .6], [1568, .18, 1, .16]], bye: [[1046.5, 0, .5], [784, .1, .5], [523.3, .2, 1]], msg: [[1046.5, 0, .5, .19], [1568, .09, 1, .17]], on: [[659.3, 0, .28, .13], [880, .07, .42, .11]], off: [[880, 0, .24, .12], [587.3, .07, .4, .1]] };
const T3 = { ring: [[587.3, 0], [880, .22], [987.8, .44], [1318.5, .82], [1174.7, 1.04], [880, 1.42], [987.8, 1.64], [740, 2]].map(x => [...x, 1.2]), back: [[587.3, 0, .9, .15], [880, .26, 1.1, .14]], in: [[740, 0, .7], [1108.7, .12, 1.2]], bye: [[987.8, 0, .6], [659.3, .14, 1.2]], msg: [[1174.7, 0, .6, .19], [1760, .1, 1, .13]], on: [[740, 0, .3, .12], [1108.7, .075, .42, .1]], off: [[987.8, 0, .26, .11], [659.3, .07, .4, .1]] };
const TUNE = { bell: T1, wood: T2, drop: T2, keys: T3, wide: T3 }, LEN = { ring: 3.6, msg: 1.9, in: 2, back: 2.4, bye: 2, on: .9, off: .9 };
/* One UI 느낌: 직접 지은 멜로디와 소리(삼성 소리 아님). [음, 시작, 세기] */
const ONE = { ring: { len: 6, pad: [[174.6, 0, 2.8], [261.6, 0, 2.8], [130.8, 2.7, 3], [196, 2.7, 3]], n: [[523.3, 0], [880, .3], [784, .6], [1174.7, 1.05], [1046.5, 1.5, .8], [659.3, 2.7], [784, 3], [1318.5, 3.3], [1174.7, 3.75], [784, 4.2, .8]] }, msg: { len: 2.2, n: [[784, 0, .9], [1174.7, .14, 1]] }, in: { len: 2.2, n: [[659.3, 0, .8], [784, .11, .9], [1174.7, .22, 1]] }, bye: { len: 2.2, n: [[1046.5, 0, .9], [659.3, .15, 1]] }, back: { len: 2.6, n: [[523.3, 0, .9], [784, .24, 1]] }, on: { len: .9, k: .3, n: [[784, 0], [1174.7, .075, .9]] }, off: { len: .9, k: .3, n: [[1046.5, 0], [659.3, .075, .9]] } };
async function renderOne(what) {
  const x = ONE[what], k = x.k || 1, a = new OfflineAudioContext(2, SR * x.len | 0, SR), m = a.createGain(), c = a.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 2.5; m.connect(c); c.connect(a.destination);
  const rv = a.createConvolver(), n = SR * 2.6 * k | 0, b = a.createBuffer(2, n, SR); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; for (let q = 0; q < 2; q++) { const d = b.getChannelData(q); let y = 0; for (let i = 0; i < n; i++) { y += ((rnd() * 2 - 1) - y) * .3; d[i] = y * Math.pow(1 - i / n, 3) * Math.min(1, i / 700); } } rv.buffer = b; const wet = a.createGain(); wet.gain.value = .55; rv.connect(wet); wet.connect(m);
  const dl = a.createDelay(1), dg = a.createGain(); dl.delayTime.value = .3; dg.gain.value = k < 1 ? 0 : .22; dl.connect(dg); dg.connect(rv); dg.connect(m);
  const v = (f, t, d, g, at, pan, ty) => { const o = a.createOscillator(), e = a.createGain(), p = a.createStereoPanner(), s = .02 + t; o.type = ty || 'sine'; o.frequency.value = f; p.pan.value = pan; e.gain.setValueAtTime(0, s); e.gain.linearRampToValueAtTime(g, s + at); e.gain.exponentialRampToValueAtTime(.0001, s + d); o.connect(e); e.connect(p); p.connect(m); p.connect(rv); p.connect(dl); o.start(s); o.stop(s + d + .05); };
  x.n.forEach(([f, t, g = 1], j) => { const p = j % 2 ? .3 : -.3; g *= .2; v(f, t, 1.7 * k, g, .012, p); v(f * 1.004, t, 1.9 * k, g * .4, .03, -p, 'triangle'); v(f * 3, t, .18, g * .12, .002, p); v(f / 2, t, k, g * .45, .012, 0); });
  for (const [f, t, d] of x.pad || []) { v(f, t, d, .05, .5, -.4); v(f * 1.005, t, d, .05, .6, .4); v(f * 2, t, d, .018, .7, 0); }
  const r = await a.startRendering(), F = SR * Math.min(.25, x.len / 5) | 0; for (let q = 0; q < 2; q++) { const d = r.getChannelData(q); for (let i = 0; i < F; i++) d[d.length - 1 - i] *= i / F; } return r;
}
async function render(kind, what) {
  if (kind === 'one') return renderOne(what);
  const a = new OfflineAudioContext(2, Math.round(SR * LEN[what]), SR), out = a.createGain(), soft = kind === 'keys' || kind === 'wide'; let rev;
  { const c = a.createDynamicsCompressor(); c.threshold.value = soft ? -16 : -14; c.ratio.value = 3; if (soft) { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500; out.connect(lp); lp.connect(c); } else out.connect(c); c.connect(a.destination); }
  if (kind === 'bell') { rev = a.createGain(); rev.gain.value = .2; for (const [t, g] of [[.089, .34], [.137, .3], [.211, .26]]) { const d = a.createDelay(1), f = a.createGain(), l = a.createBiquadFilter(); d.delayTime.value = t; f.gain.value = g; l.type = 'lowpass'; l.frequency.value = 1800; rev.connect(d); d.connect(l); l.connect(f); f.connect(d); l.connect(out); } }
  else { rev = a.createConvolver(); const n = SR * (soft ? 2.2 : 1.6) | 0, b = a.createBuffer(2, n, SR); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let y = 0; for (let i = 0; i < n; i++) { y += ((Math.random() * 2 - 1) - y) * (soft ? .22 : .35); d[i] = y * Math.pow(1 - i / n, soft ? 2.6 : 3.2) * (soft ? Math.min(1, i / 900) : 1); } } rev.buffer = b; const w = a.createGain(); w.gain.value = soft ? .65 : .5; rev.connect(w); w.connect(out); }
  const hook = (e, w) => { if (!w) return; const r = a.createGain(); r.gain.value = w; e.connect(r); r.connect(rev); };
  const o = (ty, f, t, d, g, at, w, fr, gl) => { const x = a.createOscillator(), e = a.createGain(), s = .02 + t; x.type = ty; x.frequency.setValueAtTime(fr || f, s); if (fr) x.frequency.exponentialRampToValueAtTime(f, s + gl); e.gain.setValueAtTime(0, s); e.gain.linearRampToValueAtTime(g, s + at); e.gain.exponentialRampToValueAtTime(.0001, s + d); x.connect(e); e.connect(out); hook(e, w); x.start(s); x.stop(s + d + .05); };
  const p = (f, t, d, g, at, w, pan) => { const x = a.createOscillator(), e = a.createGain(), q = a.createStereoPanner(), s = .02 + t; x.frequency.value = f; q.pan.value = pan; e.gain.setValueAtTime(0, s); e.gain.setTargetAtTime(g, s, at / 2.5); e.gain.setTargetAtTime(0, s + at * 1.6, d / 4); x.connect(e); e.connect(q); q.connect(out); hook(q, w); x.start(s); };
  const fm = (f, t, d, g, pan, w) => { const c = a.createOscillator(), m = a.createOscillator(), mg = a.createGain(), e = a.createGain(), q = a.createStereoPanner(), s = .02 + t; c.frequency.value = f; m.frequency.value = f * 2; mg.gain.setValueAtTime(f * .9, s); mg.gain.setTargetAtTime(f * .08, s, .09); m.connect(mg); mg.connect(c.frequency); q.pan.value = pan; e.gain.setValueAtTime(0, s); e.gain.setTargetAtTime(g, s, .006); e.gain.setTargetAtTime(0, s + .03, d / 3.6); c.connect(e); e.connect(q); q.connect(out); hook(q, w); c.start(s); m.start(s); };
  const K = { bell: (f, t, d, g) => { f *= .84; o('sine', f, t, d, g, .008, 1); o('triangle', f * 1.003, t, d * .8, g * .4, .014, 1); o('sine', f / 2, t, d, g * .7, .014, 1); o('sine', f * 2, t, d * .4, g * .16, .005, 1); },
    wood: (f, t, d, g) => { o('sine', f, t, d * .55, g * 1.2, .003, .5); o('sine', f / 2, t, d * .4, g * .55, .006, .2); o('sine', f * 3.95, t, .09, g * .35, .001, .4); o('triangle', f * 2, t, .14, g * .2, .002, .3); },
    drop: (f, t, d, g) => { o('sine', f, t, d * .5, g * 1.2, .004, .7, f * .62, .05); o('sine', f / 2, t, d * .35, g * .5, .006, .2, f * .36, .06); o('sine', f * 2, t + .012, .16, g * .22, .003, .6); },
    keys: (f, t, d, g, q) => { fm(f, t, d, g * .95, q, .45); p(f / 2, t, d * .8, g * .5, .02, .15, 0); },
    wide: (f, t, d, g, q) => { p(f, t, d * 1.2, g * .8, .03, 1, q); p(f * 1.006, t, d * 1.3, g * .45, .05, 1, -q); p(f * 3, t + .03, d * .5, g * .06, .03, 1, -q); p(f / 2, t, d, g * .5, .04, .3, 0); } }[kind];
  TUNE[kind][what].forEach(([f, t, d, g], j) => K(f, t, d, g || .2, j % 2 ? .35 : -.35)); const b = await a.startRendering(), fade = SR * .12 | 0; for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade; } return b;
}
const peak = b => { let m = 0; for (let k = 0; k < b.numberOfChannels; k++) for (const x of b.getChannelData(k)) m = Math.max(m, Math.abs(x)); return m || 1; };
/* 내 소리 파일: 이 기기에만 저장(서버로도 상대에게도 안 감). 긴 노래는 앞 40초만 쓰고 끝을 줄임 */
const OWN = { max: 12e6, sec: 40, db: () => new Promise((ok, no) => { const r = indexedDB.open('namu-snd', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }),
  async run(mode, f) { const d = await OWN.db(); try { return await new Promise((ok, no) => { const x = d.transaction('f', mode), r = f(x.objectStore('f')); x.oncomplete = () => ok(r.result); x.onerror = x.onabort = () => no(x.error); }); } finally { d.close(); } },
  get: k => OWN.run('readonly', s => s.get(k)), put: (k, v) => OWN.run('readwrite', s => s.put(v, k)) };
const cut = b => { const n = Math.min(b.length, OWN.sec * b.sampleRate | 0); if (n === b.length) return b; const o = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length: n, sampleRate: b.sampleRate }), f = b.sampleRate * 1.5 | 0; for (let k = 0; k < b.numberOfChannels; k++) { const d = b.getChannelData(k).slice(0, n); for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f; o.copyToChannel(d, k); } return o; };
class Sound {
  // h: ctx(), cfg() {ring, msg, fx}, host, droid
  constructor(h) { this.h = h; this.made = new Map(); this.sys = new Map(); this.n = 0; }
  make(kind, what) { const k = kind + what; if (!this.made.has(k)) this.made.set(k, render(kind, what).then(b => ({ b, g: LEVEL[what] / peak(b), every: what !== 'ring' ? 2.9 : kind === 'one' ? ONE.ring.len : LEN.ring }))); return this.made.get(k); }
  async system(what) { // 윈도우에 설정된 소리를 그 자리에서 읽어서 재생
    const r = await this.h.host.sysSound(what); if (!r) return null; if (r.off) return { off: true }; if (this.sys.has(r.path)) return this.sys.get(r.path); const b = await this.h.ctx().decodeAudioData(new Uint8Array(r.data).slice().buffer), x = { b, g: LEVEL[what] / peak(b), every: b.duration + (b.duration < 2.5 ? 1.2 : .2) }; this.sys.set(r.path, x); return x; }
  async own(what, file) { // file이 있으면 읽어 보고 저장, 없으면 저장된 것
    if (file) { if (!file.size || file.size > OWN.max) throw new Error('size'); const data = await file.arrayBuffer(), b = cut(await this.h.ctx().decodeAudioData(data.slice(0))); if (!(b.duration > .05) || peak(b) === 1 && !b.getChannelData(0).some(x => x)) throw new Error('empty'); await OWN.put(what, { name: String(file.name || '').slice(0, 80), data }); this.sys.set('own' + what, this.fit(what, b)); return; }
    const k = 'own' + what; if (!this.sys.has(k)) { const r = await OWN.get(what); if (!r) return null; this.sys.set(k, this.fit(what, cut(await this.h.ctx().decodeAudioData(r.data.slice(0))))); } return this.sys.get(k); }
  fit(what, b) { return { b, g: LEVEL[what] / peak(b), every: b.duration + (b.duration < 2.5 ? 1.2 : .2) }; }
  ownName(what) { return OWN.get(what).then(r => r ? r.name : ''); }
  stop() { this.n++; clearInterval(this.t); clearTimeout(this.pt); this.t = null; if (this.out) { try { this.out.gain.setTargetAtTime(0, this.h.ctx().currentTime, .04); } catch {} this.out = null; } if (this.rung && this.h.droid) { this.h.droid.soundOff(); this.rung = false; } }
  async play(what, test) { // test: 설정에서 골라 듣기
    this.stop(); const n = this.n, c = this.h.cfg(), D = this.h.droid, use = what === 'ring' ? c.ring : what === 'msg' ? c.msg : c.fx; if (use === 'off') return;
    if (D && D.sound && (what === 'ring' || what === 'msg')) { D.sound(what, use, what === 'ring'); this.rung = what === 'ring' || !!test; if (test) this.pt = setTimeout(() => this.stop(), what === 'ring' ? 5000 : 3000); return; } // 안드로이드: 벨 소리 크기, 무음, 방해 금지를 그대로 따름
    if (D && D.hushed && !test && D.hushed()) return;
    try { let x = null; if (use === 'own') x = await this.own(what).catch(e => { console.warn('own sound', e.message); return null; }); if (use === 'sys' && this.h.host && this.h.host.sysSound) x = await this.system(what).catch(e => { console.warn('system sound', e.message); return null; }); if (x && x.off) return; if (!x) x = await this.make(KINDS.includes(use) ? use : 'wide', what); if (n !== this.n) return;
      const a = this.h.ctx(), g = this.out = a.createGain(); g.gain.value = x.g; g.connect(a.destination); const go = () => { const s = a.createBufferSource(); s.buffer = x.b; s.connect(g); s.start(); }; go(); if (!test && (what === 'ring' || what === 'back')) this.t = setInterval(go, x.every * 1000); if (test && x.b.duration > 5) this.pt = setTimeout(() => this.stop(), 5000); } catch (e) { console.warn('sound', e.message); }
  }
  async ui(what) { // 버튼·카메라·화면공유 작은 소리: 재생 중인 벨/연결음은 건드리지 않음
    const c = this.h.cfg(), use = c.fx; if (use === 'off') return;
    const D = this.h.droid; if (D && D.hushed && D.hushed()) return;
    try {
      const kind = KINDS.includes(use) ? use : 'wide', x = await this.make(kind, what), a = this.h.ctx(); if (a.state !== 'running') a.resume().catch(() => {});
      const s = a.createBufferSource(), g = a.createGain(); g.gain.value = x.g; s.buffer = x.b; s.connect(g); g.connect(a.destination); s.start();
    } catch (e) { console.warn('ui sound', e.message); }
  }
}
Object.assign(Sound, { render, KINDS, peak }); window.Sound = Sound;
})();

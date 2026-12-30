/* 통화 기록 보내기: 처음에는 통화한 상대에게(*peer), 설정에서 한 사람으로 바꾸거나 끔. 숫자와 정해진 단어만 있고 대화, 소리, 장치 이름은 없음.
   통화 중에는 모아 두기만 하고, 끝난 뒤 둘 다 켜져 있을 때 친구 연결로 조금씩 보냄. 받은 PC가 저장했다고 답해야 지움 */
class LogSend {
  // h: load, save, peer() 지금 통화하는 친구, lines(to) 닿는 기기들, busy() 통화 중인지, store(l, lines) PC에 저장(없으면 받지 않음), ver
  constructor(h) { this.h = h; this.max = h.max || 3000; this.buf = h.load('lgb', []); if (!Array.isArray(this.buf)) this.buf = []; this.buf = this.buf.filter(x => Array.isArray(x) && x.length === 2); /* [받을 사람, 줄] */ this.n = Date.now() % 1e9; this.w = null; this.at = 0; this.turn = 0; setInterval(() => this.tick(), 3000); }
  get to() { return this.h.load('lgto', '*peer'); }
  set(to) { this.h.save('lgto', to); this.w = null; this.buf = []; this.keep(); }
  keep() { clearTimeout(this.t); this.t = 0; (this.h.put || this.h.save)('lgb', this.buf); }
  later(ms) { if (!this.t) this.t = setTimeout(() => this.keep(), ms); } // 기록이 길면 저장이 무거워서(안드로이드는 화면이 멈춤) 모아서 한 번에
  put(x) {
    const who = this.to === '*peer' ? this.h.peer() : this.to; if (!who) return; const d = new Date(), z = n => String(n).padStart(2, '0'), s = `${z(d.getMonth() + 1)}${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())} `;
    if (Date.now() - this.at > 60000) this.buf.push([who, s + '== call ' + this.h.ver]); this.at = Date.now(); this.buf.push([who, s + String(x).replace(/[\r\n]/g, ' ').slice(0, 400)]);
    if (this.buf.length > this.max) this.buf.splice(0, this.buf.length - this.max); this.later(60000); }
  tick() {
    if (!this.to || !this.buf.length || this.h.busy()) return; if (this.w && Date.now() - this.w.at < 12000) return; let to = '', L = []; for (const k of new Set(this.buf.map(x => x[0]))) { L = this.h.lines(k).filter(l => l.up); if (L.length) { to = k; break; } } if (!to) return; if (this.w) this.turn++; // 답이 없으면 그 사람의 다른 기기로
    const l = L[this.turn % L.length], x = this.buf.filter(x => x[0] === to).slice(0, 40); this.w = { n: ++this.n, x, at: Date.now(), id: l.dev.id }; l.send({ t: 'lg', n: this.n, x: x.map(q => q[1]) }); }
  async got(l, m) {
    if (m.k) { const w = this.w; if (w && w.n === m.k && w.id === l.dev.id) { const g = new Set(w.x); this.buf = this.buf.filter(q => !g.has(q)); this.w = null; if (this.buf.length) { this.later(15000); setTimeout(() => this.tick(), 250); } else this.keep(); } return; }
    if (!this.h.store || !Array.isArray(m.x) || !Number.isFinite(m.n)) return; if (await this.h.store(l, m.x.slice(0, 60).map(s => String(s).replace(/[\r\n]/g, ' ').slice(0, 520))).catch(() => false)) l.send({ t: 'lg', k: m.n }); }
}
window.LogSend = LogSend;

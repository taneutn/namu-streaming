/* 뒤에서 쉬는 동안 되풀이 작업을 모두 멈췄다가, 깨면 그대로 이어서 함 */
(() => { const S = window.setInterval.bind(window), C = window.clearInterval.bind(window), L = new Map(); let n = 1e6, on = false;
  window.setInterval = (f, ms, ...a) => { const id = ++n; L.set(id, { f, ms, a, t: S(f, ms, ...a) }); return id; };
  window.clearInterval = id => { const x = L.get(id); if (!x) return C(id); if (x.t !== null) C(x.t); L.delete(id); };
  window.Doze = { get on() { return on; }, set(y) { if (on === y) return; on = y; for (const x of L.values()) { if (y) { C(x.t); x.t = null; } else if (x.t === null) x.t = S(x.f, x.ms, ...x.a); } } }; })();

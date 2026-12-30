/* 공통 슬라이더(ui.css)의 채워진 길이: 끌 때와 코드가 값을 바꿀 때 모두 따라가게. 값과 이벤트는 건드리지 않음 */
const slide = (() => {
  const V = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const fill = e => { const lo = e.min === '' ? 0 : +e.min, hi = e.max === '' ? 100 : +e.max, v = +V.get.call(e); const p = hi > lo ? Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)) : 0; e.style.setProperty('--p', p.toFixed(2)); e.toggleAttribute('data-z', !p); };
  const one = e => { if (e._sl) return; e._sl = true; Object.defineProperty(e, 'value', { configurable: true, enumerable: true, get() { return V.get.call(this); }, set(v) { V.set.call(this, v); fill(this); } }); e.addEventListener('input', () => fill(e)); fill(e); };
  return (d = document) => { const all = r => { if (r.matches && r.matches('input[type=range]')) one(r); if (r.querySelectorAll) for (const e of r.querySelectorAll('input[type=range]')) one(e); }; all(d); new d.defaultView.MutationObserver(L => { for (const m of L) if (m.type === 'attributes') { if (m.target.type === 'range') { one(m.target); fill(m.target); } } else for (const n of m.addedNodes) all(n); }).observe(d.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['min', 'max', 'type'] }); };
})();
slide();

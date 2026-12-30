/* 기기 등록, 자동 연결, 화면 주고받기 */
(() => {
const qs = new URLSearchParams(location.search);
const SERVER = 'https://namu.namu-8d8504.workers.dev,https://namu.tailaafe2d.ts.net'; // 우리 계정 서버로 가는 입구들(같은 서버). 앞의 것부터 쓰고 막히면 다음 것. 비어 있으면 계정 없이 예전 방식 그대로
const WAYS = SERVER.split(',').map(x => x.trim().replace(/\/+$/, '')).filter(Boolean), SRV = WAYS[0] || ''; let way = 0, wayAt = 0;
const hop = from => { if (WAYS.length < 2 || way !== from) return; way = (from + 1) % WAYS.length; wayAt = Date.now(); };
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle', rtcpMuxPolicy: 'require' };
const opts = { config: ICE, debug: 0 };
const ICE_N = ICE.iceServers.length; // 서버가 주는 중계(TURN) 주소는 뒤에 붙임. 같은 객체를 모든 연결이 같이 씀
const setIce = l => { if (!Array.isArray(l)) return; const ok = l.filter(x => x && typeof x.username === 'string' && typeof x.credential === 'string' && [].concat(x.urls).length && [].concat(x.urls).every(u => typeof u === 'string' && /^turns?:/.test(u))).slice(0, 3).map(x => ({ urls: [].concat(x.urls), username: x.username, credential: x.credential })); ICE.iceServers.splice(ICE_N, ICE.iceServers.length - ICE_N, ...ok); if (window.droid && droid.save) try { droid.save('ice', JSON.stringify(ok)); } catch {} }; // 안드로이드 화면 공유(Relay.java)도 같은 중계를 씀
if (false) { const [h, p] = qs.get('ps').split(':'); Object.assign(opts, { host: h, port: +p, path: '/', secure: false }); }
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const load = (k, d) => { // 앱 저장소에도 한 벌 더 보관
  for (const f of [() => localStorage.getItem(k), () => window.droid && droid.load && droid.load(k)]) try { const v = JSON.parse(f() || 'null'); if (v !== null) return v; } catch {}
  return d;
};
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} try { if (window.droid && droid.save) droid.save(k, JSON.stringify(v)); if (window.host && host.flush) host.flush(); } catch {} };

const droid = window.droid; // 태블릿 앱 안에서만 있음
const real = c => { // 앱에서는 가려진 내부 주소를 실제 주소로 바꿔 같은 와이파이에서 바로 이어지게
  if (!droid || !c || !/ \S+\.local /.test(c.candidate || '')) return c; const ip = droid.ip(); return ip ? { ...c, candidate: c.candidate.replace(/ \S+\.local /, ` ${ip} `) } : c;
};
const plain = c => c && c.toJSON ? c.toJSON() : c;
function expose(peer) { // PeerJS가 보내는 주소에도 같은 처리
  if (!droid || !peer.socket) return peer; const send = peer.socket.send.bind(peer.socket);
  peer.socket.send = m => { if (m && m.type === 'CANDIDATE' && m.payload) m = { ...m, payload: { ...m.payload, candidate: real(plain(m.payload.candidate)) } }; send(m); }; return peer;
}

const BOOT = hex(4); let TOKEN = load('token', null); if (!TOKEN) save('token', TOKEN = hex(10)); // 같은 표를 쓰면 앱을 껐다 켜도 내 자리를 바로 되찾음

const QUALITY = {
  auto: { h: 1080, fps: 60, br: 12e6 }, '2160p30': { h: 2160, fps: 30, br: 36e6 }, '1440p60': { h: 1440, fps: 60, br: 26e6 },
  '1440p30': { h: 1440, fps: 30, br: 18e6 }, '1080p60': { h: 1080, fps: 60, br: 16e6 }, '1080p30': { h: 1080, fps: 30, br: 12e6 }, '720p30': { h: 720, fps: 30, br: 4e6 }
};
const LOWER = { '2160p30': '1440p30', '1440p60': '1080p60', '1440p30': '1080p30', '1080p60': '1080p30', '1080p30': '720p30' };

function tuneSdp(sdp, start = 6000) { // 스테레오 고음질 소리, 시작부터 선명한 화면
  let kind = '', opus = '';
  const lines = sdp.split('\r\n');
  for (const l of lines) { const m = /^a=rtpmap:(\d+) opus\//i.exec(l); if (m) opus = m[1]; }
  return lines.map(l => {
    if (l.startsWith('m=')) kind = l.slice(2, 7);
    if (kind === 'audio' && opus && l.startsWith(`a=fmtp:${opus} `) && !/stereo=1/.test(l)) return l + ';stereo=1;sprop-stereo=1;maxaveragebitrate=256000';
    if (kind === 'video' && l.startsWith('a=fmtp:') && !/apt=|x-google-start/.test(l)) return l + `;x-google-start-bitrate=${start}`;
    return l;
  }).join('\r\n');
}

const GID = /^gachi-[0-9a-f]{24}$/, KEY = /^[0-9a-f]{64}$/, tidy = x => String(x || '').trim().slice(0, 30), same = (a, b) => !!a && !!b && a.normalize('NFKC').trim().toLowerCase() === b.normalize('NFKC').trim().toLowerCase();
class Link { // 등록된 기기 하나와의 연결
  constructor(net, dev, conn) {
    Object.assign(this, { net, dev, conn, nonce: hex(16), ok: false, seen: Date.now(), making: false, pend: [], chain: Promise.resolve() });
    this.polite = net.id < dev.id;
    conn.on('data', m => { this.seen = Date.now(); this.chain = this.chain.then(() => this.recv(m)).catch(e => console.warn('link', e)); });
    conn.on('close', () => this.close()); conn.on('error', () => this.close());
    this.send({ t: 'hello', nonce: this.nonce, boot: BOOT });
    this.timer = setTimeout(() => { if (!this.ok) this.close(); }, 10000);
  }
  send(m) { try { this.conn.send(m); } catch {} }
  macs(who, a, b) { const f = k => sha256.hmac(k, `${who}|${a}|${b}`); return { mac: this.dev.key ? f(this.dev.key) : '', ms: this.net.rooms.map(f) }; } // 둘만의 열쇠(예전 등록) 또는 우리 열쇠
  trust(m) { const w = this.macs(this.dev.id, this.nonce, this.peerNonce); return !!(w.mac && m.mac === w.mac) || (Array.isArray(m.ms) && m.ms.slice(0, 12).some(x => w.ms.includes(x))); }
  async recv(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') { this.peerNonce = String(m.nonce); this.peerBoot = m.boot; return this.send({ t: 'auth', ...this.macs(this.net.id, this.peerNonce, this.nonce) }); }
    if (m.t === 'auth') {
      if (this.ok || !this.peerNonce) return;
      if (!this.trust(m)) return this.close(); if (this.dev.temp) { const d = this.net.devices.find(x => x.id === this.dev.id); if (d) this.dev = d; else { delete this.dev.temp; this.net.devices.push(this.dev); this.net.keep(); } }
      this.ok = true; clearTimeout(this.timer); this.openMedia(); this.send({ t: 'name', ...this.net.self() }); if (!this.net.acc) this.send(this.net.room()); return this.net.linked(this);
    }
    if (!this.ok) return;
    if (m.t === 'room') return this.net.acc ? undefined : this.net.merge(m, this);
    if (m.t === 'bye') return this.net.acc ? undefined : this.net.reset();
    if ((m.t === 'vc' || m.t === 'cm') && !this.net.fresh(m)) return; // 서버로 먼저 받은 신호
    if (['act', 'cast', 'take', 'view', 'vc', 'ty', 'pf', 'vw', 'vq', 'qi', 'cm', 'gm', 'lg'].includes(m.t)) return this.net.emit(m.t, this, m);
    if (m.t === 'zz') { if (m.s === 'can') this.zz = true; else if (m.s === 'sleep') this.net.sleepers.set(this.dev.id, Date.now()); return; } // 상대가 배터리를 아끼려고 쉼
    if (m.t === 'mark') return this.net.emit('mark', this, m);
    if (m.t === 'ctl' || m.t === 'in') return this.net.emit(m.t, this, m);
    if (m.t === 'ask') return this.net.emit('ask', this, String(m.k));
    if (m.t === 'pause') { if (this.remote) { this.remote.paused = !!m.on; this.net.emit('remote', this); } return; }
    if (m.t === 'name') { this.cam = +m.cam || this.cam || 0; const d = this.dev, n = tidy(m.name), w = tidy(m.who); if (n && (n !== d.name || (w && w !== d.who))) { d.name = n; if (w && !(d.at > m.at)) { d.who = w; d.at = +m.at || 0; } this.net.keep(); this.net.emit('change'); } }
    else if (m.t === 'share') { this.remote = m.on ? { name: String(m.name || '') } : null; if (!m.on) { this.stream = null; this.dropNative(); } this.net.emit('remote', this); }
    else if (m.t[0] === 'n') await this.native(m);
    else if (m.t === 'desc') {
      const d = m.d, pc = this.pc, clash = d.type === 'offer' && (this.making || pc.signalingState !== 'stable');
      this.ignore = !this.polite && clash; if (this.ignore) return;
      await pc.setRemoteDescription({ type: d.type, sdp: tuneSdp(d.sdp, this.startKb) });
      for (const c of this.pend.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      if (d.type === 'offer') { this.prefer(); await pc.setLocalDescription(); this.sendDesc(); }
    } else if (m.t === 'ice') {
      if (!this.pc.remoteDescription) this.pend.push(m.c);
      else await this.pc.addIceCandidate(m.c).catch(e => { if (!this.ignore) console.warn('ice', e.message); });
    }
  }
  /* 태블릿 앱이 보내는 화면은 따로 만든 연결로 받는다 */
  async native(m) {
    if (m.t === 'n-answer') { if (droid) droid.answer(m.sid, tuneSdp(m.sdp, this.startKb)); }
    else if (m.t === 'n-ice' && m.to === 's') { if (droid) droid.ice(m.sid, m.c.sdpMid, m.c.sdpMLineIndex, m.c.candidate); }
    else if (m.t === 'n-offer') {
      let n = this.npc;
      if (!n || n.sid !== m.sid) {
        this.dropNative(); n = this.npc = new RTCPeerConnection(ICE); n.sid = m.sid; n.pend = [];
        n.onicecandidate = e => { if (e.candidate) this.send({ t: 'n-ice', to: 's', sid: n.sid, c: real(e.candidate.toJSON()) }); };
        n.ontrack = e => { if (this.npc === n) { this.stream = e.streams[0]; this.net.emit('remote', this); } };
      }
      await n.setRemoteDescription({ type: 'offer', sdp: m.sdp }); for (const c of n.pend.splice(0)) await n.addIceCandidate(c).catch(() => {});
      this.prefer(n, ['av1', 'h265', 'h264'].includes(m.codec) ? m.codec : ''); await n.setLocalDescription(); this.send({ t: 'n-answer', sid: n.sid, sdp: n.localDescription.sdp });
    } else if (m.t === 'n-ice') { const n = this.npc; if (!n || n.sid !== m.sid) return; if (n.remoteDescription) await n.addIceCandidate(m.c).catch(() => {}); else n.pend.push(m.c); }
  }
  dropNative() { if (this.npc) { this.npc.close(); this.npc = null; } }
  shareNative(sid) { this.nat = true; this.send({ t: 'share', on: true, name: '' }); droid.connect(sid); }
  sendDesc() { const d = this.pc.localDescription; this.send({ t: 'desc', d: { type: d.type, sdp: d.sdp } }); }
  prefer(pc = this.pc, want = '') { // 하드웨어 처리가 잘 되는 H.264 우선
    if (!RTCRtpReceiver.getCapabilities) return;
    const rank = c => { if (want && c.mimeType.toLowerCase() === 'video/' + want && want !== 'h264') return -1; const i = ['video/h264', 'video/h265', 'video/vp9', 'video/vp8', 'video/av1'].indexOf(c.mimeType.toLowerCase()); return (i < 0 ? 9 : i) + (/packetization-mode=0/.test(c.sdpFmtpLine || '') ? .5 : 0) + (i ? 0 : /profile-level-id=64/i.test(c.sdpFmtpLine || '') ? 0 : /profile-level-id=4d/i.test(c.sdpFmtpLine || '') ? .1 : .2); }; // 같은 용량이면 High 프로필이 덜 깨짐
    const codecs = RTCRtpReceiver.getCapabilities('video').codecs.slice().sort((a, b) => rank(a) - rank(b));
    for (const t of pc.getTransceivers()) if (t.receiver.track.kind === 'video' && !t.stopped) try { t.setCodecPreferences(codecs); } catch {}
  }
  openMedia() {
    const pc = this.pc = new RTCPeerConnection(ICE);
    pc.onicecandidate = e => { if (e.candidate) this.send({ t: 'ice', c: real(e.candidate.toJSON()) }); };
    pc.onnegotiationneeded = async () => {
      try { this.making = true; this.prefer(); await pc.setLocalDescription(); this.sendDesc(); } catch (e) { console.warn('offer', e); } finally { this.making = false; }
    };
    pc.ontrack = e => { this.stream = e.streams[0] || new MediaStream([e.track]); this.net.emit('remote', this); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { try { pc.setConfiguration(ICE); } catch {} pc.restartIce(); } this.net.emit('change'); };
  }
  share(stream, name) {
    this.unshare(false);
    this.senders = stream.getTracks().map(t => this.pc.addTrack(t, stream));
    this.send({ t: 'share', on: true, name });
  }
  unshare(tell = true) {
    if (this.nat) { this.nat = false; if (tell) this.send({ t: 'share', on: false }); return; }
    if (!this.senders) return;
    for (const s of this.senders) try { this.pc.removeTrack(s); } catch {}
    try { const T = this.pc.getTransceivers().filter(x => !x.stopped); if (T.length > 8) for (const x of T.slice(2)) if (!x.sender.track && !/recv/.test(x.currentDirection || '')) x.stop(); } catch {} // 껐다 켤 때마다 연결 정보가 길어져서, 네 번이 넘으면 안 쓰는 자리를 비움
    this.senders = null; if (tell) this.send({ t: 'share', on: false });
  }
  async hold(on) { // 일시 중단: 화면은 마지막 장면에서 멈추고 데이터도 거의 안 씀
    this.send({ t: 'pause', on }); await this.flow(!on);
  }
  async flow(on, nap = false) { // 상대가 안 보고 있으면 화면과 소리를 보내지 않음
    on = !on; for (const s of this.senders || []) { if (!s.track) continue; if (s.track.kind === 'audio') s.track.enabled = !on; else { const p = s.getParameters(); if (p.encodings && p.encodings.length) { p.encodings[0].active = !on && !nap; await s.setParameters(p).catch(e => console.warn('hold', e.message)); } } }
  }
  async quality(q, auto) {
    const s = (this.senders || []).find(x => x.track && x.track.kind === 'video'); if (!s) return;
    const set = s.track.getSettings(); let w = set.width || 0, h = set.height || 0; // 실제 잡힌 크기 우선
    for (const r of (await s.getStats()).values()) if (r.type === 'media-source' && r.width) { w = r.width; h = r.height; }
    const p = s.getParameters(), big = Math.max(w, h), small = Math.min(w, h);
    if (!p.encodings || !p.encodings.length || this.pc.signalingState !== 'stable') return;
    const scale = Math.max(1, small / q.h, big / (q.h * 16 / 9)), deg = auto ? 'balanced' : 'maintain-resolution', e = p.encodings[0];
    if (e.maxBitrate === q.br && e.maxFramerate === q.fps && Math.abs((e.scaleResolutionDownBy || 1) - scale) < .01 && p.degradationPreference === deg) return;
    Object.assign(e, { maxBitrate: q.br, maxFramerate: q.fps, scaleResolutionDownBy: scale, priority: 'medium', networkPriority: 'medium' });
    p.degradationPreference = deg; await s.setParameters(p).catch(x => console.warn('quality', x.message));
  }
  /* 자동 화질이 정한 대로 바꿈 (PC에서 보낼 때) */
  async steer(o) {
    const s = (this.senders || []).find(x => x.track && x.track.kind === 'video'); if (!s || this.pc.signalingState !== 'stable') return; const p = s.getParameters(), e = p.encodings && p.encodings[0]; if (!e) return; const deg = { res: 'maintain-resolution', fps: 'maintain-framerate', bal: 'balanced' }[o.deg], scale = Math.max(1, 1 / o.k);
    const K = JSON.stringify([o.fps, Math.round(o.br / 2e5), Math.round(scale * 100), deg, o.codec]); if (s.steered === K) return; Object.assign(e, { maxBitrate: o.br, maxFramerate: o.fps, scaleResolutionDownBy: scale, priority: 'medium', networkPriority: 'medium' }); p.degradationPreference = deg;
    const all = (p.codecs || []).filter(c => c.mimeType.toLowerCase() === 'video/' + o.codec), c = all.find(x => /profile-level-id=64/i.test(x.sdpFmtpLine || '')) || all[0]; if (c && (o.codec !== 'h264' || e.codec)) e.codec = { mimeType: c.mimeType, clockRate: c.clockRate, ...(c.sdpFmtpLine ? { sdpFmtpLine: c.sdpFmtpLine } : {}) };
    try { await s.setParameters(p); s.steered = K; } catch (x) { console.warn('steer', x.message); }
  }
  async flight() { // 보내는 쪽 상태: 압축 속도, 막히는 이유, 낼 수 있는 속도
    const o = { enc: 0, why: 'none', codec: '', tx: 0 }; if (!this.pc) return o; const A = [...(await this.pc.getStats()).values()], v = A.find(r => r.type === 'outbound-rtp' && r.kind === 'video' && r.frameWidth) || A.find(r => r.type === 'outbound-rtp' && r.kind === 'video'), by = id => A.find(r => r.id === id);
    const m = A.find(r => r.type === 'media-source' && r.kind === 'video'), c = A.find(r => r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded'), R = v && A.find(r => r.type === 'remote-inbound-rtp' && r.localId === v.id); if (m) { o.src = m.framesPerSecond || 0; o.w = m.width; o.h = m.height; }
    if (v) { const k = by(v.codecId), now = performance.now(), q = this.fl; this.fl = { b: v.bytesSent, at: now }; Object.assign(o, { enc: v.framesPerSecond || 0, why: v.qualityLimitationReason || 'none', codec: k ? k.mimeType.slice(6).toLowerCase() : '', ew: v.frameWidth, eh: v.frameHeight, sw: v.powerEfficientEncoder === false && /libaom|libvpx|openh264|ffmpeg/i.test(v.encoderImplementation || '') }); if (q && v.bytesSent >= q.b) o.tx = (v.bytesSent - q.b) * 8000 / (now - q.at); }
    if (c) { o.est = c.availableOutgoingBitrate; o.rtt = c.currentRoundTripTime; } if (R) o.loss = R.fractionLost || 0; return o;
  }
  async stats() {
    const o = {}; if (!this.pc) return o;
    const all = [...(await this.pc.getStats()).values()]; if (this.npc) all.push(...(await this.npc.getStats()).values());
    for (const r of all) {
      if (r.type === 'inbound-rtp' && r.kind === 'video' && r.frameHeight) o.in = { w: r.frameWidth, h: r.frameHeight, fps: r.framesPerSecond || 0, jb: r.jitterBufferDelay, n: r.jitterBufferEmittedCount, codec: r.codecId, lost: r.packetsLost || 0, got: r.packetsReceived || 0 };
      if (r.type === 'outbound-rtp' && r.kind === 'video') o.out = { w: r.frameWidth, h: r.frameHeight, fps: r.framesPerSecond || 0, why: r.qualityLimitationReason, bytes: r.bytesSent, enc: r.encoderImplementation };
      if (r.type === 'media-source' && r.kind === 'video') o.src = r.framesPerSecond || 0;
      if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') o.rtt = r.currentRoundTripTime;
    }
    return o;
  }
  close() {
    if (this.dead) return; this.dead = true; clearTimeout(this.timer);
    try { this.pc && this.pc.close(); this.dropNative(); } catch {} try { this.conn.close(); } catch {}
    this.net.unlinked(this);
  }
}

class Line { // 통화 신호가 다니는 길. 기기마다 하나뿐이라 직접 연결이 끊기고 다시 이어져도 그대로 씀
  constructor(net, d) { this.net = net; this.id = d.id; this.d = d; }
  get dev() { return this.net.devices.find(x => x.id === this.id) || this.d; }
  get link() { return this.net.links.get(this.id); }
  get cam() { const l = this.link; return (l && l.cam) || 0; }
  get up() { return !!this.link || this.net.present(this.dev); }
  send(m) { const x = { ...m, mid: hex(6) }, l = this.link; if (l) l.send(x); this.net.relay(this.id, x); }
}
class Net {
  constructor() {
    this.id = load('id', null); if (!this.id) { this.id = 'gachi-' + hex(12); save('id', this.id); }
    this.name = load('name', ''); this.devices = load('devices', []); this.who = load('who', ''); this.at = load('at', 0); this.rooms = load('rooms', []); this.gone = load('gone', {}); this.acc = SRV ? load('acc', null) : null; // who: 쓰는 사람, rooms: 우리 기기끼리 나눠 가진 열쇠
    this.links = new Map(); this.pipes = new Map(); this.miss = new Map(); this.tries = new Map(); this.blocked = new Set(); this.h = {}; this.sleepers = new Map(); this.asleep = false; this.back = 0; this.owe = load('owe', []); if (!Array.isArray(this.owe)) this.owe = [];
  }
  line(d) { this.lines = this.lines || new Map(); let x = this.lines.get(d.id); if (!x) this.lines.set(d.id, x = new Line(this, d)); return x; }
  relay(id, x) { const p = this.peer; if (this.mode !== 'own' || !p || !p.open || p.disconnected || !p.socket) return; try { p.socket.send({ type: 'CANDIDATE', dst: id, payload: { nv: x } }); } catch {} } // 서버는 친구 기기끼리만 전달해 줌. 예전 앱은 이 신호를 그냥 무시함
  /* 서버 연결이 정말 살아 있는지: 나에게 보낸 신호가 서버를 돌아오는지 봄. 망이 바뀌면 죽은 연결을 붙들고 있을 때가 있음. 대답이 없으면 서버 연결만 새로 맺음 */
  chk() { const p = this.peer, now = Date.now(); if (!this.acc || this.mode !== 'own' || !p || !p.open || p.disconnected || this.ckT || now < (this.ckAt || 0)) return; const ms = Math.min(15000, 4000 * (1 + (this.ckN || 0))); this.heard = 0; this.relay(this.id, { t: 'echo' });
    this.ckT = setTimeout(() => { this.ckT = 0; if (this.peer !== p || !p.open || p.disconnected) return; if (this.heard) { this.ckN = 0; return; } this.ckN = (this.ckN || 0) + 1; this.ckAt = Date.now() + 5000; console.warn('server link dead'); try { p.disconnect(); } catch {} if (this.asleep) this.again(true); else { this.re = 0; this.tick(); } }, ms); }
  fresh(m) { if (!m.mid) return true; const s = this.mids = this.mids || new Set(); if (s.has(m.mid)) return false; s.add(m.mid); if (s.size > 600) s.delete(s.values().next().value); return true; }
  /* 기기끼리 직접 못 이으면 우리 서버를 거쳐 이음(화면 공유 신호, 그리기, 조작). 영상은 원래대로 WebRTC(필요하면 TURN)로 감. id가 작은 쪽만 시작하고, 예전 앱은 'lk'를 무시해서 10초 뒤 닫힘 */
  pipe(d, sid) {
    const old = this.pipes.get(d.id); if (old) old.end(); const h = {}; let dead = false, n = 0;
    const raw = x => this.relay(d.id, { t: 'lk', s: sid, ...x }), c = { tun: true, sid, rn: 0, on: (e, f) => { h[e] = f; }, open: true,
      send: m => { if (dead) return; const now = Date.now(), q = this.pq = (this.pq || []).filter(x => now - x < 10000); if (q.length > 220 && ['mark', 'ctl', 'in'].includes(m.t)) return; const len = JSON.stringify(m).length; if (len > 110000) return console.warn('pipe big', m.t, len); q.push(now); raw({ n: n++, m }); }, // 서버는 10초에 400개까지만 받음
      got: m => { if (!dead && h.data) h.data(m); }, end: () => { if (dead) return; dead = true; if (this.pipes.get(d.id) === c) this.pipes.delete(d.id); if (h.close) h.close(); }, close: () => { if (dead) return; raw({ x: 1 }); c.end(); } };
    this.pipes.set(d.id, c); return c;
  }
  tunnel(d) { const p = this.peer; if (!this.acc || this.mode !== 'own' || !p || !p.open || p.disconnected || this.links.has(d.id) || this.id > d.id) return; const c = this.pipes.get(d.id); if (c && Date.now() - c.at < 10000) return; this.miss.set(d.id, Date.now() + 25000); const k = this.pipe(d, hex(6)); k.at = Date.now(); this.adopt(d, k); }
  hurry(list) { for (const d of list) this.eager(d.id); for (const d of list) if (!this.links.has(d.id) && this.present(d)) { if (this.id < d.id) this.tunnel(d); else this.relay(d.id, { t: 'lk', ask: 1 }); } } // 화면 공유를 눌렀는데 아직 안 이어져 있으면 바로
  lk(d, x) {
    if (x.ask) { if (this.asleep) this.emit('rouse'); return this.tunnel(d); }
    const s = String(x.s || ''); if (!/^[0-9a-f]{12}$/.test(s)) return; let c = this.pipes.get(d.id);
    if (!c || c.sid !== s) { if (x.x || x.n !== 0 || this.id < d.id) return; if (this.asleep) this.emit('rouse'); c = this.pipe(d, s); this.adopt(d, c); }
    if (x.x) return c.end(); if (x.n !== c.rn) return c.close(); c.rn++; c.got(x.m); // 하나라도 빠졌으면 닫고 새로 이음
  }
  relayed(src, x) { const d = this.devices.find(y => y.id === src); if (x && x.t === 'lk') { if (this.acc && d && !d.temp) this.lk(d, x); return; } if (!this.acc || !d || d.temp || !x || !['vc', 'cm'].includes(x.t) || !this.fresh(x)) return; if (this.asleep && x.t === 'vc' && x.s === 'ring') this.emit('rouse'); this.emit(x.t, this.line(d), x); }
  on(k, f) { this.h[k] = f; } emit(k, ...a) { this.h[k] && this.h[k](...a); }
  self() { return { id: this.id, name: this.name, who: this.who, at: this.at, cam: 2 }; }
  setName(n) { this.name = n; this.at = Date.now(); save('name', n); save('at', this.at); for (const l of this.links.values()) l.send({ t: 'name', ...this.self() }); }
  setWho(w) { const old = this.who, now = Date.now(); this.who = w; this.at = now; for (const d of this.devices) if (same(d.who, old)) { d.who = w; d.at = now; } this.keep(); this.tell(); this.emit('change'); } // 내 이름을 바꾸면 내 기기 전부에
  mine(d) { return same(d.who, this.who); }
  keep() { save('who', this.who); save('at', this.at); save('rooms', this.rooms); save('gone', this.gone); save('devices', this.devices.filter(d => !d.temp)); }
  room() { if (!this.rooms.length && this.devices.length) { this.rooms = [hex(32)]; save('rooms', this.rooms); } return { t: 'room', rooms: this.rooms, list: [this.self(), ...this.devices.map(({ id, name, who, at }) => ({ id, name, who, at })), ...Object.entries(this.gone).map(([id, at]) => ({ id, at, gone: true }))] }; }
  tell(not) { if (this.acc) return; for (const l of this.links.values()) if (l !== not && l.ok) l.send(this.room()); }
  merge(m, from) { // 우리 기기 목록을 서로 맞춤: 나중에 바뀐 쪽이 맞음. 새로 안 게 있으면 다른 기기에도 알림
    let ch = false; for (const k of (Array.isArray(m.rooms) ? m.rooms : []).slice(0, 8)) if (KEY.test(k) && !this.rooms.includes(k) && this.rooms.length < 8) { this.rooms.push(k); ch = true; }
    for (const e of (Array.isArray(m.list) ? m.list : []).slice(0, 60)) { if (!e || !GID.test(e.id)) continue; const at = Math.min(+e.at || 0, Date.now() + 60000), w = tidy(e.who), n = tidy(e.name);
      if (e.id === this.id) { if (!e.gone && w && at > this.at) { if (w !== this.who) this.who = w; this.at = at; ch = true; } continue; } const d = this.devices.find(x => x.id === e.id);
      if (e.gone) { if (at > ((d && d.at) || 0) && !(this.gone[e.id] >= at)) { this.gone[e.id] = at; ch = true; if (d) { this.devices = this.devices.filter(x => x !== d); const l = this.links.get(e.id); if (l) l.close(); } } }
      else if (d) { if (at > (d.at || 0)) { if (n) d.name = n; if (w) d.who = w; d.at = at; ch = true; } } else if (!(this.gone[e.id] >= at)) { delete this.gone[e.id]; this.devices.push({ id: e.id, name: n, who: w, at }); ch = true; } }
    if (ch) { this.keep(); this.tell(from); this.emit('change'); setTimeout(() => this.tick(), 300); } }
  reset() { this.devices = []; this.rooms = []; this.gone = {}; this.keep(); for (const l of [...this.links.values()]) l.close(); this.emit('change'); }
  guest(id) { return this.rooms.length && GID.test(id) && id !== this.id && !this.gone[id] ? { id, name: '', temp: true } : null; } // 아직 모르는 우리 기기: 열쇠가 맞을 때만 받아들임
  start() {
    this.open(); setInterval(() => this.tick(), 3000); setInterval(() => this.pay(), 30000); setTimeout(() => this.pay(), 5000);
    addEventListener('online', () => setTimeout(() => this.wake(), 300)); document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });
  }
  /* 계정: 로그인하면 내 기기와 상대 기기를 서버가 알려 줌. 서버가 꺼져 있으면 공개 서버로 이어감 */
  get account() { return !!SRV; }
  get srv() { return WAYS[way] || ''; }
  async home() { if (!way || Date.now() - wayAt < 180000) return; wayAt = Date.now(); const v = await this.ask(0, 'me', { token: '' }, 7000); if (v.why !== 'net') way = 0; } // 다른 입구를 쓰는 중이면 3분마다 첫 입구가 살아났는지 봄. 이어져 있는 연결은 그대로 두고 다음 연결부터 씀
  aim(p) { try { const s = p.socket, u = new URL(WAYS[way]); if (this.mode === 'own' && s && s._baseUrl) s._baseUrl = s._baseUrl.replace(/^wss?:\/\/[^/]+/, (u.protocol === 'https:' ? 'wss://' : 'ws://') + u.hostname + ':' + (+u.port || (u.protocol === 'https:' ? 443 : 80))); } catch {} this.att = Date.now(); this.got = false; this.via = way; return p; } // 기기끼리의 연결은 끊지 않고 서버 입구만 바꿈
  async api(n, b = {}) { const w = way, big = (n === 'send' && (b.k === 'pic' || b.k === 'vid')) || n === 'vput' || n === 'vget', two = WAYS.length > 1 && n !== 'signup', v = await this.ask(w, n, b, big ? 60000 : two ? 8000 : 12000); if (v.why !== 'net' || WAYS.length < 2) return v; if (!two) { hop(w); return v; } const o = (w + 1) % WAYS.length, r = await this.ask(o, n, b, big ? 60000 : 12000); if (r.why !== 'net') hop(w); return r; } // 가입만 빼고는 두 번 보내도 괜찮음
  async ask(w, n, b, ms) { try { const c = new AbortController(), t = setTimeout(() => c.abort(), ms), x = await fetch(`${WAYS[w]}/api/${n}`, { method: 'POST', body: JSON.stringify({ token: this.acc && this.acc.token, ...b }), signal: c.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); const j = await x.json(); clearTimeout(t); return j; } catch { return { why: 'net' }; } }
  async sign(n, b, auto) { const v = await this.api(n, { ...b, dev: this.id, devName: this.name }); if (v.why === 'dev') { this.id = 'gachi-' + hex(12); save('id', this.id); return this.sign(n, b, auto); } if (!v.ok) return v; this.auto = auto; this.acc = { token: v.token }; this.take(v); if (this.peer) this.swap('own'); return v; }
  take(v) { if (!v || !v.ok || !this.acc) return; if (v.ice) { const had = ICE.iceServers.length > ICE_N; setIce(v.ice); if (!had && ICE.iceServers.length > ICE_N) { for (const [id, t] of this.tries) { clearTimeout(t.timer); this.tries.delete(id); } if (this.kn) this.kn.clear(); setTimeout(() => this.tick(), 50); } } const a = this.acc; Object.assign(a, { id: v.id, name: v.name, friends: v.friends, asks: v.asks, devices: v.devices }); save('acc', this.auto === false ? null : { token: a.token, id: a.id, name: a.name, friends: a.friends, asks: [], devices: [] }); const me = v.room.list.find(x => x.id === this.id); if (me) { this.who = v.name; this.at = me.at; }
    const list = new Map(v.room.list.filter(x => !x.gone && x.id !== this.id && GID.test(x.id)).map(x => [x.id, x])); // 로그인하면 서버 목록이 기준: 예전에 코드로 등록한 기록은 지움
    for (const d of this.devices) if (!list.has(d.id)) { const l = this.links.get(d.id); if (l) l.close(); } const had = new Map(this.devices.map(d => [d.id, d])); for (const x of list.values()) { const o = had.get(x.id); if (o && o.on === false && x.on === true) this.eager(x.id); }
    this.devices = [...list.values()].map(x => Object.assign(had.get(x.id) || {}, { id: x.id, name: tidy(x.name), who: tidy(x.who), at: +x.at || 0, on: typeof x.on === 'boolean' ? x.on : undefined, temp: undefined })); this.gone = {}; this.rooms = v.room.rooms.filter(k => KEY.test(k)).slice(0, 8); this.keep(); if (this.peer) setTimeout(() => this.tick(), 300); this.emit('chats', v); this.emit('account'); this.emit('change'); }
  async call(n, b) { const v = await this.api(n, b); if (v.why === 'out') this.signedOut(); else if (v.why === 'net') { if (!this.retryT) this.retryT = setTimeout(() => { this.retryT = 0; if (!this.acc) return; const p = this.peer; if (!p || p.destroyed || p.disconnected) this.swap('own'); this.sync(); }, 4000); } else this.take(v); return v; }
  recover() { // 연결이 꼬였을 때 앱 재시작 없이 서버 연결만 새로 맺음
    if (!this.acc) return;
    this.syn = 0; this.eager(); this.sleepers.clear(); this.blocked.clear();
    for (const t of this.tries.values()) clearTimeout(t.timer); this.tries.clear();
    if (this.retryT) { clearTimeout(this.retryT); this.retryT = 0; }
    this.swap('own'); this.sync();
  }
  sync() { if (!this.acc) return; this.syn = Date.now(); return this.call('me'); }
  signedOut() { if (!this.acc) return; this.acc = null; save('acc', null); this.reset(); this.emit('out'); if (this.mode === 'own') this.swap('pub'); }
  async signOut() { const t = this.acc && this.acc.token, k = this.auto !== false, v = await this.api('logout'); if (v.why === 'net' && t) { this.owe.push({ t, k }); this.oweK(); } this.signedOut(); }
  /* 인터넷이 없을 때 한 로그아웃: 서버에는 아직 로그인된 채라서, 이어지면 마저 알림 */
  oweK() { save('owe', this.owe.filter(x => x.k).slice(-5)); }
  async pay() { if (this.paying || !this.owe.length) return; this.paying = true; try { for (const x of [...this.owe]) { const v = await this.api('logout', { token: x.t }); if (v.why === 'net') break; this.owe = this.owe.filter(y => y !== x); this.oweK(); } } finally { this.paying = false; } }
  swap(m) { for (const t of this.tries.values()) clearTimeout(t.timer); this.tries.clear(); this.mode = m; this.server = false; const p = this.peer; this.open(); if (p) p.destroy(); }
  open() {
    if (!this.mode) this.mode = SRV && this.acc ? 'own' : 'pub'; if (!this.acc) this.mode = 'pub'; this.downAt = this.att = Date.now(); this.got = false; this.via = way; let o = { ...opts, token: TOKEN };
    if (this.mode === 'own') { const u = new URL(WAYS[way]); o = { config: ICE, debug: 0, host: u.hostname, port: +u.port || (u.protocol === 'https:' ? 443 : 80), path: '/', secure: u.protocol === 'https:', token: sha256.hmac(this.acc.token, 'ws') }; }
    const p = this.peer = expose(new Peer(this.id, o)); if (this.mode === 'own' && p.socket) p.socket.on('message', m => { this.heard = Date.now(); if (m && m.type === 'CANDIDATE' && m.payload && m.payload.nv) return this.relayed(m.src, m.payload.nv); if (!m || m.type !== 'NAMU') return; if (m.wake) this.emit('rouse'); if (m.ring) this.emit('ringws', m.ring); if (m.stop) this.emit('ringstop', String(m.stop)); if (m.no) return this.emit('ringno', String(m.no)); if (m.msg || m.seen) { if (this.acc) this.emit('chat', m); } else if (!m.wake) this.sync(); });
    p.on('open', () => { if (this.peer !== p) return; this.got = true; this.downAt = 0; this.server = true; if (this.asleep) { clearTimeout(this.bt); this.back = 0; p.socket.pingInterval = 40000; this.sync(); return; } this.emit('change'); this.tick(); });
    p.on('disconnected', () => { if (this.peer !== p) return; if (this.mode === 'own' && !this.got) hop(this.via); this.got = false; this.downAt = this.downAt || Date.now(); this.server = false; if (this.asleep) return this.again(); if (this.mode === 'own') this.sync(); this.emit('change'); });
    p.on('connection', c => { const d = this.devices.find(x => x.id === c.peer) || this.guest(c.peer); if (!d) return c.close(); if (this.asleep) this.emit('rouse'); this.sleepers.delete(d.id); if (c.metadata && c.metadata.knock) { if (d.temp) { if (!this.tries.has(d.id) && this.tries.size < 12) this.dial(d); } else this.knocked(d, String(c.metadata.knock)); setTimeout(() => c.close(), 50); return; } c.on('open', () => this.adopt(d, c)); });
    p.on('error', e => {
      if (this.peer !== p) return;
      if (e.type === 'peer-unavailable') { for (const [id, t] of this.tries) if (String(e.message).includes(id)) { this.blocked.delete(id); clearTimeout(t.timer); this.tries.delete(id); } }
      else if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) this.server = false;
      this.emit('change');
    });
  }
  /* 쉬기: 서버와의 연결 하나만 남기고 기기끼리의 연결은 닫음. 전화나 방송이 오면 상대가 서버를 통해 깨움 */
  canSleep() { const p = this.peer; return !!(this.acc && this.mode === 'own' && p && p.open && p.socket && !this.pairing && [...this.links.values()].every(l => l.zz)); }
  sleep() { if (this.asleep || !this.canSleep()) return false; this.asleep = true; this.back = 0; for (const t of this.tries.values()) clearTimeout(t.timer); this.tries.clear(); this.peer.socket.pingInterval = 40000; for (const l of [...this.links.values()]) { l.send({ t: 'zz', s: 'sleep' }); setTimeout(() => l.close(), 400); } return true; }
  rouse() { if (!this.asleep) return; this.asleep = false; this.eager(); clearTimeout(this.bt); if (this.peer && this.peer.socket) this.peer.socket.pingInterval = 5000; this.re = 0; if (this.kn) this.kn.clear(); setTimeout(() => this.tick(), 0); }
  again(now) { // 쉬는 중에 서버 연결이 끊기면 간격을 늘려 가며 다시 이음
    if (!this.asleep) return; clearTimeout(this.bt); if (now) this.back = 0; const ms = now ? 1500 : [5000, 15000, 60000, 300000][Math.min(3, this.back++)]; this.bt = setTimeout(() => { if (!this.asleep) return; const p = this.peer; if (p.destroyed) this.open(); else if (p.disconnected) try { this.aim(p).reconnect(); } catch { this.open(); } else if (p.open || Date.now() - this.att < 9000) return; else return p.disconnect(); this.again(); }, ms); }
  wakeUp(list) { let y = false; for (const d of list) { this.eager(d.id); if (this.sleepers.delete(d.id)) y = true; } if (y) { if (this.kn) this.kn.clear(); this.tick(); } return y; }
  near(id) { const s = this.sleepers.get(id); if (s && Date.now() - s > 12 * 36e5) this.sleepers.delete(id); return this.links.has(id) || this.sleepers.has(id); }
  present(d) { if (!d) return false; if (this.links.has(d.id)) return true; if (this.acc && typeof d.on === 'boolean') return d.on; return this.near(d.id); } // 서버가 알려준 실제 접속 상태 우선, 예전 코드 연결은 지금처럼
  tick() {
    if (this.asleep) return;
    if (this.acc) { if (Date.now() - (this.syn || 0) > 60000) this.sync(); if (this.mode === 'pub') this.swap('own'); } // 계정을 쓰는 동안에는 항상 우리 서버에 붙어 있음 (공개 서버로 넘어가면 서로 못 찾고 오프라인으로 보임)
    const p = this.peer; if (this.acc) this.home(); if (Date.now() - (this.heard || 0) > 20000) this.chk();
    if (this.mode === 'own' && WAYS.length > 1 && !p.open && !p.disconnected && !p.destroyed && Date.now() - this.att > 9000) { this.re = 0; p.disconnect(); } // 입구가 대답이 없으면 다른 입구로
    if (p.destroyed) this.open();
    else if (p.disconnected && Date.now() - (this.re || 0) > 5000) { this.re = Date.now(); try { this.aim(p).reconnect(); } catch { p.destroy(); } }
    for (const l of [...this.links.values()]) { l.send({ t: 'ping' }); if (Date.now() - l.seen > (this.urgent ? 7500 : 15000)) l.close(); }
    if (p.open) for (const d of this.devices) if (!this.links.has(d.id) && !this.sleepers.has(d.id)) { if (this.id > d.id) this.knock(d); else if (!this.tries.has(d.id) && this.may(d)) this.dial(d); }
    if (p.open && this.acc) for (const d of this.devices) { const l = this.links.get(d.id), now = Date.now(); if (this.id > d.id) continue;
      if (!l) { if (this.sleepers.has(d.id) || d.on !== true) { this.miss.delete(d.id); continue; } const at = this.miss.get(d.id); if (!at) this.miss.set(d.id, now + 6000); else if (now > at) this.tunnel(d); }
      else if (l.conn.tun && !l.senders && !l.stream && !l.npc && !l.nat && !this.tries.has(d.id)) { l.upAt = l.upAt || now + 60000; if (now > l.upAt) { l.upAt = now + 180000; this.dial(d); } } } // 쉬는 동안 가끔 직접 연결을 다시 시도
  }
  /* 직접 연결 시도 간격: 브라우저는 연결을 500개까지만 만들 수 있고 닫은 것도 한동안 셈. 그래서 꺼진 기기에는 안 하고, 계속 안 되면 2분까지 늘림 */
  may(d) { if (this.acc && !d.temp && d.on === false) return false; const b = this.bo && this.bo.get(d.id); return !b || Date.now() >= b.at; }
  tried(d) { this.bo = this.bo || new Map(); const n = ((this.bo.get(d.id) || {}).n || 0) + 1; this.bo.set(d.id, { n, at: Date.now() + (n < 5 ? 3000 : Math.min(120000, 3000 * 2 ** (n - 4))) }); }
  eager(id) { if (this.bo) { if (id) this.bo.delete(id); else this.bo.clear(); } }
  knock(d) { // 거는 쪽이 아닌 기기가 켜졌을 때 '나 왔어'라고 알려서 바로 걸게 함
    this.kn = this.kn || new Map(); if (Date.now() - (this.kn.get(d.id) || 0) < 3500 || !this.may(d)) return; this.kn.set(d.id, Date.now()); this.tried(d); const c = this.peer.connect(d.id, { reliable: true, metadata: { knock: BOOT } }); if (c) setTimeout(() => { try { c.close(); } catch {} }, 3000);
  }
  knocked(d, boot) { const b = this.bo && this.bo.get(d.id); if (b) b.at = 0;
    const l = this.links.get(d.id), t = this.tries.get(d.id); if (l && (Date.now() - l.seen > 3600 || (l.peerBoot && l.peerBoot !== boot))) l.close(); if (t && Date.now() - t.at > 4000) { clearTimeout(t.timer); this.tries.delete(d.id); } setTimeout(() => this.tick(), 60);
  }
  wake(force) { this.eager(); this.rouse(); // 다른 앱을 보다가 돌아왔을 때 바로 확인
    const q = this.pairing; if (q && !q.destroyed && q.disconnected) try { q.reconnect(); } catch {}
    this.chk(); for (const l of [...this.links.values()]) if (force || Date.now() - l.seen > 5000) l.close(); for (const [id, t] of this.tries) if (Date.now() - t.at > 3000) { clearTimeout(t.timer); this.tries.delete(id); } this.re = 0; if (this.kn) this.kn.clear(); this.sync(); this.tick();
  }
  dial(d) {
    this.tried(d); const c = this.peer.connect(d.id, { reliable: true }); if (!c) return;
    const t = { at: Date.now(), timer: setTimeout(() => { this.tries.delete(d.id); if (!this.links.has(d.id)) this.blocked.add(d.id); try { c.close(); } catch {} this.emit('change'); }, 20000) };
    this.tries.set(d.id, t);
    c.on('open', () => { clearTimeout(t.timer); this.tries.delete(d.id); this.adopt(d, c); });
  }
  adopt(d, c) { new Link(this, d, c); }
  linked(l) { this.eager(l.dev.id); this.sleepers.delete(l.dev.id); this.miss.delete(l.dev.id); if (window.Doze) l.send({ t: 'zz', s: 'can' }); const old = this.links.get(l.dev.id); this.links.set(l.dev.id, l); this.blocked.delete(l.dev.id); if (old) old.close(); this.emit('linked', l); this.emit('change'); }
  unlinked(l) { if (this.links.get(l.dev.id) === l) { this.links.delete(l.dev.id); this.emit('unlinked', l); this.emit('change'); setTimeout(() => this.tick(), 300); } }
  add(d) { delete this.gone[d.id]; this.devices = this.devices.filter(x => x.id !== d.id).concat({ at: 0, ...d }); this.keep(); this.emit('change'); setTimeout(() => this.tick(), 500); }
  forget(id) { if (this.acc && this.devices.some(d => d.id === id && this.mine(d))) return void this.call('logout', { dev: id }); this.devices = this.devices.filter(x => x.id !== id); this.gone[id] = Date.now(); this.keep(); const l = this.links.get(id); if (l) { l.send({ t: 'bye' }); setTimeout(() => l.close(), 250); } this.tell(l); this.emit('change'); } // 다른 기기에서도 같이 빠짐

  makeCode(ask, done) { // 6자리 코드: 5분 뒤 또는 한 번 쓰면 사라짐
    this.endCode(); const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
    const p = this.pairing = expose(new Peer('gachi-pair-' + code, opts)); let busy = false;
    p.code = code; p.until = Date.now() + 600000; p.on('open', () => { p.was = true; }); p.on('disconnected', () => setTimeout(() => { if (this.pairing === p && !p.destroyed && p.disconnected) try { p.reconnect(); } catch {} }, 800)); // 코드를 보내러 다른 앱에 다녀와도 유지
    p.timer = setTimeout(() => { this.endCode(); done('expired'); }, 600000);
    p.on('error', e => { if (this.pairing !== p || (p.was && !p.destroyed)) return; this.endCode(); done(e.type === 'unavailable-id' ? 'retry' : 'server'); });
    p.on('connection', c => c.on('data', async m => {
      if (busy || !m || m.t !== 'pair' || !/^gachi-[0-9a-f]{24}$/.test(m.id) || m.id === this.id) return; busy = true;
      const name = String(m.name || '').slice(0, 30);
      const as = await ask(name, tidy(m.who)); if (!as) { c.send({ t: 'no' }); setTimeout(() => this.endCode(), 800); return; }
      const key = hex(32), now = Date.now(), who = as === true ? tidy(m.who) : as; this.add({ id: m.id, name, key, who, at: now }); c.send({ t: 'yes', id: this.id, name: this.name, key, who: this.who, as: who, at: now, room: this.room() }); this.tell(); done('ok'); setTimeout(() => this.endCode(), 1500);
    }));
    return code;
  }
  code() { const p = this.pairing; return p && !p.destroyed && p.until > Date.now() ? { code: p.code, left: Math.ceil((p.until - Date.now()) / 1000) } : null; }
  endCode() { const p = this.pairing; if (p) { this.pairing = null; clearTimeout(p.timer); p.destroy(); } }
  useCode(code) {
    return new Promise(res => {
      const p = expose(new Peer(opts)); let fin = r => { fin = () => {}; clearTimeout(t); setTimeout(() => p.destroy(), 300); res(r); };
      const t = setTimeout(() => fin('timeout'), 60000);
      p.on('error', e => fin(e.type === 'peer-unavailable' ? 'wrong' : 'server'));
      p.on('open', () => { const c = p.connect('gachi-pair-' + code, { reliable: true });
        c.on('open', () => c.send({ t: 'pair', id: this.id, name: this.name, who: this.who }));
        c.on('data', m => { if (m.t === 'no') return fin('no'); if (m.t === 'yes' && /^gachi-[0-9a-f]{24}$/.test(m.id) && /^[0-9a-f]{64}$/.test(m.key)) { if (tidy(m.as)) { this.who = tidy(m.as); this.at = +m.at || Date.now(); } this.add({ id: m.id, name: tidy(m.name), key: m.key, who: tidy(m.who) }); if (m.room) this.merge(m.room); fin('ok'); } }); });
    });
  }
}

const WORKLET = `registerProcessor('mix',class extends AudioWorkletProcessor{constructor(){super();this.s=new Map();this.port.onmessage=e=>{const m=e.data;if(m.end!==undefined){this.s.delete(m.end);return}
let s=this.s.get(m.id);if(!s){s={b:new Float32Array(96000),r:0,n:0,go:false};this.s.set(m.id,s)}const a=new Int16Array(m.pcm),L=s.b.length;for(let i=0;i<a.length;i++)s.b[(s.r+s.n+i)%L]=a[i]/32768;s.n=Math.min(L,s.n+a.length);if(s.n>16320){const d=s.n-5760;s.r=(s.r+d)%L;s.n-=d}if(s.n>=3840)s.go=true}}
process(_,o){const l=o[0][0],r=o[0][1];for(const s of this.s.values()){if(!s.go)continue;const L=s.b.length;for(let i=0;i<l.length;i++){if(s.n<2){s.go=false;break}l[i]+=s.b[s.r];r[i]+=s.b[(s.r+1)%L];s.r=(s.r+2)%L;s.n-=2}}for(let i=0;i<l.length;i++){l[i]=Math.max(-1,Math.min(1,l[i]));r[i]=Math.max(-1,Math.min(1,r[i]))}return true}})`;
class Mixer {
  async track() {
    this.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); await this.ctx.resume();
    const u = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })); await this.ctx.audioWorklet.addModule(u); URL.revokeObjectURL(u);
    this.node = new AudioWorkletNode(this.ctx, 'mix', { numberOfInputs: 0, outputChannelCount: [2] });
    const d = this.ctx.createMediaStreamDestination(); d.channelCount = 2; this.gain = this.ctx.createGain(); this.node.connect(this.gain); this.gain.connect(d); return d.stream.getAudioTracks()[0];
  }
  push(id, u8) { if (!this.node) return; const b = u8.slice().buffer; this.node.port.postMessage({ id, pcm: b }, [b]); }
  boost(v) { // 내 PC에서 줄인 만큼 키워서, 상대는 항상 같은 크기로 듣게
    if (!this.gain) return; const p = this.gain.gain, g = 1 / Math.max(.04, v), t = this.ctx.currentTime, up = g > p.value; p.cancelScheduledValues(t); p.setValueAtTime(p.value, t);
    if (up) { p.setValueAtTime(p.value, t + .12); p.linearRampToValueAtTime(g, t + .4); } else p.linearRampToValueAtTime(g, t + .03); // 커질 때는 천천히, 줄 때는 바로
  }
  end(id) { this.node && this.node.port.postMessage({ end: id }); }
  stop() { this.node = null; this.ctx && this.ctx.close(); this.ctx = null; }
}
window.Gachi = { ICE, real, same, Net, Mixer, QUALITY, LOWER, load, save };
})();

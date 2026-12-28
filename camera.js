/* 통화 중 카메라: 켠 사람이 자기 화면만 따로 보냄. 목소리 연결은 건드리지 않고, 서버도 거치지 않음 */
(() => {
const CAM = 2; // 카메라 프로토콜 버전 (hi 메시지에 실어 보냄)
const HCODES = ['av1', 'h265']; // 서로 호환되면 AV1 → 불안정하면 H265 → H264
const STEP = [{ br: 1.5e6, s: 1, f: 30 }, { br: 7e5, s: 1.5, f: 24 }, { br: 3e5, s: 2.5, f: 15 }], SIZE = { auto: [1280, 720, 1], high: [1920, 1080, 2.2], mid: [1280, 720, 1.5], save: [854, 480, .4] }; // 고른 화질: 크기와 보내는 양
/* 카메라 필터: 색감 + 피부 보정(뽀샤시). bty는 피부 보정 기본값(%), 나머지는 색감 값 */
const FX = {
  none: { bty: 0, sat: 1, con: 1, bri: 1, warm: 0, sep: 0, fade: 0, fc: [1, 1, 1], gr: 0 },
  vivid: { bty: 25, sat: 1.28, con: 1.06, bri: 1, warm: .1, sep: 0, fade: 0, fc: [1, 1, 1], gr: 0 }, // 생기
  warm: { bty: 30, sat: 1.08, con: 1, bri: 1, warm: .5, sep: 0, fade: .04, fc: [1, .86, .72], gr: 0 }, // 따뜻
  cool: { bty: 25, sat: 1.02, con: 1.05, bri: 1, warm: -.5, sep: 0, fade: .02, fc: [.8, .9, 1], gr: 0 }, // 차가움
  mono: { bty: 20, sat: 0, con: 1.12, bri: 1, warm: 0, sep: 0, fade: 0, fc: [1, 1, 1], gr: 0 }, // 흑백
  sepia: { bty: 25, sat: .95, con: 1, bri: 1, warm: 0, sep: .92, fade: .08, fc: [1, .9, .75], gr: 0 }, // 세피아
  soft: { bty: 45, sat: 1.05, con: .97, bri: 1, warm: .15, sep: 0, fade: .07, fc: [1, .87, .9], gr: 0 }, // 몽글
  film: { bty: 20, sat: .86, con: 1.12, bri: .98, warm: .1, sep: 0, fade: .16, fc: [.86, .9, .96], gr: .055 }, // 필름
};
const VERT = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;
varying vec2 v;uniform sampler2D t;uniform sampler2D mk;uniform sampler2D lmt;uniform vec2 px;uniform float sat,con,bri,warm,sep,fade,gr,bty,tm,jaw,wr,face,blem,eye,lip;uniform vec3 fc,lc;uniform vec2 jc[12];uniform vec2 jcen;uniform vec2 ec[2];uniform float er;
vec2 base;
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float lum(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}
vec3 sp(vec2 d){return texture2D(t,base+d).rgb;}
void main(){
  base=v;
  float ar=px.y/px.x;
  float bE=pow(clamp(bty,0.0,1.0),0.72), wE=pow(clamp(wr,0.0,1.0),0.72), bmE=pow(clamp(blem,0.0,1.0),0.72), eE=pow(clamp(eye,0.0,1.0),0.72), lpE=pow(clamp(lip,0.0,1.0),0.75);
  if(jaw>0.0 && face>0.0){ // 검출된 아래턱 윤곽 랜드마크를 따라 그 주변만 안쪽으로 당김 (배경은 거의 안 건드림)
    vec2 q=vec2(v.x*ar,v.y);
    vec2 a=jc[0], b=jc[11];
    float fw=max(distance(vec2(a.x*ar,a.y),vec2(b.x*ar,b.y)),0.05);
    float sig2=fw*fw*0.05;
    vec2 ca=vec2(jcen.x*ar,jcen.y), disp=vec2(0.0);
    for(int i=0;i<12;i++){
      vec2 pa=vec2(jc[i].x*ar,jc[i].y);
      vec2 outw=pa-ca; float len=length(outw); if(len>1e-4) outw/=len;
      vec2 d=q-pa; disp+=outw*exp(-dot(d,d)/sig2);
    }
    float jE=pow(clamp(jaw/0.6,0.0,1.0),0.72);
    float mag=jE*face*0.06*fw;
    vec2 dd=disp*mag; float dl=length(dd);
    if(dl>mag*2.0) dd*=mag*2.0/dl;
    base=clamp(vec2(v.x+dd.x/ar,v.y),0.0,1.0);
  }
  if(eye>0.0 && face>0.0){ // 눈 랜드마크 중심 주변만 살짝 확대
    vec2 qe=vec2(base.x*ar,base.y);
    for(int i=0;i<2;i++){
      vec2 ctr=vec2(ec[i].x*ar,ec[i].y);
      vec2 d=qe-ctr; vec2 dn=vec2(d.x/max(er*1.2,0.02),d.y/max(er*0.82,0.02));
      float w=min(exp(-dot(dn,dn)*1.9)*eE*face*0.36,0.36);
      qe=ctr+d*(1.0-w);
    }
    base=clamp(vec2(qe.x/ar,qe.y),0.0,1.0);
  }
  vec3 c=texture2D(t,base).rgb;
  float skm=texture2D(mk,base).r*face;
  float wm=wE*skm, bm=bmE*skm;
  if(bE>0.0 || wm>0.0 || bm>0.0){ // 피부 보정 + 얼굴 피부 마스크 안에서만 주름·잡티 보정
    float sc=max(1.0,1.0/(720.0*px.y));
    vec2 r=px*(1.5+bty*2.2+wm*1.6+bm*1.2)*sc;
    vec3 s=c*2.0;float ws=2.0;
    float sg=mix(320.0,120.0,wm);
    for(int i=0;i<8;i++){float a=float(i)*0.7853982;vec3 q=sp(vec2(cos(a),sin(a))*r);float k=exp(-dot(q-c,q-c)*sg);s+=q*k;ws+=k;}
    vec3 av=s/ws; float l0=lum(c), la=lum(av);
    c=mix(c,av,bE*0.92+wm*0.56);
    if(wm>0.0)c+=vec3(max(la-l0,0.0)*0.55*wm);
    if(wm>0.0 || bm>0.0){ // 주변 피부 평균으로 튀는 잡티와 가느다란 주름을 자연스럽게 녹임
      vec2 rg=px*(4.0+wm*5.0+bm*7.0)*sc; vec3 pl=vec3(0.0);
      for(int i=0;i<8;i++){float a=float(i)*0.7853982;pl+=sp(vec2(cos(a),sin(a))*rg);}
      pl*=0.125;
      float df=clamp(length(c-pl)*8.0,0.0,1.0);
      c=mix(c,pl,clamp(wm*(0.22+0.25*df)+bm*(0.22+0.7*df),0.0,0.92));
    }
    vec2 g=px*(4.0+bty*7.0)*sc;
    vec3 b=(sp(vec2(g.x,g.y))+sp(vec2(-g.x,g.y))+sp(vec2(g.x,-g.y))+sp(vec2(-g.x,-g.y)))*0.25;
    b=max(b-0.70,0.0)*3.2;
    c=1.0-(1.0-c)*(1.0-min(b*bE*0.20,0.16));
  }
  float lmask=lpE*smoothstep(0.55,0.95,texture2D(lmt,base).r)*face; // 입술 마스크 안에만 입술 색 (경계 번짐 없게)
  if(lmask>0.0){
    float ll=lum(c);
    c=mix(c,lc*(0.45+ll*1.45),lmask*0.8);
  }
  vec3 q=vec3(dot(c,vec3(0.393,0.769,0.189)),dot(c,vec3(0.349,0.686,0.168)),dot(c,vec3(0.272,0.534,0.131)));
  c=mix(c,q,sep);
  c.r+=warm*0.085;c.b-=warm*0.085;
  float l=lum(c);
  c=mix(vec3(l),c,sat);
  c=(c-0.5)*con+0.5;c*=bri;
  c=mix(c,fc,fade);
  c+=(hash(floor(v/px)+floor(tm*24.0))-0.5)*gr;
  gl_FragColor=vec4(clamp(c,0.0,1.0),1.0);
}`;
function stopPipe(p) { if (!p) return; try { p.stop(); } catch {} }
let visionP = null, visionL = null;
function loadVision() { // 얼굴 랜드마크(MediaPipe Face Landmarker)를 필요할 때만 한 번 불러옴
  if (visionP) return visionP;
  visionP = new Promise((res, rej) => {
    const boot = async () => {
      try {
        const V = window.Vision; if (!V) return rej(new Error('vision'));
        let fs, md;
        if (window.host && window.host.asset) { // PC(Electron): file://에서도 CORS 없이 얼굴 인식 파일을 읽어 blob/버퍼로 넘김
          const [lj, wb, mb] = await Promise.all([host.asset('mp/vision_wasm_internal.js'), host.asset('mp/vision_wasm_internal.wasm'), host.asset('mp/face_landmarker.task')]);
          if (!lj || !wb || !mb) throw new Error('mpasset');
          const u8 = x => x instanceof Uint8Array ? x : new Uint8Array(x);
          fs = { wasmLoaderPath: URL.createObjectURL(new Blob([u8(lj)], { type: 'text/javascript' })), wasmBinaryPath: URL.createObjectURL(new Blob([u8(wb)], { type: 'application/wasm' })) };
          md = { modelAssetBuffer: u8(mb) };
        } else { fs = await V.FilesetResolver.forVisionTasks('./mp'); md = { modelAssetPath: './mp/face_landmarker.task' }; }
        const mk = d => V.FaceLandmarker.createFromOptions(fs, { baseOptions: { ...md, delegate: d }, runningMode: 'VIDEO', numFaces: 1 });
        mk('GPU').catch(() => mk('CPU')).then(x => { visionL = x; res(x); }, rej);
      } catch (e) { rej(e); }
    };
    if (window.Vision) return boot();
    const sc = document.createElement('script'); sc.src = 'mp/vision_bundle.js'; sc.onload = boot; sc.onerror = () => rej(new Error('mp')); (document.head || document.documentElement).append(sc);
  });
  visionP.catch(() => { visionP = null; });
  return visionP;
}
const JAW_MAX = 100; // 턱 보정 슬라이더 0~100 (실제 이동량은 100% = 예전 30% 세기로 안전하게 변환)
const LIP_OUT = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146]; // 입술 외곽 랜드마크
const LIP_IN = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]; // 입 안쪽(치아·입술 사이) 랜드마크
function hexRGB(s) { const m = /^#?([0-9a-f]{6})$/i.exec(String(s || '')); if (!m) return [.91, .40, .36]; const n = parseInt(m[1], 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
const JAW_IDS = [132, 172, 136, 150, 148, 152, 377, 400, 379, 365, 397, 361]; // 아래턱~턱끝 윤곽 랜드마크
const BROW_L = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46], BROW_R = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
function hull2(P) { // 얼굴 전체 점의 볼록껍질 = 피부 마스크 외곽
  const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = []; for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  const up = []; for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop(); return lo.concat(up);
}
/* 카메라 원본을 WebGL 캔버스에 그려 필터를 입힌 스트림을 만듦. 실패하면 null */
function mkPipe(raw, fxId, bty, jaw, wr, blem, eye, lip, lipC, gone) { // gone: 그래픽 장치가 끊긴 뒤 못 돌아옴
  if (!raw || !document.body) return null;
  const box = document.createElement('div'), video = document.createElement('video'), canvas = document.createElement('canvas');
  box.setAttribute('aria-hidden', 'true'); box.style.cssText = 'position:fixed;left:-4px;top:-4px;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none;z-index:-1';
  video.muted = true; video.playsInline = true; video.autoplay = true; video.srcObject = raw; box.append(video, canvas); document.body.append(box);
  const fail = () => { try { video.pause(); video.srcObject = null; box.remove(); } catch {} return null; };
  let gl = null; try { gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }) || canvas.getContext('experimental-webgl'); } catch {}
  if (!gl) return fail();
  let pr, tex, maskTex, lipTex, u;
  const init = () => { // 처음 한 번, 그리고 그래픽 장치가 끊겼다 돌아왔을 때 다시
    const sh = (k, s) => { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) { console.warn('camfx', gl.getShaderInfoLog(x)); return null; } return x; };
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn('camfx', gl.getProgramInfoLog(pr)); return false; }
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, x] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
    maskTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, maskTex);
    for (const [k, x] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    lipTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, lipTex);
    for (const [k, x] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.activeTexture(gl.TEXTURE0);
    const U = n => gl.getUniformLocation(pr, n); u = { t: U('t'), mk: U('mk'), lmt: U('lmt'), px: U('px'), sat: U('sat'), con: U('con'), bri: U('bri'), warm: U('warm'), sep: U('sep'), fade: U('fade'), gr: U('gr'), bty: U('bty'), tm: U('tm'), jaw: U('jaw'), wr: U('wr'), face: U('face'), blem: U('blem'), eye: U('eye'), lip: U('lip'), lc: U('lc'), ec: U('ec'), er: U('er'), jcen: U('jcen'), jc: U('jc'), fc: U('fc') };
    gl.uniform1i(u.t, 0); gl.uniform1i(u.mk, 1); gl.uniform1i(u.lmt, 2);
    return true;
  };
  if (!init()) return fail();
  let out = null; try { out = canvas.captureStream(30); } catch (e) { console.warn('camfx', e.name); }
  if (!out || !out.getVideoTracks().length) return fail();
  out.getVideoTracks()[0].contentHint = 'motion';
  video.play().catch(() => {});
  let dead = false, vf = 0, rf = 0, lost = false;
  let lostT = 0, last = null, faceErr = 0;
  const dropFace = () => { const x = fl; fl = null; faceErr = 0; if (x && x === visionL) { visionL = visionP = null; try { x.close(); } catch {} } }; // 얼굴 인식도 같은 그래픽 장치를 씀: 버리고 다시 만듦
  const giveUp = () => { if (!dead && gone) gone(); };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (dead) return; lost = true; clearTimeout(lostT); lostT = setTimeout(giveUp, 4000); });
  canvas.addEventListener('webglcontextrestored', () => { if (dead) return; clearTimeout(lostT); if (!init()) return giveUp(); lost = false; resized = true; dropFace(); faceNow = faceTarget = 0; jawCur = null; lastFaceAt = 0; maskDirty = lipDirty = false; apply(...last); });
  let resized = false, faceNeed = false, wrNow = 0, bmNow = 0, lipNow = 0, lipCol = lipC && lipC.length === 3 ? lipC.slice() : [.91, .40, .36], fl = null, faceLoading = false, faceFail = 0, faceTarget = 0, faceNow = 0, detNext = 0, lastVT = -1, jawCur = null, maskDirty = false, lipDirty = false, lastFaceAt = 0, detErr = '', drawN = 0, detN = 0, lastVT2 = -1, costAvg = 0;
  const mCv = document.createElement('canvas'), tCv = document.createElement('canvas'), lCv = document.createElement('canvas'); mCv.width = mCv.height = tCv.width = tCv.height = 128; lCv.width = lCv.height = 512;
  const mctx = mCv.getContext('2d'), tctx = tCv.getContext('2d'), lctx = lCv.getContext('2d');
  const ensureFace = () => { if (fl || faceLoading) return; faceLoading = true; loadVision().then(x => { fl = x; faceLoading = false; }, e => { faceLoading = false; faceFail = performance.now(); console.warn('face', e && e.message); }); };
  const paintMask = lm => { // 얼굴 외곽은 흰색, 눈·눈썹·입술은 검게 뺀 피부 마스크
    tctx.fillStyle = '#000'; tctx.fillRect(0, 0, 128, 128);
    const H = hull2(lm.map(p => [p.x, p.y])); if (H.length < 3) return;
    tctx.fillStyle = '#fff'; tctx.beginPath(); for (let i = 0; i < H.length; i++) { const x = H[i][0] * 128, y = H[i][1] * 128; i ? tctx.lineTo(x, y) : tctx.moveTo(x, y); } tctx.closePath(); tctx.fill();
    tctx.fillStyle = '#000';
    const poly = ids => { tctx.beginPath(); for (let i = 0; i < ids.length; i++) { const p = lm[ids[i]], x = p.x * 128, y = p.y * 128; i ? tctx.lineTo(x, y) : tctx.moveTo(x, y); } tctx.closePath(); tctx.fill(); };
    poly(BROW_L); poly(BROW_R);
    const ell = (cx, cy, a, b, rot) => { tctx.save(); tctx.translate(cx * 128, cy * 128); tctx.rotate(rot); tctx.beginPath(); tctx.ellipse(0, 0, a * 128, b * 128, 0, 0, Math.PI * 2); tctx.fill(); tctx.restore(); };
    for (const [i, j] of [[33, 133], [362, 263]]) { const a = lm[i], b = lm[j], d = Math.hypot(b.x - a.x, b.y - a.y); ell((a.x + b.x) / 2, (a.y + b.y) / 2, d * 0.78, d * 0.68, Math.atan2(b.y - a.y, b.x - a.x)); }
    { const a = lm[61], b = lm[291], t = lm[0], bo = lm[17], d = Math.hypot(b.x - a.x, b.y - a.y); const h = Math.max(Math.hypot(t.x - bo.x, t.y - bo.y), d * .34); ell((a.x + b.x + t.x + bo.x) / 4, (a.y + b.y + t.y + bo.y) / 4, d * 0.62, h * 0.82, Math.atan2(b.y - a.y, b.x - a.x)); }
    mctx.fillStyle = '#000'; mctx.fillRect(0, 0, 128, 128); mctx.filter = 'blur(3px)'; mctx.drawImage(tCv, 0, 0); mctx.filter = 'none'; maskDirty = true;
  };
  const paintLip = lm => { // 입술 외곽 랜드마크로 만든 입술 마스크 (입 안쪽·치아 제외, 512 해상도로 번짐 방지)
    lctx.filter = 'none'; lctx.fillStyle = '#000'; lctx.fillRect(0, 0, 512, 512);
    const lp = (ids, col) => { lctx.fillStyle = col; lctx.beginPath(); for (let i = 0; i < ids.length; i++) { const p = lm[ids[i]], x = p.x * 512, y = p.y * 512; i ? lctx.lineTo(x, y) : lctx.moveTo(x, y); } lctx.closePath(); lctx.fill(); };
    lp(LIP_OUT, '#fff'); lp(LIP_IN, '#000'); lipDirty = true;
  };;
  const updFace = lm => {
    const tgt = new Float32Array(24); let cx = 0, cy = 0;
    for (let i = 0; i < 12; i++) { const p = lm[JAW_IDS[i]]; tgt[i * 2] = p.x; tgt[i * 2 + 1] = p.y; cx += p.x; cy += p.y; }
    cx /= 12; cy /= 12;
    if (!jawCur) jawCur = { p: tgt.slice(), x: cx, y: cy }; else { for (let i = 0; i < 24; i++) jawCur.p[i] += (tgt[i] - jawCur.p[i]) * 0.38; jawCur.x += (cx - jawCur.x) * 0.38; jawCur.y += (cy - jawCur.y) * 0.38; }
    const ctr = ids => { let x = 0, y = 0; for (const i of ids) { x += lm[i].x; y += lm[i].y; } return [x / ids.length, y / ids.length]; };
    const el = ctr([33, 133, 159, 145]), er_ = ctr([362, 263, 386, 374]);
    const ar = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 1.777, eyeW = Math.hypot((lm[133].x - lm[33].x) * ar, lm[133].y - lm[33].y);
    gl.useProgram(pr); gl.uniform2fv(u.jc, jawCur.p); gl.uniform2f(u.jcen, jawCur.x, jawCur.y); gl.uniform2fv(u.ec, new Float32Array([el[0], el[1], er_[0], er_[1]])); gl.uniform1f(u.er, Math.max(0.025, eyeW));
    if (wrNow > 0.001 || bmNow > 0.001) paintMask(lm);
    if (lipNow > 0.001) paintLip(lm);
    faceTarget = 1;
  };
  const cl = (v, m) => Math.max(0, Math.min(m, +v || 0));
  const apply = (id, b, j, w, bm, ey, lp, lcol) => {
    last = [id, b, j, w, bm, ey, lp, lcol]; if (lost) return; // 끊긴 동안 바꾼 값은 돌아오면 적용
    const f = FX[id] || FX.none; gl.useProgram(pr);
    gl.uniform1f(u.sat, f.sat); gl.uniform1f(u.con, f.con); gl.uniform1f(u.bri, f.bri); gl.uniform1f(u.warm, f.warm); gl.uniform1f(u.sep, f.sep); gl.uniform1f(u.fade, f.fade); gl.uniform1f(u.gr, f.gr);
    gl.uniform1f(u.bty, cl(b, 100) / 100); gl.uniform1f(u.jaw, cl(j, 100) / 100 * 0.3); gl.uniform1f(u.wr, cl(w, 100) / 100); gl.uniform1f(u.blem, cl(bm, 100) / 100); gl.uniform1f(u.eye, cl(ey, 100) / 100 * 0.3); gl.uniform1f(u.lip, cl(lp, 100) / 100); gl.uniform3fv(u.fc, f.fc);
    if (lcol && lcol.length === 3) lipCol = lcol.slice(); gl.uniform3fv(u.lc, lipCol);
    wrNow = cl(w, 100) / 100; bmNow = cl(bm, 100) / 100; lipNow = cl(lp, 100) / 100;
    const nf = (+j || 0) > 0 || (+w || 0) > 0 || (+bm || 0) > 0 || (+ey || 0) > 0 || (+lp || 0) > 0;
    if (nf) ensureFace(); else { faceTarget = 0; jawCur = null; lastFaceAt = 0; } faceNeed = nf;
  };
  apply(fxId, bty, jaw, wr, blem, eye, lip, lipC);
  const draw = () => {
    if (dead || lost || video.readyState < 2) return; drawN++; lastVT2 = video.currentTime;
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return;
    if (resized || canvas.width !== w || canvas.height !== h) { resized = false; canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); gl.uniform2f(u.px, 1 / w, 1 / h); }
    const now = performance.now();
    if (faceNeed) {
      if (!fl && !faceLoading && (!faceFail || now - faceFail > 60000)) ensureFace();
      if (fl && now >= detNext && video.currentTime !== lastVT) {
        lastVT = video.currentTime; detN++; const t0 = performance.now();
        try { const ts = Math.max(Math.round(t0), (globalThis.__namuMpT || 0) + 1); globalThis.__namuMpT = ts; const r = fl.detectForVideo(video, ts); faceErr = 0; const lm = r && r.faceLandmarks && r.faceLandmarks[0]; if (lm && lm.length >= 468) { updFace(lm); lastFaceAt = t0; } else if (!lastFaceAt || t0 - lastFaceAt > 400) { faceTarget = 0; jawCur = null; lastFaceAt = 0; } } catch (e) { detErr = String(e && e.message || e); if (++faceErr >= 10) { const own = fl === visionL; dropFace(); if (own) faceFail = now; } }
        const cost = performance.now() - t0; if (detN > 1) costAvg = costAvg ? costAvg * 0.6 + cost * 0.4 : cost; detNext = performance.now() + Math.max(55, Math.min(600, (costAvg || 16) * 1.8)); // 첫 워밍업 시간은 빼고 최근 추론 속도에 맞춰 다음 감지 간격을 정함
      }
    }
    faceNow += (faceTarget - faceNow) * 0.22; if (faceNow < 0.002) faceNow = 0;
    gl.useProgram(pr); gl.uniform1f(u.face, faceNow);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    if (maskDirty) { maskDirty = false; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, maskTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mCv); }
    if (lipDirty) { lipDirty = false; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, lipTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, lCv); }
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(u.tm, now / 1000);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  const tick = () => { if (dead) return; draw(); if (video.requestVideoFrameCallback) vf = video.requestVideoFrameCallback(tick); else rf = requestAnimationFrame(tick); };
  if (video.requestVideoFrameCallback) vf = video.requestVideoFrameCallback(tick); else rf = requestAnimationFrame(tick);
  return { out, apply, face: () => ({ need: faceNeed, loaded: !!fl, now: faceNow, target: faceTarget, wr: wrNow, blem: bmNow, lip: lipNow, err: detErr, drawN, detN, vt: lastVT2, rs: video.readyState }), stop() {
    if (dead) return; dead = true; clearTimeout(lostT);
    try { if (vf && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(vf); } catch {} cancelAnimationFrame(rf);
    try { video.pause(); video.srcObject = null; } catch {} try { out.getTracks().forEach(t => t.stop()); } catch {}
    try { const lc = gl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext(); } catch {} try { box.remove(); } catch {}
  } };
}
class Camera {
  // h: call() 지금 통화, changed(), say(이유), dev() 고른 카메라, busy() 화면 공유 중인지, phone 휴대 기기인지, ui(작은 소리), fx()/bty() 저장한 필터
  constructor(ice, fixIce, h) {
    Object.assign(this, { ice, fixIce, h, mine: null, raw: null, pipe: null, pv: null, pvRaw: null, pc: null, their: null, rpc: null, ok: '', hid: '', n: 0, st: Date.now(), ofKey: '', ofSt: 0, ofV: -1, lv: 0, good: 0, stuck: 0, pcam: 0, pid: '', peerDec: null, peerEnc: null, useCodec: '', bad: {}, cc: null, ccBad: 0, ccBusy: false });
    const f = h.fx && h.fx(), b = h.bty && h.bty(), dv = (v, d) => v === null || v === undefined ? d : v; // 저장값이 없으면 '자연스럽게' 프리셋이 기본
    this.fx = FX[f] ? f : 'none'; this.bty = Math.max(0, Math.min(100, Math.round(+dv(b, 25) || 0)));
    const j = h.jaw && h.jaw(), w = h.wr && h.wr(), bm = h.blem && h.blem(), ey = h.eye && h.eye(), lp = h.lip && h.lip(), lc = h.lipC && h.lipC();
    this.jaw = Math.max(0, Math.min(JAW_MAX, Math.round(+dv(j, 85) || 0))); this.wr = Math.max(0, Math.min(100, Math.round(+dv(w, 20) || 0))); this.blem = Math.max(0, Math.min(100, Math.round(+dv(bm, 25) || 0))); this.eye = Math.max(0, Math.min(100, Math.round(+dv(ey, 50) || 0))); this.lip = Math.max(0, Math.min(100, Math.round(+dv(lp, 0) || 0))); this.lipC = hexRGB(dv(lc, '#e8665c'));
    setInterval(() => this.look(), 2500);
  }
  dc() { try { return (this.h.dec && this.h.dec()) || ['h264']; } catch { return ['h264']; } }
  ec() { try { const e = (this.h.enc && this.h.enc()) || []; return e.filter(k => this.okCodec(k)); } catch { return []; } }
  fallback(k) { if (!k || k === 'h264' || !this.okCodec(k)) return; this.bad[k] = Date.now(); this.useCodec = ''; try { this.send({ s: 'hi', cam: CAM, dc: this.dc(), ec: this.ec() }); } catch {} }
  okCodec(k) { return !(this.bad[k] && Date.now() - this.bad[k] < 36e5); }
  want() { const enc = this.ec(), dec = this.peerDec || []; return HCODES.filter(k => enc.includes(k) && dec.includes(k) && this.okCodec(k)); }
  fit(L, wanted) { const sc = c => { const m = String(c.mimeType || '').toLowerCase(), k = m.startsWith('video/') ? m.slice(6) : '', w = wanted.indexOf(k); if (w >= 0) return w; if (k === 'h264') return 10 + (/packetization-mode=0/.test(c.sdpFmtpLine || '') ? .5 : 0) + (/profile-level-id=64/i.test(c.sdpFmtpLine || '') ? 0 : /profile-level-id=4d/i.test(c.sdpFmtpLine || '') ? .1 : .2); if (k === 'vp8') return 20; if (k === 'vp9') return 21; if (k === 'rtx' || k === 'red' || k === 'ulpfec' || k === 'flexfec-03') return 30; return 25; }; return (L || []).slice().sort((a, b) => sc(a) - sc(b)); }
  /* ---------- 필터 ---------- */
  need() { return this.fx !== 'none' || this.bty > 0 || this.jaw > 0 || this.wr > 0 || this.blem > 0 || this.eye > 0 || this.lip > 0; }
  setFx(id) { id = FX[id] ? id : 'none'; this.fx = id; this.bty = FX[id].bty; this.fxChanged(); }
  setBty(v) { this.bty = Math.max(0, Math.min(100, Math.round(+v || 0))); this.fxChanged(); }
  setJaw(v) { this.jaw = Math.max(0, Math.min(JAW_MAX, Math.round(+v || 0))); this.fxChanged(); }
  setWr(v) { this.wr = Math.max(0, Math.min(100, Math.round(+v || 0))); this.fxChanged(); }
  setBlem(v) { this.blem = Math.max(0, Math.min(100, Math.round(+v || 0))); this.fxChanged(); }
  setEye(v) { this.eye = Math.max(0, Math.min(100, Math.round(+v || 0))); this.fxChanged(); }
  setLip(v) { this.lip = Math.max(0, Math.min(100, Math.round(+v || 0))); this.fxChanged(); }
  setLipC(hex) { this.lipC = hexRGB(hex); this.fxChanged(); }
  mk(raw) { const p = mkPipe(raw, this.fx, this.bty, this.jaw, this.wr, this.blem, this.eye, this.lip, this.lipC, () => this.plain(p)); return p; }
  plain(p) { // 필터가 아주 멈춤: 멈춘 화면 대신 원본을 보냄
    if (this.pv === p) { stopPipe(p); this.pv = null; } if (this.pipe !== p) return; this.pipe = null; const old = this.mine; this.mine = this.raw; if (this.tx && !this.paused && !this.away) this.tx.replaceTrack(this.mine.getVideoTracks()[0]).catch(() => {});
    stopPipe(p); if (old && old !== this.raw) old.getTracks().forEach(t => t.stop()); if (this.h.say) this.h.say('fx'); this.limit(true); this.h.changed(); }
  fxChanged() { // 카메라가 켜져 있으면 바로 반영, 꺼져 있으면 다음에 켤 때 적용
    if (!this.raw || !this.mine || this.paused || this.away) return;
    const oldPipe = this.pipe, oldMine = this.mine;
    if (this.need()) {
      if (this.pipe) { this.pipe.apply(this.fx, this.bty, this.jaw, this.wr, this.blem, this.eye, this.lip, this.lipC); return; } // 이미 그리고 있으면 값만 바꿈
      const pipe = this.mk(this.raw);
      if (!pipe) { this.fx = 'none'; this.bty = 0; if (this.h.say) this.h.say('fx'); return; }
      this.pipe = pipe; this.mine = pipe.out;
    } else {
      if (!this.pipe) return; // 필터 없음: 원본 그대로
      this.pipe = null; this.mine = this.raw;
    }
    if (this.tx) this.tx.replaceTrack(this.mine.getVideoTracks()[0]).catch(() => {});
    stopPipe(oldPipe); if (oldMine && oldMine !== this.raw && oldMine !== this.mine) oldMine.getTracks().forEach(t => t.stop());
    this.limit(true); this.h.changed();
  }
  preview(raw) { // 미리보기: 같은 원본이면 파이프를 유지하고, 슬라이더 값만 바꿈
    if (raw && this.pvRaw !== raw) { this.freePreview(); this.pvRaw = raw; }
    if (!this.pvRaw) return raw || null;
    if (!this.need()) { stopPipe(this.pv); this.pv = null; return this.pvRaw; }
    if (!this.pv) { const pipe = this.mk(this.pvRaw); if (!pipe) return this.pvRaw; this.pv = pipe; }
    else this.pv.apply(this.fx, this.bty, this.jaw, this.wr, this.blem, this.eye, this.lip, this.lipC);
    return this.pv.out;
  }
  freePreview() { stopPipe(this.pv); this.pv = null; if (this.pvRaw) { this.pvRaw.getTracks().forEach(t => t.stop()); this.pvRaw = null; } }
  freeStream(stream) { // 미리보기로 만든 스트림 정리 (통화 중인 내 카메라 스트림은 건드리지 않음)
    if ((this.pv && this.pv.out === stream) || (this.pvRaw && this.pvRaw === stream)) return this.freePreview();
    if (stream && stream !== this.mine && stream !== this.raw) stream.getTracks().forEach(t => t.stop());
  }
  c() { const c = this.h.call(); return c && c.st === 'on' && c.l ? c : null; }
  send(m) { const c = this.h.call(); if (c && c.l) c.l.send({ t: 'cm', id: c.id, ...m }); }
  check() { const c = this.c(); if (!c) { if (!this.h.call()) this.drop(); return; } const k = this.key(c); if (this.hid !== k) { this.hid = k; if (this.mine && this.pk !== k) this.shut(); this.send({ s: 'hi', cam: CAM, dc: this.dc(), ec: this.ec() }); } }
  key(c) { return `${c.id}:${c.at}:${c.l.dev.id}`; } // 방에 다시 들어오거나 다른 기기로 옮기면 새로 인사
  able() { const c = this.c(); return !!c && this.ok === c.id; }
  async open() { const d = this.h.dev(), q = SIZE[this.h.q()] || SIZE.auto, v = { width: { ideal: q[0] }, height: { ideal: q[1] }, frameRate: { ideal: 30, max: 30 } }; if (this.h.phone) v.facingMode = d === 'back' ? 'environment' : 'user'; else if (d) v.deviceId = { ideal: d }; const s = await navigator.mediaDevices.getUserMedia({ video: v, audio: false }), t = s.getVideoTracks()[0]; t.contentHint = 'motion'; return s; }
  async on() { // 누를 때만 켜짐
    const c = this.c(); if (!c || this.mine || this.opening) return; this.opening = true; for (let i = 0; i < 12 && !this.able() && this.c() === c; i++) { if (!(i % 3)) this.send({ s: 'hi', cam: CAM, dc: this.dc(), ec: this.ec() }); await new Promise(r => setTimeout(r, 400)); } if (!this.able()) { this.opening = false; const newPeer = (c.l && c.l.cam >= CAM) || this.pcam >= CAM; return this.h.say(newPeer ? 'slow' : 'old'); } let s; try { s = await this.open(); } catch (e) { console.warn('camera', e.name); this.opening = false; return this.h.say('no'); } this.opening = false;
    if (this.c() !== c) return s.getTracks().forEach(t => t.stop()); this.use(s); this.lv = 0; this.connect(); this.h.changed(); if (this.h.ui) this.h.ui('on'); }
  unuse() { // 카메라 장치와 필터를 잠시 놓음 (this.mine은 켜 둔 표시로 남김)
    const r = this.raw; stopPipe(this.pipe); this.pipe = null;
    if (this.mine && this.mine !== r) this.mine.getTracks().forEach(t => t.stop());
    if (r) r.getTracks().forEach(t => t.stop()); this.raw = null;
  }
  use(s) { // 새 카메라 원본을 받아 필터를 씌움 (필요 없으면 원본 그대로)
    const oldRaw = this.raw, oldMine = this.mine; stopPipe(this.pipe); this.pipe = null;
    if (oldMine && oldMine !== oldRaw) oldMine.getTracks().forEach(t => t.stop());
    if (oldRaw && oldRaw !== s) oldRaw.getTracks().forEach(t => t.stop());
    this.raw = s; s.getVideoTracks()[0].onended = () => { if (this.raw === s && !this.away) this.off(); };
    this.pipe = this.need() ? this.mk(s) : null; this.mine = this.pipe ? this.pipe.out : s;
  }
  async pause(on) { // 내가 누른 일시정지: 카메라를 놓고 아무것도 안 보냄. 앱이 뒤로 갈 때 쉬는 것(hold)과 따로
    if (!this.mine || this.opening || this.away || !!this.paused === on) return; if (on) { this.paused = true; if (this.tx) this.tx.replaceTrack(null).catch(() => {}); this.unuse(); this.send({ s: 'rest', on: true, p: 1 }); if (this.h.ui) this.h.ui('off'); return this.h.changed(); }
    this.paused = false; await this.swap(); if (this.mine) { this.send({ s: 'rest', on: false }); if (this.h.ui) this.h.ui('on'); } }
  off(tell = true) { this.paused = false; if (!this.mine) return; this.unuse(); if (this.mine) this.mine.getTracks().forEach(t => t.stop()); this.mine = null; this.shut(); if (tell) { this.send({ s: 'off' }); if (this.h.ui) this.h.ui('off'); } this.h.changed(); }
  shut() { clearTimeout(this.rt); if (this.pc) { this.pc.close(); this.pc = null; this.tx = null; } }
  drop() { if (!this.mine && !this.their && !this.rpc) return; this.off(false); if (this.rpc) this.rpc.close(); this.rpc = this.their = null; this.away = false; this.h.changed(); }
  nap(on) { this.rest = on; this.send({ s: 'nap', on }); } // 내가 안 보고 있을 때(동그란 아이콘) 상대가 카메라 영상을 잠깐 안 보내게
  part() { this.shut(); if (this.rpc) this.rpc.close(); this.rpc = this.their = null; this.resting = false; this.hid = this.ok = this.pk = ''; this.h.changed(); }
  keepLive() { // 방 유지: 상대가 나가도 내 카메라 송출은 끄지 않고 상대 쪽 연결만 정리 (돌아오면 자동 재연결)
    if (this.rpc) { try { this.rpc.close(); } catch {} this.rpc = null; }
    this.their = null; this.resting = false; this.restBy = false;
    this.shut(); this.hid = this.ok = this.pk = '';
    this.h.changed();
  } // 상대 기기만 바뀜: 내 카메라는 켜 둔 채 새 기기로 다시 보냄
  async connect() {
    this.shut(); const c = this.c(), tr = this.mine && this.mine.getVideoTracks()[0]; if (!c || !tr) return; this.pk = this.key(c); this.dim = false; const pc = this.pc = new RTCPeerConnection(this.ice), v = ++this.n; pc.pend = []; pc.v = v;
    const x = pc.addTransceiver(tr, { direction: 'sendonly', streams: [this.mine] }); this.tx = x.sender; { const w = this.want(); this.useCodec = w[0] || 'h264'; try { const L = RTCRtpSender.getCapabilities('video').codecs; x.setCodecPreferences(this.fit(L, w)); } catch {} }
    pc.onicecandidate = e => { if (e.candidate) this.send({ s: 'ice', v, to: 'r', c: this.fixIce(e.candidate.toJSON()) }); };
    pc.onconnectionstatechange = () => { if (this.pc !== pc) return; if (pc.connectionState === 'connected') this.limit(true); if (pc.connectionState === 'failed') { if (this.useCodec && this.useCodec !== 'h264') this.fallback(this.useCodec); clearTimeout(this.rt); this.rt = setTimeout(() => this.connect(), 3000); } };
    try { await pc.setLocalDescription(); if (this.pc !== pc) return; this.send({ s: 'offer', v, st: this.st, sdp: pc.localDescription.sdp }); if (this.paused || this.away) this.send({ s: 'rest', on: true, p: this.paused ? 1 : 0 }); } catch (e) { console.warn('cam offer', e.message); }
  }
  async limit(force) { const s = this.tx, i = Math.max(this.lv, this.h.busy() ? 1 : 0); const mul = (SIZE[this.h.q()] || SIZE.auto)[2]; if (!s || (!force && this.was === i)) return; this.was = i; const p = s.getParameters(), e = p.encodings && p.encodings[0]; if (!e) return; Object.assign(e, { active: !this.dim, maxBitrate: Math.round(STEP[i].br * mul), scaleResolutionDownBy: STEP[i].s, maxFramerate: STEP[i].f, priority: 'low', networkPriority: 'low' }); p.degradationPreference = 'balanced'; await s.setParameters(p).catch(x => console.warn('cam', x.message)); }
  async checkCodec(pc) { // AV1/H265가 연결은 됐는데 CPU/멈춤으로 불안정하면 다음 코덱으로 내려감
    if (this.ccBusy || pc !== this.pc) return; this.ccBusy = true;
    try { const S = [...(await pc.getStats()).values()], v = S.find(r => r.type === 'outbound-rtp' && r.kind === 'video'); if (pc !== this.pc || !v) return; const now = performance.now(), prev = this.cc; this.cc = { pc, f: v.framesEncoded || 0, at: now }; if (!prev || prev.pc !== pc) { this.ccBad = 0; return; }
      const bad = v.qualityLimitationReason === 'cpu' || (this.ccBad && this.cc.f <= prev.f); this.ccBad = bad ? this.ccBad + 1 : 0; if (this.ccBad >= 3) { const k = this.useCodec; this.ccBad = 0; this.fallback(k); if (this.useCodec !== k) this.connect(); }
    } catch {} finally { this.ccBusy = false; }
  }
  look() { const c = this.c(); if (c && this.ok !== c.id) this.send({ s: 'hi', cam: CAM, dc: this.dc(), ec: this.ec() }); // 인사나 영상 연결이 빠졌으면 다시 맞춤
    if (c && this.mine && this.ok === c.id && !(this.pc && this.pc.connectionState === 'connected')) { if (++this.stuck > 3) { this.stuck = 0; if (this.useCodec && this.useCodec !== 'h264') this.fallback(this.useCodec); this.connect(); } } else this.stuck = 0;
    if (c && this.mine && this.ok === c.id && !this.paused && !this.away && this.useCodec && this.useCodec !== 'h264' && this.pc && this.pc.connectionState === 'connected') this.checkCodec(this.pc); if (!c || !this.mine || !this.pc) return; if (c.gr || c.weak) { this.good = 0; if (this.lv < 2) this.lv++; } else if (++this.good >= 8 && this.lv) { this.lv--; this.good = 0; } this.limit(); } // 통화 상태가 나쁘면 카메라부터 줄임
  async swap() { // 앞뒤 바꾸기, 다른 카메라
    if (!this.mine || this.opening || this.paused) return; this.opening = true; try { if (this.h.phone) { this.away = true; this.unuse(); } const s = await this.open(); if (!this.mine) s.getTracks().forEach(t => t.stop()); else { this.use(s); if (this.tx) await this.tx.replaceTrack(this.mine.getVideoTracks()[0]).catch(() => {}); } } catch (e) { console.warn('camera', e.name); this.opening = this.away = false; this.off(); return this.h.say('no'); } this.opening = this.away = false; this.limit(true); this.h.changed(); }
  async hold(on) { // 앱이 뒤로 가면 카메라만 쉼
    if (!this.mine || this.paused) return; if (on) { if (this.away) return; this.away = true; if (this.tx) this.tx.replaceTrack(null).catch(() => {}); this.unuse(); return this.send({ s: 'rest', on: true }); } if (!this.away || this.opening) return; await this.swap(); if (this.mine) this.send({ s: 'rest', on: false }); }
  linked(l) { const c = this.c(); if (!c || c.l !== l) return; this.send({ s: 'hi' }); if (this.mine && !(this.pc && this.pc.connectionState === 'connected')) this.connect(); }
  async got(l, m) {
    const c = this.h.call(); if (!c || c.l !== l || m.id !== c.id) return; const s = m.s;
    if (s === 'hi') { const was = this.ok; if (this.pid !== c.id) { this.pid = c.id; this.pcam = 0; this.peerDec = null; this.peerEnc = null; } const cl = v => Array.isArray(v) ? v.filter(x => ['h264', 'h265', 'av1', 'vp9', 'vp8'].includes(x)) : null; if (cl(m.dc)) this.peerDec = cl(m.dc); if (cl(m.ec)) this.peerEnc = cl(m.ec); this.pcam = Math.max(this.pcam, +m.cam || 1); this.ok = c.id; if (!m.re) this.send({ s: 'hi', re: 1, cam: CAM, dc: this.dc(), ec: this.ec() }); const n = this.c(); if (this.mine && n && this.pk !== this.key(n)) this.connect(); if (was !== c.id) this.h.changed(); return; }
    if (s === 'nap') { this.dim = !!m.on; return this.limit(true); }
    if (s === 'off') { const had = !!this.their; if (this.rpc) this.rpc.close(); this.rpc = this.their = null; if (had && this.h.ui) this.h.ui('off'); return this.h.changed(); }
    if (s === 'rest') { const was = this.resting && this.restBy; this.resting = !!m.on; this.restBy = !!m.p; if (this.h.ui && was !== (this.resting && this.restBy) && (this.restBy || was)) this.h.ui(this.restBy ? 'off' : 'on'); return this.h.changed(); }
    try {
      if (s === 'offer') { if (m.st !== undefined && m.st !== null) { const st = +m.st, v = +m.v; if (!isFinite(st) || !isFinite(v)) return; const k = this.key(c); if (this.ofKey === k && (st < this.ofSt || (st === this.ofSt && v <= this.ofV))) return; this.ofKey = k; this.ofSt = st; this.ofV = v; } if (this.rpc) this.rpc.close(); const pc = this.rpc = new RTCPeerConnection(this.ice); pc.v = m.v; pc.pend = []; this.resting = false; pc.onicecandidate = e => { if (e.candidate) this.send({ s: 'ice', v: m.v, to: 's', c: this.fixIce(e.candidate.toJSON()) }); }; pc.ontrack = e => { if (this.rpc !== pc) return; const had = !!this.their; this.their = e.streams[0] || new MediaStream([e.track]); if (!had && this.h.ui) this.h.ui('on'); this.h.changed(); };
        await pc.setRemoteDescription({ type: 'offer', sdp: String(m.sdp) }); if (this.rpc !== pc) return; { const rr = this.peerEnc || [], dd = this.dc(), wr = HCODES.filter(k => rr.includes(k) && dd.includes(k) && this.okCodec(k)), tr = pc.getTransceivers()[0]; if (tr && RTCRtpReceiver.getCapabilities) try { tr.setCodecPreferences(this.fit(RTCRtpReceiver.getCapabilities('video').codecs, wr)); } catch {} } for (const x of pc.pend.splice(0)) { await pc.addIceCandidate(x).catch(() => {}); if (this.rpc !== pc) return; } await pc.setLocalDescription(); if (this.rpc !== pc) return; this.send({ s: 'answer', v: m.v, sdp: pc.localDescription.sdp }); if (this.rest) this.send({ s: 'nap', on: true }); }
      else if (s === 'answer') { const pc = this.pc; if (!pc || pc.v !== m.v || pc.signalingState !== 'have-local-offer') return; await pc.setRemoteDescription({ type: 'answer', sdp: String(m.sdp) }); for (const x of pc.pend.splice(0)) await pc.addIceCandidate(x).catch(() => {}); }
      else if (s === 'ice') { const pc = m.to === 'r' ? this.rpc : this.pc; if (!pc || pc.v !== m.v) return; if (pc.remoteDescription) await pc.addIceCandidate(m.c).catch(() => {}); else pc.pend.push(m.c); }
    } catch (e) { console.warn('cam', e.message); }
  }
}
window.Camera = Camera;
})();

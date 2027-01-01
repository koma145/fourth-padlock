// TextureFactory: every surface is painted on an offscreen canvas at load time.
// Each entry yields albedo (map), height (bumpMap) and roughness (roughnessMap).
import * as THREE from 'three';
let SIZE = 512, ANISO = 4;
export const setTextureQuality = (s, a) => { SIZE = s; ANISO = a; };

let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const range = (a, b) => a + R() * (b - a);
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const grey = v => `rgb(${v | 0},${v | 0},${v | 0})`;

// Tileable value noise, several octaves, 0..1
function noise(n, cells, oct = 4) {
  const out = new Float32Array(n * n); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++, cells *= 2, amp *= .5) {
    const g = new Float32Array(cells * cells).map(R); tot += amp;
    for (let y = 0; y < n; y++) {
      const fy = y / n * cells, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < n; x++) {
        const fx = x / n * cells, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
        const a = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * sx, b = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * sx;
        out[y * n + x] += (a + (b - a) * sy) * amp;
      }
    }
  }
  return out.map(v => v / tot);
}
let N1, N2, N3;
class Surface { // three aligned canvases drawn in a 0..1 space
  constructor(s = SIZE) { this.s = s; this.a = cv(s); this.b = cv(s); this.r = cv(s); this.c = [this.a, this.b, this.r].map(c => { const g = c.getContext('2d', { willReadFrequently: true }); g.scale(s, s); return g; }); }
  fill(al, bu, ro) { this.rect(0, 0, 1, 1, al, bu, ro); return this; }
  rect(x, y, w, h, al, bu, ro) { const v = [al, bu == null ? null : grey(bu), ro == null ? null : grey(ro)]; this.c.forEach((g, i) => { if (v[i]) { g.fillStyle = v[i]; g.fillRect(x, y, w, h); } }); return this; }
  // f(noiseA, noiseB, noiseC, x, y) -> [brightness multiplier, bump add, roughness add]
  grain(f) {
    const s = this.s, k = N1.length === s * s ? 1 : Math.sqrt(N1.length) / s, n = Math.sqrt(N1.length), d = this.c.map(g => g.getImageData(0, 0, s, s));
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const j = ((y * k) | 0) * n + ((x * k) | 0), i = (y * s + x) * 4, v = f(N1[j], N2[j], N3[j], x / s, y / s), t = v[3];
      for (let c = 0; c < 3; c++) { d[0].data[i + c] = d[0].data[i + c] * v[0] * (t ? t[c] : 1); d[1].data[i + c] += v[1]; d[2].data[i + c] += v[2]; }
    }
    this.c.forEach((g, i) => g.putImageData(d[i], 0, 0)); return this;
  }
  cracks(n, col = 'rgba(30,25,20,.5)') {
    for (let k = 0; k < n; k++) {
      let x = R(), y = R(), a = range(0, 6.28); const pts = [[x, y]];
      for (let i = 0; i < 26; i++) { a += range(-.7, .7); x += Math.cos(a) * .014; y += Math.sin(a) * .014; pts.push([x, y]); }
      this.c.forEach((g, i) => { g.strokeStyle = i ? (i === 1 ? '#222' : '#eee') : col; g.lineWidth = .0022; g.beginPath(); pts.forEach((p, j) => j ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); });
    } return this;
  }
  scratches(n) { const g = this.c[2]; for (let i = 0; i < n; i++) { g.strokeStyle = `rgba(210,210,210,${range(.06, .28)})`; g.lineWidth = .001; const x = R(), y = R(), a = R() * 6.28, l = range(.02, .16); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } return this; }
  set(rep = 1) {
    const t = [this.a, this.b, this.r].map((c, i) => { const x = new THREE.CanvasTexture(c); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(1 / rep, 1 / rep); x.anisotropy = ANISO; if (!i) x.colorSpace = THREE.SRGBColorSpace; return x; });
    return { map: t[0], bumpMap: t[1], roughnessMap: t[2] };
  }
}
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const S = Surface;

const paint = {
  // cream wall boards with brown grooves, as in the corridor video: 5 courses per 1.5 m
  cream() {
    const s = new S().fill('#d9c9a4', 170, 105);
    for (let i = 0; i < 5; i++) { const y = i / 5; s.rect(0, y, 1, .2, ['#dccda9', '#d6c59e', '#dacba6', '#d2c19a', '#ddcfad'][i], 170, 100 + i * 4); s.rect(0, y, 1, .012, '#6d4a34', 60, 210); s.rect(0, y + .012, 1, .006, '#eadcbc', 200, 90); s.rect((i * .37) % 1, y, .003, .2, '#a98d6b', 90, 190); }
    return s.grain((a, b, c, x, y) => { const st = Math.max(0, a - .55) * 1.5, pl = b > .715 ? 1 : 0; return [1 - st * .5 - (c - .5) * .14 - pl * .14, (c - .5) * 26 - pl * 45, st * 150 + (c - .5) * 50 + pl * 90, [1, 1 - st * .12, 1 - st * .32]]; }).cracks(5).set(1.5);
  },
  pink() { const s = new S().fill('#b9796a', 140, 200); return s.grain((a, b, c) => { const st = Math.max(0, a - .5) * 1.9, pl = b > .68; return [1 - st * .8 + (c - .5) * .25 + (pl ? .2 : 0), (c - .5) * 70 - (pl ? 50 : 0), 20, [1, 1, 1]]; }).cracks(9).set(2.5); },
  studio() { return new S().fill('#3a3f4b', 128, 205).grain((a, b, c) => [1 + (c - .5) * .18 - Math.max(0, a - .55) * .8, (c - .5) * 34, 0]).set(2); },
  concrete() {
    const s = new S().fill('#7c7a75', 140, 215); for (let i = 0; i < 220; i++) { const r = range(.001, .005); s.c[0].fillStyle = 'rgba(40,40,40,.35)'; s.c[1].fillStyle = '#333'; const x = R(), y = R(); for (const g of [s.c[0], s.c[1]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }
    return s.grain((a, b, c) => { const d = Math.max(0, a - .52) * 2.2; return [1 - d * .7 + (c - .5) * .35, (c - .5) * 60, -d * 130]; }).cracks(7).set(2);
  },
  slab() { return paint.concrete(); },
  ceil() { return new S().fill('#a9a395', 150, 225).grain((a, b, c) => { const d = Math.max(0, a - .55) * 2.6; return [1 - d * .55 + (c - .5) * .09, (c - .5) * 20 - (b > .72 ? 40 : 0), 0, [1, 1 - d * .1, 1 - d * .3]]; }).cracks(4).set(3); },
  trim() { return new S(256).fill('#c9bea4', 150, 150).grain((a, b, c) => [1 - Math.max(0, a - .5) * .7, (c - .5) * 20, 0]).set(1); },
  granite() {
    const s = new S().fill('#5b2c28', 128, 70), g = s.c[0]; const cols = ['#7d453d', '#3a1a19', '#241213', '#8f5a4e', '#a3776a', '#4a2320'];
    for (let i = 0; i < 9000; i++) { g.fillStyle = cols[R() * 6 | 0]; g.globalAlpha = range(.3, .9); const r = range(.001, .0052); g.beginPath(); g.ellipse(R(), R(), r, r * range(.5, 1), R() * 3, 0, 7); g.fill(); } g.globalAlpha = 1;
    return s.grain((a, b, c) => [1 - Math.max(0, a - .55) * .8, (c - .5) * 8, Math.max(0, a - .5) * 190 + (c - .5) * 30]).scratches(120).set(1);
  },
  // polished 60 cm corridor tiles, 4 x 4 per repeat
  tile() {
    const s = new S(SIZE * 2 > 1024 ? 1024 : SIZE * 2).fill('#57493b', 40, 230), n = 4, g = .0026;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = range(-7, 7); s.rect(i / n + g, j / n + g, 1 / n - 2 * g, 1 / n - 2 * g, `rgb(${203 + v},${194 + v},${175 + v})`, 160 + v, 34 + Math.abs(v) * 2); }
    return s.grain((a, b, c) => { const d = Math.max(0, a - .5) * 2.2; return [1 - d * .5 - Math.max(0, b - .62) * .9 + (c - .5) * .07, (c - .5) * 4, d * 150 + (c - .5) * 26, [1, 1 - d * .06, 1 - d * .16]]; }).scratches(420).cracks(2).set(2.4);
  },
  roomfloor() {
    const s = new S().fill('#4a3d33', 50, 220), n = 4, g = .004; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = range(-10, 10); s.rect(i / n + g, j / n + g, 1 / n - 2 * g, 1 / n - 2 * g, `rgb(${150 + v},${136 + v},${118 + v})`, 150, 90 + v * 2); }
    return s.grain((a, b, c) => { const d = Math.max(0, a - .48) * 2.4; return [1 - d * .6 + (c - .5) * .15, (c - .5) * 10, d * 140]; }).scratches(200).set(1.8);
  },
  wetfloor() {
    const s = new S().fill('#2c3533', 40, 120), n = 8, g = .007; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = range(-12, 12); s.rect(i / n + g, j / n + g, 1 / n - 2 * g, 1 / n - 2 * g, `rgb(${96 + v},${116 + v},${112 + v})`, 150, 60); }
    return s.grain((a, b, c) => { const w = a > .47 ? 1 : Math.max(0, 1 - (.47 - a) * 14); return [1 - w * .35, w * 12, w * -70 + (1 - w) * 90]; }).set(1.2);
  },
  bathwall() {
    const s = new S().fill('#6d756f', 60, 200), n = 8, g = .006; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = range(-8, 8); s.rect(i / n + g, j / n + g, 1 / n - 2 * g, 1 / n - 2 * g, `rgb(${176 + v},${190 + v},${182 + v})`, 165, 45); }
    return s.grain((a, b, c) => { const d = Math.max(0, a - .5) * 2.4; return [1 - d * .65, (c - .5) * 6, d * 160, [1, 1 - d * .12, 1 - d * .34]]; }).cracks(4).set(1.2);
  },
  // door veneer: horizontal grain with pale inlay lines, from the studio door in the video
  wood() { return veneer('#8f5b30', true); },
  woodv() { return veneer('#5a3820', false); },
  carpet() { const s = new S().fill('#23262e', 128, 245); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) s.rect(i / 2, j / 2, .5, .5, '#2a2e38', 128, 245); return s.grain((a, b, c, x, y) => { const k = Math.sin(x * 500) * Math.sin(y * 500); return [1 + k * .18 - Math.max(0, a - .55), k * 60, 0]; }).set(1.2); },
  paver() {
    const s = new S(SIZE * 2 > 1024 ? 1024 : SIZE * 2).fill('#3a322b', 30, 230), n = 8; const g = .006;
    for (let j = 0; j < n * 2; j++) for (let i = -1; i < n; i++) { const v = range(-16, 16), x = (i + (j % 2) * .5) / n; s.rect(x + g / 2, j / n / 2 + g / 2, 1 / n - g, 1 / n / 2 - g, `rgb(${126 + v},${110 + v},${94 + v})`, 150 + v, 190 + v); }
    return s.grain((a, b, c) => { const w = Math.max(0, Math.min(1, (a - .57) * 9)); return [1 - w * .4 + (c - .5) * .4, (c - .5) * 60 * (1 - w) - w * 30, -w * 175 + (c - .5) * 30]; }).set(3.2);
  },
  asphalt() { return new S().fill('#2b2b2d', 128, 200).grain((a, b, c) => { const w = Math.max(0, Math.min(1, (a - .6) * 6)), k = R(); return [1 + (k - .5) * .5 - w * .3, (k - .5) * 90 * (1 - w), -w * 170]; }).set(4); },
  metal() { const s = new S(256).fill('#a5a7a6', 128, 70), g = s.c[0]; for (let i = 0; i < 700; i++) { const x = R(); g.fillStyle = `rgba(${R() > .5 ? '255,255,255' : '30,30,30'},${range(.02, .1)})`; g.fillRect(x, 0, .003, 1); s.c[2].fillStyle = `rgba(${R() > .5 ? '200,200,200' : '20,20,20'},.1)`; s.c[2].fillRect(x, 0, .003, 1); } return s.grain((a, b, c) => [1 - Math.max(0, a - .5) * .8, 0, Math.max(0, a - .5) * 260]).set(1); },
  rust() { return new S(256).fill('#4b4038', 128, 170).grain((a, b, c) => { const r = a > .5 ? 1 : 0; return [1 + (c - .5) * .6, (c - .5) * 90, r * 60, r ? [1.35, .85, .6] : [1, 1, 1]]; }).set(1); },
  fabric() { return new S(256).fill('#dddddd', 128, 240).grain((a, b, c, x, y) => { const k = Math.sin(x * 400) + Math.sin(y * 400); return [1 + k * .05 - Math.max(0, a - .5) * 1.1, k * 30 + (b - .5) * 120, 0, [1, .97, .9]]; }).set(.8); },
  rubble() { return paint.concrete(); },
  bark() { return new S(256).fill('#3d2f25', 128, 235).grain((a, b, c, x) => { const k = Math.sin(x * 70 + a * 14); return [1 + k * .35, k * 90, 0]; }).set(1); },
  flesh() {
    return new S().fill('#675b57', 128, 105).grain((a, b, c) => { const v = Math.abs(b - .5) < .018 ? 1 : 0, d = Math.max(0, a - .5) * 2.2, f = Math.abs(a - .47) < .01 ? 1 : 0; return [1 - d * .6 - v * .35 - f * .2 + (c - .5) * .4, (c - .5) * 110 + v * 50 - f * 90, d * -60 + (c - .5) * 70, [1 + v * .1, 1 - d * .25 - v * .3, 1 - d * .28 - v * .18]]; }).set(1);
  },
};
function veneer(col, horiz) {
  const s = new S(SIZE), n = s.s, c = new THREE.Color(col).convertLinearToSRGB(), base = [c.r * 255, c.g * 255, c.b * 255];
  s.fill(`rgb(${base.map(v => v | 0)})`, 140, 120);
  s.grain((a, b, d, x, y) => { const u = horiz ? y : x, v = horiz ? x : y, k = Math.sin((u * 46 + Math.sin(v * 6.283) * .35 + a * 3.2) * 6.283), f = Math.sin(u * 900 + b * 40); return [1 + k * .13 + f * .07 - Math.max(0, a - .58) * 1.2, k * 12 + f * 9, k * 22 + Math.max(0, a - .5) * 120]; });
  if (horiz) for (let i = 0; i < 4; i++) s.rect(.0, i / 4, 1, .006, '#cfae7d', 90, 60); else for (let i = 0; i < 4; i++) s.rect(i / 4, 0, .007, 1, '#1c110a', 30, 200);
  return s.set(horiz ? 1.1 : .8);
}
const cache = {};
export const TextureFactory = {
  init() { const n = SIZE; N1 = noise(n, 4, 5); N2 = noise(n, 6, 5); N3 = noise(n, 64, 2); },
  get(name) { return cache[name] ??= (paint[name] || paint.concrete)(); },
  names: Object.keys(paint),
};

// ---------- drawn labels, screens and façades ----------
export function canvasTex(w, h, draw) { const c = cv(w, h); draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; }
const centre = (g, txt, x, y, font, col) => { g.font = font; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, x, y); };
export function signTex(kind, text) {
  if (kind === 'num') return canvasTex(128, 76, (g, w, h) => { g.fillStyle = '#4c3a26'; g.fillRect(0, 0, w, h); g.fillStyle = '#b59a63'; g.fillRect(6, 6, w - 12, h - 12); centre(g, text, w / 2, h / 2 + 2, 'bold 44px Georgia', '#2a1c0e'); });
  if (kind === 'studio') return canvasTex(512, 142, (g, w, h) => { g.fillStyle = '#14161b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c8553d'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); centre(g, 'STUDIO', w / 2 + 24, h / 2 + 4, '600 82px Trebuchet MS', '#efe6d6'); g.fillStyle = '#e0392b'; g.beginPath(); g.arc(70, h / 2, 17, 0, 7); g.fill(); });
  if (kind === 'closed') return canvasTex(512, 256, (g, w, h) => { g.fillStyle = '#c99b16'; g.fillRect(0, 0, w, h); g.fillStyle = '#14120c'; g.fillRect(14, 14, w - 28, h - 28); centre(g, 'NO ENTRY', w / 2, 92, 'bold 84px Arial', '#e8b71f'); centre(g, 'Floors 2 and 3 unsafe', w / 2, 178, '36px Arial', '#e8dcb4'); });
  if (kind === 'lift') return canvasTex(384, 486, (g, w, h) => { g.fillStyle = '#7a1f1f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d9b9a8'; g.lineWidth = 4; g.strokeRect(12, 12, w - 24, h - 24); ['LIFT NOTICE', '', 'No more than', '5 people', 'at one time.', '', 'The lift is loud.', 'It will be heard.'].forEach((t, i) => centre(g, t, w / 2, 66 + i * 50, (i ? '' : 'bold ') + (i ? 34 : 42) + 'px Georgia', '#f1e3d6')); });
  return canvasTex(512, 170, (g, w, h) => { g.fillStyle = '#7a1f1f'; g.fillRect(0, 0, w, h); g.fillStyle = '#e9ddc9'; g.fillRect(0, 0, w, 44); centre(g, 'WELCOME', w / 2, 108, 'bold 74px Georgia', '#f4e7d2'); });
}
export const screenTex = kind => canvasTex(384, 224, (g, w, h) => {
  const r = (x, y, a, b, c) => { g.fillStyle = c; g.fillRect(x, y, a, b); };
  r(0, 0, w, h, '#15171c'); r(0, 0, w, 14, '#262a33');
  if (kind === 'edit' || kind === 'audio') {
    if (kind === 'edit') { r(70, 22, 190, 104, '#06080c'); const q = g.createLinearGradient(70, 22, 260, 126); q.addColorStop(0, '#27405c'); q.addColorStop(1, '#a5542f'); g.fillStyle = q; g.fillRect(76, 28, 178, 92); r(8, 22, 54, 104, '#20242c'); r(268, 22, 108, 104, '#20242c'); }
    const cols = ['#4f7fc4', '#8a5fc0', '#3f9c7a', '#c28a3b', '#3f9c7a'], y0 = kind === 'edit' ? 136 : 24, rows = kind === 'edit' ? 5 : 11;
    for (let t = 0; t < rows; t++) { let x = 8 + R() * 20; while (x < w - 12) { const l = range(18, 74); r(x, y0 + t * 17, Math.min(l, w - 8 - x), 13, cols[t % 5]); if (t > 1) for (let i = 0; i < l - 4; i += 3) r(x + i + 2, y0 + 6 + t * 17 - R() * 5, 1, 1 + R() * 9, '#0009'); x += l + range(2, 16); } }
    r(190, y0 - 6, 2, h, '#ff5040');
  } else if (kind === 'grade') { for (let i = 0; i < 3; i++) { g.strokeStyle = '#8a93a5'; g.lineWidth = 3; g.beginPath(); g.arc(70 + i * 122, 168, 40, 0, 7); g.stroke(); g.fillStyle = ['#d76b4a', '#62b47a', '#5b86d8'][i]; g.beginPath(); g.arc(70 + i * 122 + range(-16, 16), 168 + range(-16, 16), 6, 0, 7); g.fill(); } for (let i = 0; i < 360; i++) { const v = 62 + Math.sin(i * .04) * 20; r(12 + i, v - R() * 30, 1, 2, '#63d08a'); } }
  else if (kind === 'render') { centre(g, 'Rendering 73%', w / 2, 88, 'bold 30px Arial', '#dfe5ef'); r(50, 120, 284, 16, '#2b303b'); r(50, 120, 207, 16, '#d8683f'); centre(g, 'scene_04 / night yard', w / 2, 166, '18px Arial', '#8d97a8'); }
  else { r(8, 22, 26, 194, '#232730'); r(300, 22, 76, 194, '#232730'); r(56, 30, 226, 180, '#e7e1d3'); if (kind === 'design') { g.fillStyle = '#c8553d'; g.beginPath(); g.arc(210, 96, 46, 0, 7); g.fill(); r(70, 120, 120, 16, '#1e2a3a'); r(70, 144, 84, 8, '#6b7482'); r(70, 158, 100, 8, '#6b7482'); } else if (kind === 'logo') { g.strokeStyle = '#1e2a3a'; g.lineWidth = 12; g.beginPath(); g.arc(169, 116, 48, .5, 5.4); g.stroke(); } else { centre(g, 'Aa', 169, 104, 'bold 92px Georgia', '#1e2a3a'); r(90, 168, 160, 8, '#6b7482'); } for (let i = 0; i < 9; i++) r(308, 32 + i * 20, 60, 12, '#333945'); }
});
// one 4 m bay, three storeys: arched openings, balustrades, mouldings
export const facadeTex = lit => canvasTex(256, 672, (g, w, h) => {
  const f = h / 3; g.fillStyle = '#8f5d55'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 3; k++) {
    const y = k * f; g.fillStyle = '#a8736a'; g.fillRect(0, y, w, 20); g.fillStyle = '#5d3a36'; g.fillRect(0, y + 20, w, 5);
    g.fillStyle = '#0b0c12'; g.beginPath(); g.moveTo(44, y + f - 18); g.lineTo(44, y + 92); g.bezierCurveTo(50, y + 44, 206, y + 44, 212, y + 92); g.lineTo(212, y + f - 18); g.fill();
    if (lit && k === 1) { g.fillStyle = 'rgba(255,176,92,.5)'; g.fillRect(70, y + 96, 50, 80); }
    g.strokeStyle = '#b9857a'; g.lineWidth = 7; g.stroke();
    g.fillStyle = '#a8736a'; g.fillRect(30, y + f - 74, w - 60, 9); for (let i = 0; i < 11; i++) g.fillRect(50 + i * 15.4, y + f - 66, 7, 46); g.fillRect(30, y + f - 22, w - 60, 10);
    g.fillStyle = '#9b665d'; g.fillRect(0, y + 20, 26, f); g.fillRect(w - 26, y + 20, 26, f);
  }
  for (let i = 0; i < 46; i++) { const x = R() * w, q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(20,10,10,.32)'); q.addColorStop(range(.2, .9), 'rgba(20,10,10,0)'); g.fillStyle = q; g.fillRect(x, 0, range(2, 14), h); }
});
export const tapeTex = () => { const t = canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#d9a514'; g.fillRect(0, 0, w, h); g.fillStyle = '#15120a'; for (let i = -1; i < 9; i++) { g.beginPath(); g.moveTo(i * 32, h); g.lineTo(i * 32 + 16, h); g.lineTo(i * 32 + 32, 0); g.lineTo(i * 32 + 16, 0); g.fill(); } }); t.wrapS = THREE.RepeatWrapping; return t; };
export const leafTex = () => canvasTex(256, 256, (g, w) => { for (let i = 0; i < 420; i++) { const a = R() * 7, r = Math.sqrt(R()) * 112, v = range(20, 62); g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(R() * 7); g.fillStyle = `rgb(${v * .6 | 0},${v | 0},${v * .5 | 0})`; g.beginPath(); g.ellipse(0, 0, range(8, 15), range(3, 6), 0, 0, 7); g.fill(); g.restore(); } });
export const softTex = (inner = 'rgba(255,255,255,1)') => canvasTex(128, 128, (g, w) => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, inner); q.addColorStop(.35, inner.replace(/[\d.]+\)$/, '.35)')); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, w, w); });
export const cookieTex = () => canvasTex(256, 256, (g, w) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, w); const q = g.createRadialGradient(128, 128, 0, 128, 128, 126); [[0, '#fff'], [.22, '#fff6e4'], [.36, '#b9aa92'], [.5, '#857a69'], [.78, '#5c5548'], [.95, '#221f1a'], [1, '#000']].forEach(s => q.addColorStop(...s)); g.fillStyle = q; g.fillRect(0, 0, w, w); g.globalAlpha = .1; for (let i = 1; i < 9; i++) { g.strokeStyle = i % 2 ? '#000' : '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(128 + i * .7, 128, i * 13, 0, 7); g.stroke(); } });

// The creature (one sculpted skinned mesh), the survivors and the held flashlight.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TextureFactory as TF, softTex, canvasTex } from './textures.js';
export const COLORS = [['Red', '#ff3b35'], ['Blue', '#2f8dff'], ['Yellow', '#ffd21f'], ['Green', '#2fd866'], ['Purple', '#b05cff'], ['Orange', '#ff8a1f']];
const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;

// ---------- creature ----------
const J = { hips: [0, 1.28, 0], spine: [0, 1.5, .03], chest: [0, 1.74, .05], neck: [0, 2.1, -.01], head: [0, 2.24, -.09], jaw: [0, 2.235, -.13] };
const PAR = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', jaw: 'head' };
for (const [s, n] of [[-1, 'L'], [1, 'R']]) Object.assign(J, { ['arm' + n]: [s * .23, 2.0, .03], ['fore' + n]: [s * .44, 1.5, .06], ['hand' + n]: [s * .58, .98, .0], ['thigh' + n]: [s * .11, 1.24, 0], ['shin' + n]: [s * .15, .66, -.05], ['foot' + n]: [s * .16, .09, .05] }),
  Object.assign(PAR, { ['arm' + n]: 'chest', ['fore' + n]: 'arm' + n, ['hand' + n]: 'fore' + n, ['thigh' + n]: 'hips', ['shin' + n]: 'thigh' + n, ['foot' + n]: 'shin' + n });
const NAMES = Object.keys(J), BI = Object.fromEntries(NAMES.map((n, i) => [n, i]));
function prims() {
  const P = [], c = (b, a, e, ra, rb) => P.push({ b: BI[b], a, e, ra, rb });
  c('hips', [-.07, 1.27, 0], [.07, 1.27, 0], .09, .09); c('hips', [-.09, 1.34, -.03], [-.03, 1.2, -.04], .035, .05); c('hips', [.09, 1.34, -.03], [.03, 1.2, -.04], .035, .05);
  c('spine', [0, 1.3, .02], [0, 1.58, .04], .078, .072);
  c('chest', [-.06, 1.68, .03], [-.09, 1.94, .03], .085, .105); c('chest', [.06, 1.68, .03], [.09, 1.94, .03], .085, .105); c('chest', [0, 1.72, -.03], [0, 1.94, -.05], .05, .055);
  c('chest', [-.22, 2.01, .03], [0, 2.04, .05], .05, .065); c('chest', [.22, 2.01, .03], [0, 2.04, .05], .05, .065); c('chest', [-.16, 1.98, -.05], [-.02, 1.96, -.09], .017, .02); c('chest', [.16, 1.98, -.05], [.02, 1.96, -.09], .017, .02);
  for (let i = 0; i < 9; i++) c(i < 3 ? 'spine' : 'chest', [0, 1.34 + i * .083, .105 + Math.sin(i * .4) * .035], [0, 1.36 + i * .083, .13 + Math.sin(i * .4) * .035], .021, .016);
  c('neck', [0, 2.04, .03], [0, 2.22, -.05], .05, .043); c('neck', [-.07, 2.05, 0], [-.03, 2.2, -.05], .016, .013); c('neck', [.07, 2.05, 0], [.03, 2.2, -.05], .016, .013);
  c('head', [0, 2.33, -.1], [0, 2.43, -.01], .094, .098); c('head', [0, 2.3, -.15], [0, 2.25, -.19], .062, .047); c('head', [-.05, 2.36, -.175], [.05, 2.36, -.175], .026, .026); c('head', [-.06, 2.27, -.145], [-.035, 2.24, -.18], .024, .02); c('head', [.06, 2.27, -.145], [.035, 2.24, -.18], .024, .02);
  c('jaw', [-.055, 2.2, -.09], [-.02, 2.125, -.185], .021, .02); c('jaw', [.055, 2.2, -.09], [.02, 2.125, -.185], .021, .02); c('jaw', [-.02, 2.12, -.185], [.02, 2.12, -.185], .024, .024);
  for (const [s, n] of [[-1, 'L'], [1, 'R']]) {
    c('arm' + n, [s * .23, 2.0, .03], [s * .33, 1.76, .045], .056, .046); c('arm' + n, [s * .33, 1.76, .045], [s * .44, 1.5, .06], .046, .031); c('fore' + n, [s * .44, 1.5, .06], [s * .48, 1.34, .05], .038, .041); c('fore' + n, [s * .48, 1.34, .05], [s * .58, .98, 0], .041, .022);
    c('hand' + n, [s * .58, .98, 0], [s * .605, .87, -.01], .028, .04);
    c('thigh' + n, [s * .11, 1.24, 0], [s * .135, .95, -.03], .078, .064); c('thigh' + n, [s * .135, .95, -.03], [s * .15, .66, -.05], .064, .04); c('shin' + n, [s * .15, .67, -.065], [s * .15, .63, -.055], .045, .043); c('shin' + n, [s * .15, .64, -.04], [s * .155, .46, .012], .038, .047); c('shin' + n, [s * .155, .46, .012], [s * .16, .09, .05], .047, .025);
    c('foot' + n, [s * .16, .06, .09], [s * .17, .035, -.13], .034, .03);
  }
  return P;
}
function segD(p, q) { const bx = q.e[0] - q.a[0], by = q.e[1] - q.a[1], bz = q.e[2] - q.a[2], ax = p[0] - q.a[0], ay = p[1] - q.a[1], az = p[2] - q.a[2], t = Math.max(0, Math.min(1, (ax * bx + ay * by + az * bz) / (bx * bx + by * by + bz * bz))); return Math.hypot(ax - bx * t, ay - by * t, az - bz * t) - (q.ra + (q.rb - q.ra) * t); }
const ell = (p, c, r) => (Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]) - 1) * Math.min(...r);
const MOUTH = [[0, 2.185, -.2], [.036, .052, .075]], EYES = [[-.043, 2.325, -.2], [.043, 2.325, -.2]];
function field(P, p) {
  const k = .034; let d = 1; for (const q of P) { const a = p[1] - Math.max(q.a[1], q.e[1]), b = Math.min(q.a[1], q.e[1]) - p[1]; if (a > .25 || b > .25) continue; const e = segD(p, q), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * .25; }
  if (p[1] > 1.56 && p[1] < 1.98 && Math.abs(p[0]) < .22) { const w = Math.min(1, (p[1] - 1.56) * 12, (1.98 - p[1]) * 12), side = Math.min(1, Math.abs(p[0]) * 14); d += Math.sin((p[1] + Math.abs(p[0]) * .55 - p[2] * .3) * 105) * .0085 * w * side; }
  d += (Math.sin(p[0] * 61 + p[1] * 23) * Math.sin(p[1] * 47 + p[2] * 31) * Math.sin(p[2] * 53)) * .0035;
  if (p[1] > 2.05) { d = Math.max(d, -ell(p, ...MOUTH)); for (const e of EYES) d = Math.max(d, -(Math.hypot(p[0] - e[0], (p[1] - e[1]) * 1.15, p[2] - e[2]) - .031)); }
  return d;
}
function sculpt(res) { // surface nets over the distance field, then automatic skin weights
  const P = prims(), lo = [-.72, 0, -.3], n = [Math.ceil(1.44 / res), Math.ceil(2.58 / res), Math.ceil(.56 / res)], [nx, ny, nz] = n.map(v => v + 1), F = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[id(i, j, k)] = field(P, [lo[0] + i * res, lo[1] + j * res, lo[2] + k * res]);
  const pos = [], ix = [], vid = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0, c = 0, x = 0, y = 0, z = 0; const v = []; for (let q = 0; q < 8; q++) { v[q] = F[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (v[q] < 0) m |= 1 << q; } if (!m || m === 255) continue;
    for (const [a, b] of EDGES) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; c++; }
    vid[id(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / c) * res, lo[1] + (j + y / c) * res, lo[2] + (k + z / c) * res);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[id(i, j, k)] < 0; [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach(([dx, dy, dz], ax) => { const b = F[id(i + dx, j + dy, k + dz)] < 0; if (a === b) return; const q = ax === 0 ? [[0, -1, -1], [0, 0, -1], [0, 0, 0], [0, -1, 0]] : ax === 1 ? [[-1, 0, -1], [-1, 0, 0], [0, 0, 0], [0, 0, -1]] : [[-1, -1, 0], [0, -1, 0], [0, 0, 0], [-1, 0, 0]], w = q.map(o => vid[id(i + o[0], j + o[1], k + o[2])]); if (w.includes(-1)) return; a ? ix.push(w[0], w[1], w[2], w[0], w[2], w[3]) : ix.push(w[0], w[2], w[1], w[0], w[3], w[2]); });
  }
  const N = pos.length / 3, si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), col = new Float32Array(N * 3), uv = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const p = pos.slice(i * 3, i * 3 + 3), best = new Float32Array(NAMES.length).fill(9); for (const q of P) best[q.b] = Math.min(best[q.b], Math.max(0, segD(p, q))); const s = [...best].map((d, b) => [Math.exp(-d * 75), b]).sort((a, b) => b[0] - a[0]).slice(0, 4), t = s.reduce((a, b) => a + b[0], 0); s.forEach(([w, b], k) => { si[i * 4 + k] = b; sw[i * 4 + k] = w / t; });
    const e = .03, occ = Math.max(0, Math.min(1, .5 + (field(P, [p[0] * 1.0 + Math.sign(p[0]) * e * .5, p[1] + .01, p[2] + (p[2] > .02 ? e : -e)])) * 16)); let c = .42 + occ * .58, r = 1, g = .93, b = .88;
    if (p[1] > 2.05) { const mo = ell(p, MOUTH[0], MOUTH[1].map(v => v * 1.25)); if (mo < .004) { r = .42; g = .05; b = .04; c *= .6; } for (const q of EYES) if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < .043) c *= .12; }
    const ext = Math.max(0, Math.min(1, (1.25 - p[1]) * 1.1)) * (Math.abs(p[0]) > .36 ? 1 : .45); c *= 1 - ext * .72; col.set([r * c, g * c, b * c], i * 3); uv.set([(p[0] + p[2]) * 1.7, p[1] * 1.7], i * 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
function rigid(g, bone, c) { g = g.index ? g : g; const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), co = new Float32Array(n * 3); for (let i = 0; i < n; i++) { si[i * 4] = BI[bone]; sw[i * 4] = 1; co.set(c, i * 3); } g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('color', new THREE.BufferAttribute(co, 3)); return g; }
const limb = (a, b, r0, r1) => { const d = V(...b).sub(V(...a)), g = new THREE.CylinderGeometry(r1, r0, d.length(), 7, 2); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return g; };

export class Creature {
  constructor(hi) {
    const parts = [sculpt(hi ? .0185 : .027)], nail = [.05, .04, .035], skin = [.2, .17, .16], bone = [1.25, 1.1, .8];
    for (const [s, n] of [[-1, 'L'], [1, 'R']]) {
      for (let i = 0; i < 4; i++) { const z = -.045 + i * .028, a = [s * .605, .86, z], b = [s * (.625 + .012 * i), .7 - (i % 3) * .012, z * 1.7 - .02], c = [s * (.615 + .01 * i), .55 - (i === 1 ? .03 : 0), z * 2 - .05], d = [s * .6, .44 - (i === 1 ? .04 : 0), z * 2.1 - .1]; parts.push(rigid(limb(a, b, .0145, .012), 'hand' + n, skin), rigid(new THREE.SphereGeometry(.0155, 7, 6).translate(...b), 'hand' + n, skin), rigid(limb(b, c, .012, .009), 'hand' + n, skin), rigid(limb(c, d, .0095, .0012), 'hand' + n, nail)); }
      parts.push(rigid(limb([s * .58, .9, -.04], [s * .55, .77, -.1], .014, .011), 'hand' + n, skin), rigid(limb([s * .55, .77, -.1], [s * .545, .67, -.135], .01, .0012), 'hand' + n, nail));
      for (let i = 0; i < 3; i++) parts.push(rigid(limb([s * .17 + (i - 1) * .026, .035, -.13], [s * .17 + (i - 1) * .04, .012, -.24], .014, .002), 'foot' + n, nail));
    }
    for (let i = 0; i < 9; i++) { const t = (i - 4) / 4, x = t * .034, z = -.222 + t * t * .034; parts.push(rigid(limb([x, 2.238, z], [x * .95, 2.198 - (i % 2) * .008, z + .002], .0052, .0006), 'head', bone), rigid(limb([x * .85, 2.138, z + .02], [x * .85, 2.176 + (i % 3) * .006, z + .014], .0048, .0006), 'jaw', bone)); }
    for (let i = 0; i < 26; i++) { const t = (i / 25 - .5) * 2.5, a = [Math.sin(t) * .092, 2.45 - Math.abs(t) * .03, .0 + Math.cos(t) * .068]; parts.push(rigid(limb(a, [a[0] * 1.5 + Math.sin(i * 9) * .03, 2.1 - (i * 37 % 10) * .018, a[2] + .07 + Math.cos(i * 5) * .02], .0035, .0007), 'head', [.03, .028, .03])); }
    const geo = mergeGeometries(parts.map(g => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'].includes(k)) q.deleteAttribute(k); return q; }));
    const t = TF.get('flesh'), m = new THREE.MeshPhysicalMaterial({ ...t, vertexColors: true, bumpScale: 2.2, roughness: .85, sheen: .25, sheenColor: new THREE.Color(0x59322c), clearcoat: .22, clearcoatRoughness: .42 });
    this.bones = {}; for (const n of NAMES) { const b = this.bones[n] = new THREE.Bone(), p = PAR[n] ? J[PAR[n]] : [0, 0, 0]; b.position.set(J[n][0] - p[0], J[n][1] - p[1], J[n][2] - p[2]); if (PAR[n]) this.bones[PAR[n]].add(b); }
    const mesh = this.mesh = new THREE.SkinnedMesh(geo, m); mesh.add(this.bones.hips); mesh.bind(new THREE.Skeleton(NAMES.map(n => this.bones[n]))); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    this.root = new THREE.Group(); this.root.add(mesh); this.eyes = [];
    const gl = softTex('rgba(255,90,30,1)'); for (const e of EYES) { const o = new THREE.Mesh(new THREE.SphereGeometry(.0125, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 1.5, .35) })); o.position.set(e[0] - J.head[0], e[1] - J.head[1], e[2] - J.head[2] + .004); this.bones.head.add(o); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: gl, color: 0xff6a28, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .8 })); s.scale.setScalar(.15); s.position.copy(o.position); s.position.z -= .03; this.bones.head.add(s); this.eyes.push(s); }
    this.ph = 0; this.cur = {}; this.p = V(0, 0, 0); this.yaw = 0; this.first = true; this.t = 0; this.act = 'walk'; this.at = 0;
  }
  update(dt, c, hyper) {
    const P = V(c[0], c[1], c[2]); if (this.first || P.distanceTo(this.p) > 4) { this.p.copy(P); this.yaw = c[3]; this.first = false; }
    const o = this.p.clone(), k = 1 - Math.exp(-dt * 11); this.p.lerp(P, k); let d = (c[3] - this.yaw) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; this.yaw += d * k; this.root.position.copy(this.p); this.root.rotation.y = this.yaw; const v = Math.hypot(this.p.x - o.x, this.p.z - o.z) / Math.max(dt, .001); this.speed = v;
    this.t += dt; if (c[4] !== this.act) { this.act = c[4]; this.at = 0; } this.at += dt; const A = this.act, run = A === 'run'; this.ph += v * dt * (run ? 2.15 : 2.75);
    const s = Math.sin(this.ph), co = Math.cos(this.ph), mv = Math.min(1, v / .8), t = this.t, tw = Math.sin(t * 1.7) * Math.sin(t * .9) > .72 ? Math.sin(t * 47) * .16 : 0, br = Math.sin(t * 2.1) * .02;
    const am = (run ? .95 : A === 'stalk' ? .5 : .46) * mv, lean = run ? -.62 : A === 'stalk' ? -.5 : -.2; const T = {
      hips: [lean * .3, s * .09 * mv, co * .05 * mv], spine: [lean * .5 + br, 0, 0], chest: [lean * .35 + br, -s * .17 * mv, 0], neck: [-lean * .45 + .05, 0, tw], head: [-lean * .62, Math.sin(t * .8) * .25 * (run ? 0 : 1) + tw, Math.sin(t * .53) * .18 - tw], jaw: [-.12 - (run ? .42 : 0) + Math.sin(t * 3) * .05, 0, 0],
      thighL: [s * am + (A === 'stalk' ? .35 : .08), 0, 0], thighR: [-s * am + (A === 'stalk' ? .35 : .08), 0, 0], shinL: [-Math.max(0, co) * am * 1.5 - (A === 'stalk' ? .6 : .1), 0, 0], shinR: [-Math.max(0, -co) * am * 1.5 - (A === 'stalk' ? .6 : .1), 0, 0], footL: [A === 'stalk' ? .25 : .05 + Math.max(0, -s) * .3 * mv, 0, 0], footR: [A === 'stalk' ? .25 : .05 + Math.max(0, s) * .3 * mv, 0, 0],
      armL: [-s * am * .55 - lean * .7, 0, .05], armR: [s * am * .55 - lean * .7, 0, -.05], foreL: [.2, 0, 0], foreR: [.2, 0, 0], handL: [.1 + Math.sin(t * 2.3) * .1, 0, 0], handR: [.1 + Math.sin(t * 2.7) * .1, 0, 0],
    }; let drop = A === 'stalk' ? .1 : run ? .07 : .015 + Math.abs(s) * .02;
    if (run) { T.armL = [1.25 + s * .5, 0, -.1]; T.armR = [1.25 - s * .5, 0, .1]; T.foreL = [.55 - s * .3, 0, 0]; T.foreR = [.55 + s * .3, 0, 0]; T.handL = T.handR = [-.35, 0, 0]; }
    if (A === 'stalk') { T.armL = [.85 + s * .15, 0, 0]; T.armR = [.85 - s * .15, 0, 0]; T.foreL = T.foreR = [.95, 0, 0]; T.handL = T.handR = [-.5 + Math.sin(t * 5) * .1, 0, 0]; }
    if (A === 'scream') { const q = Math.sin(t * 50) * .03; T.hips[0] = .1; T.spine = [.18 + q, 0, 0]; T.chest = [.24, q, 0]; T.neck = [-.1, 0, q]; T.head = [.28 + q, q * 2, 0]; T.jaw = [-.95, 0, 0]; T.armL = [.3, 0, -.75]; T.armR = [.3, 0, .75]; T.foreL = T.foreR = [.8, 0, 0]; T.handL = T.handR = [-.5, 0, 0]; drop = .06; }
    if (A === 'attack') { const q = Math.min(1, this.at / .38), w = q < .5 ? q * 2 : 1 - (q - .5) * 2; T.hips[0] = -.15; T.spine = [-.3 + w * .3, 0, 0]; T.chest = [-.3, .5 - q, 0]; T.armR = [1.2 + w * 1.6, 0, .25]; T.armL = [1.0 + w * 1.2, 0, -.25]; T.foreL = T.foreR = [.3 + w * .8, 0, 0]; T.jaw = [-.85, 0, 0]; T.head = [.45, 0, 0]; }
    const kk = 1 - Math.exp(-dt * (A === 'attack' ? 24 : 11)); for (const n in T) { const b = this.bones[n].rotation, q = T[n]; b.x += (q[0] - b.x) * kk; b.y += (q[1] - b.y) * kk; b.z += (q[2] - b.z) * kk; } this.bones.hips.position.y += (J.hips[1] - drop - this.bones.hips.position.y) * kk;
    for (const e of this.eyes) { e.material.opacity = hyper ? 1 : .62 + Math.sin(t * 3) * .1; e.scale.setScalar(hyper ? .26 : A === 'run' || A === 'scream' ? .2 : .14); }
  }
}

// ---------- survivors: bright bean-shaped people with worried faces ----------
export class Survivor {
  constructor(name, ci) {
    const col = new THREE.Color(COLORS[ci][1]); this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    const M = (c, r = .55, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o }), suit = M(col, .5, { emissive: col, emissiveIntensity: .07 }), dark = M(col.clone().multiplyScalar(.45), .7), white = M(0xf4f1e8, .2), blk = M(0x0a0a0c, .15);
    const add = (p, g, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; p.add(o); return o; };
    add(this.body, new THREE.CapsuleGeometry(.31, .55, 8, 20), suit, 0, .98, 0, 1, 1, .88); add(this.body, new THREE.SphereGeometry(.3, 16, 12), suit, 0, .82, -.05, 1.1, .9, 1); add(this.body, new THREE.CapsuleGeometry(.16, .26, 6, 12), dark, 0, 1.0, .3, 1.25, 1, .8); add(this.body, new THREE.TorusGeometry(.315, .03, 8, 24), dark, 0, .76, 0, 1, 1, 1).rotation.x = PI / 2;
    this.eyes = [-1, 1].map(s => { const g = new THREE.Group(); g.position.set(s * .115, 1.33, -.235); this.body.add(g); add(g, new THREE.SphereGeometry(.1, 16, 12), white, 0, 0, 0, 1, 1.18, .6); g.p = add(g, new THREE.SphereGeometry(.045, 12, 10), blk, 0, 0, -.045, 1, 1, .6); add(g, new THREE.SphereGeometry(.012, 6, 6), white, .015, .02, -.075); const b = add(this.body, new THREE.CapsuleGeometry(.018, .1, 4, 8), blk, s * .12, 1.49, -.24); b.rotation.z = PI / 2 + s * .35; return g; });
    this.mouth = add(this.body, new THREE.SphereGeometry(.05, 12, 10), blk, 0, 1.15, -.285, 1.5, .7, .5); add(this.body, new THREE.CylinderGeometry(.008, .008, .2, 6), dark, 0, 1.66, 0); this.bob = add(this.body, new THREE.SphereGeometry(.05, 10, 8), suit, 0, 1.78, 0);
    const lim = (x, y, l, r) => { const g = new THREE.Group(); g.position.set(x, y, 0); this.body.add(g); add(g, new THREE.CapsuleGeometry(r, l, 6, 10), suit, 0, -l / 2, 0); return g; };
    this.arms = [lim(-.36, 1.12, .3, .075), lim(.36, 1.12, .3, .075)]; this.legs = [lim(-.15, .48, .28, .1), lim(.15, .48, .28, .1)]; for (const a of this.arms) add(a, new THREE.SphereGeometry(.095, 10, 8), white, 0, -.37, 0); for (const l of this.legs) add(l, new THREE.SphereGeometry(.13, 12, 8), dark, 0, -.36, -.06, 1, .7, 1.45);
    this.torch = new THREE.Group(); this.arms[1].add(this.torch); this.torch.position.set(0, -.42, -.02); add(this.torch, new THREE.CylinderGeometry(.035, .03, .2, 10), blk, 0, -.06, 0); add(this.torch, new THREE.CircleGeometry(.034, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.4, 3.4) }), 0, -.162, 0).rotation.x = PI / 2;
    this.beam = makeBeam(7, 1.5, .1); this.root.add(this.beam); this.beam.position.set(.36, 1.1, -.5);
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTex(name, COLORS[ci][1]), depthWrite: false, fog: false })); this.tag.scale.set(1.3, .325, 1); this.root.add(this.tag);
    this.beacon = new THREE.Group(); const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(128, 128, g => { g.strokeStyle = '#ff4a3a'; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke(); g.fillStyle = '#ff4a3a'; g.fillRect(56, 34, 16, 60); g.fillRect(34, 56, 60, 16); }), depthTest: false, depthWrite: false, fog: false })); ring.renderOrder = 20; this.beacon.add(ring); this.ring = ring; this.timer = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, depthWrite: false, fog: false })); this.timer.renderOrder = 21; this.timer.position.y = .55; this.timer.scale.set(.9, .45, 1); this.beacon.add(this.timer); this.root.add(this.beacon);
    this.p = V(0, 0, 0); this.first = true; this.ph = 0; this.yaw = 0; this.sec = -1; this.t = ci * 3;
  }
  update(dt, s, cam) {
    const P = V(s.x, s.y, s.z); if (this.first || P.distanceTo(this.p) > 3.5) { this.p.copy(P); this.yaw = s.yaw; this.first = false; } const o = this.p.clone(), k = 1 - Math.exp(-dt * 12); this.p.lerp(P, k); let d = (s.yaw - this.yaw) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; this.yaw += d * k; this.root.position.copy(this.p); this.root.rotation.y = this.yaw; this.t += dt;
    const v = Math.hypot(this.p.x - o.x, this.p.z - o.z) / Math.max(dt, .001), mv = Math.min(1, v / 1.5), down = s.st === 'down', B = this.body, t = this.t; this.ph += v * dt * 3.4; const w = Math.sin(this.ph) * mv; this.speed = v;
    const lerp = (a, b) => a + (b - a) * (1 - Math.exp(-dt * 9)); B.rotation.x = lerp(B.rotation.x, down ? -1.45 : -mv * .1); B.position.y = lerp(B.position.y, down ? .3 : s.cr ? -.22 : Math.abs(w) * .05); B.position.z = lerp(B.position.z, down ? .8 : 0); B.scale.y = lerp(B.scale.y, s.cr && !down ? .78 : 1 + Math.sin(t * 2.4) * .012); B.rotation.z = w * .07;
    this.legs[0].rotation.x = w * .9; this.legs[1].rotation.x = -w * .9; this.arms[0].rotation.x = down ? 2.6 + Math.sin(t * 3) * .5 : s.sp && mv ? 2.7 + Math.sin(t * 24) * .2 : -w * .8; this.arms[0].rotation.z = s.sp && mv ? -.4 : -.15; this.arms[1].rotation.x = s.li && !down ? 1.5 + s.pitch * .8 : w * .8; this.arms[1].rotation.z = .12;
    this.torch.visible = s.li && !down; this.beam.visible = this.torch.visible; this.beam.rotation.x = s.pitch; const near = s.scared ? 1.35 : 1; this.eyes.forEach((e, i) => { const bl = (t * .37 + .1) % 1 > .97 ? .1 : 1; e.scale.set(near, near * bl, 1); e.p.position.x = Math.sin(t * .9) * .03; e.p.position.y = s.pitch * .03; }); this.mouth.scale.y = lerp(this.mouth.scale.y, s.scared || down ? 1.6 : .55); this.bob.position.x = -w * .05;
    this.tag.position.y = down ? 1.05 : s.cr ? 1.75 : 2.12; const far = this.p.distanceTo(cam), z = Math.max(1, far / 9); this.tag.scale.set(1.3 * z, .325 * z, 1); this.beacon.visible = down; if (down) { this.beacon.position.y = 1.7 + far * .03; const q = .55 * z * (1 + .18 * Math.sin(t * 6)); this.ring.scale.set(q, q, 1); this.timer.scale.set(.9 * z, .45 * z, 1); this.timer.position.y = .55 * z; if (this.sec !== s.tm) { this.sec = s.tm; this.timer.material.map?.dispose(); this.timer.material.map = nameTex(s.tm + ' s', '#ff5a48'); this.timer.material.needsUpdate = true; } }
  }
  dispose(sc) { sc.remove(this.root); this.root.traverse(o => { o.geometry?.dispose?.(); o.material?.map?.dispose?.(); o.material?.dispose?.(); }); }
}
const nameTex = (n, c) => canvasTex(384, 96, (g, w, h) => { g.font = 'bold 46px Trebuchet MS, Arial'; const tw = Math.min(w - 50, g.measureText(n).width); g.fillStyle = 'rgba(8,9,14,.72)'; g.beginPath(); g.roundRect(w / 2 - tw / 2 - 22, 12, tw + 44, 72, 20); g.fill(); g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, w / 2, h / 2 + 3, w - 50); });

// soft additive light shaft pointing along -z
export function makeBeam(len, rad, a) {
  const g = new THREE.CylinderGeometry(.03, rad, len, 28, 1, true); g.translate(0, -len / 2, 0); g.rotateX(PI / 2);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { a: { value: a }, len: { value: len } }, vertexShader: 'varying float z;varying vec3 n,v;void main(){z=-position.z;vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}', fragmentShader: 'uniform float a,len;varying float z;varying vec3 n,v;void main(){float f=pow(abs(dot(normalize(n),normalize(v))),2.2);float d=z/len;gl_FragColor=vec4(vec3(1.,.9,.72)*a*f*pow(1.-d,2.)*smoothstep(0.,.05,d),1.);}' });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o;
}
// first-person torch and gloved hand; hidden completely when the light is off
export function makeTorch(ci) {
  const g = new THREE.Group(), std = (c, r, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, envMapIntensity: 1.6 }), body = std(0x1b1c20, .36, .75), ring = std(0x8d9096, .22, 1), glove = std(new THREE.Color(COLORS[ci][1]).multiplyScalar(.55), .75), cuff = std(0x15161a, .9);
  const cy = (r0, r1, l, z, m, n = 24) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, l, n).rotateX(-PI / 2), m); o.position.z = z; g.add(o); return o; };
  cy(.0165, .0165, .15, 0, body); for (let i = 0; i < 9; i++) cy(.0178, .0178, .004, -.045 + i * .011, body, 12); cy(.03, .0175, .035, -.092, body); cy(.031, .031, .024, -.12, body); cy(.0325, .0325, .005, -.131, ring); cy(.0185, .0185, .006, .076, ring);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(.0285, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.45, 1.15) })); lens.position.z = -.1338; lens.rotation.y = PI; g.add(lens); const btn = new THREE.Mesh(new THREE.BoxGeometry(.01, .005, .017), std(0xa03a20, .5)); btn.position.set(0, .0185, -.05); g.add(btn);
  const fin = (pts, r) => { const o = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), 14, r, 10), glove); g.add(o); for (const p of [pts[0], pts.at(-1)]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), glove); s.position.set(...p); g.add(s); } };
  for (let i = 0; i < 4; i++) { const z = -.027 + i * .0205; fin([[.032, -.012, z + .004], [.021, -.03, z], [-.006, -.032, z - .002], [-.026, -.017, z - .002], [-.027, .004, z], [-.016, .0165, z + .001]], .0108 - i * .0005); }
  fin([[.033, -.004, .038], [.032, .016, .012], [.018, .0265, -.016], [.008, .0255, -.036]], .0122); const palm = new THREE.Mesh(new THREE.SphereGeometry(.03, 16, 12), glove); palm.scale.set(.75, 1.05, 1.65); palm.position.set(.031, -.011, .012); g.add(palm);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(.027, .04, .3, 16).rotateX(PI / 2), cuff); arm.position.set(.052, -.035, .19); arm.rotation.set(.16, .12, 0); g.add(arm); const wr = new THREE.Mesh(new THREE.TorusGeometry(.029, .008, 8, 18), glove); wr.position.set(.038, -.02, .055); g.add(wr);
  g.position.set(.17, -.15, -.36); g.rotation.set(.05, .07, .02);
  // the torch must not light itself, so its materials skip spot lights
  const chunk = THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0');
  g.traverse(o => { o.frustumCulled = false; if (o.material?.isMeshStandardMaterial) { o.material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', chunk); }; o.material.customProgramCacheKey = () => 'torch'; } }); return g;
}

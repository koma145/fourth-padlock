// Turns layout data into merged, textured meshes, lights, moving doors and floor reflections.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as L from './layout.js';
import { TextureFactory as TF, signTex, screenTex, facadeTex, tapeTex, leafTex, softTex, canvasTex } from './textures.js';
const { H } = L, PI = Math.PI;
const M4 = new THREE.Matrix4(), V = (x, y, z) => new THREE.Vector3(x, y, z);

export class World {
  constructor(scene, Q) {
    this.scene = scene; this.Q = Q; this.batches = new Map(); this.mats = {}; this.dyn = new Map(); this.time = { value: 0 };
    this.refl = { map: { value: null }, mat: { value: new THREE.Matrix4() }, on: { value: 0 }, y: { value: 0 } };
    for (const b of L.boxes) if (b.mat !== 'none') this.box(b.mat, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, b.cast);
    this.floors = []; this.bars = []; this.lampMeshes = [];
    for (const p of L.props) this['p_' + p.type]?.(p);
    this.flush(); this.items(); this.lights(); this.sky();
  }
  // ---- materials ----
  mat(name) {
    if (this.mats[name]) return this.mats[name];
    const std = (o, tex) => { const m = new THREE.MeshStandardMaterial({ ...(tex ? TF.get(tex) : {}), ...o }); if (tex) this.age(m); return m; };
    const plain = {
      dark: () => std({ color: 0x17181b, roughness: .55, metalness: .3 }), steel: () => std({ color: 0xb9bcc0, roughness: .28, metalness: .95 }),
      chrome: () => std({ color: 0xd8dade, roughness: .12, metalness: 1 }), porcelain: () => std({ color: 0xc9cdc6, roughness: .16 }),
      red: () => std({ color: 0x8e1414, roughness: .35, metalness: .2 }), rubber: () => std({ color: 0x0c0c0d, roughness: .85 }),
      foam: () => std({ color: 0x1a1b20, roughness: 1 }), sheet: () => std({ color: 0x9a968c }, 'fabric'), blanket: () => std({ color: 0x54302f }, 'fabric'), blanket2: () => std({ color: 0x2b3d47 }, 'fabric'), blanket3: () => std({ color: 0x4b4a30 }, 'fabric'),
      sofa: () => std({ color: 0x343d4a }, 'fabric'), rug: () => std({ color: 0x5f2a26 }, 'fabric'), barrier: () => std({ color: 0xa87463, roughness: .6, metalness: .1 }),
      white: () => std({ color: 0xb5b2aa, roughness: .5, metalness: .3 }), glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9fb4bd, roughness: .06, metalness: 0, transparent: true, opacity: .07, envMapIntensity: .7, depthWrite: false }),
      winglass: () => std({ color: 0x06090d, roughness: .08, metalness: .6, transparent: true, opacity: .45, depthWrite: false }), carglass: () => std({ color: 0x05070a, roughness: .05, metalness: .7, transparent: true, opacity: .62 }),
      stain: () => new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, g => { for (let i = 0; i < 26; i++) { const a = i * 2.4, r = i * 3.6; g.fillStyle = `rgba(${34 + i},8,6,.55)`; g.beginPath(); g.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 34 - i, 22 - i * .6, a, 0, 7); g.fill(); } }), transparent: true, roughness: .25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      leaf: () => new THREE.MeshStandardMaterial({ map: leafTex(), alphaTest: .4, side: 2, roughness: .8 }), tape: () => new THREE.MeshStandardMaterial({ map: tapeTex(), side: 2, roughness: .5 }),
      lightoff: () => std({ color: 0x3b2a10, emissive: 0x2c1704, roughness: .2 }), tail: () => std({ color: 0x4a0808, emissive: 0x150101, roughness: .2 }), ledr: () => new THREE.MeshBasicMaterial({ color: 0xff3018 }), ledg: () => new THREE.MeshBasicMaterial({ color: 0x28ff7a }),
    };
    let m;
    if (/^paint/.test(name)) m = new THREE.MeshPhysicalMaterial({ color: [0x9a9ea6, 0x6c1512, 0x1d2f4d, 0xb9b8b0, 0x22252a, 0x40515a][+name[5]], roughness: .32, metalness: .55, clearcoat: 1, clearcoatRoughness: .07 });
    else if (plain[name]) m = plain[name]();
    else m = std({ bumpScale: { paver: 2.2, tile: .5, granite: .3, wood: .8, woodv: .8 }[name] ?? 1.3, roughness: 1, metalness: name === 'metal' ? .95 : name === 'rust' ? .5 : 0 }, name);
    if (['tile', 'wetfloor', 'paver', 'roomfloor'].includes(name)) m.envMapIntensity = .8;
    return this.mats[name] = m;
  }
  // grime that settles at the foot of walls, plus large soft variation so repeats never read as tiling
  age(m, reflect) {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { rMap: this.refl.map, rMat: this.refl.mat, rOn: this.refl.on, rY: this.refl.y });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform mat4 rMat;varying vec4 vR;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;\n#endif\nwq=modelMatrix*wq;vW=wq.xyz;vR=rMat*wq;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW;varying vec4 vR;uniform sampler2D rMap;uniform float rOn,rY;
float h2(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
float hy=vW.y<0.||vW.y>7.2?1.5:mod(vW.y,3.6);float big=vn(vW.xz*.55+vW.y*.7);
diffuseColor.rgb*=mix(.62,1.08,big);diffuseColor.rgb*=mix(.5,1.,smoothstep(0.,.9,hy+big*.35+${reflect ? '1.' : '0.'}));diffuseColor.rgb*=mix(1.,.72,smoothstep(2.9,3.35,hy));`);
      if (reflect) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
if(rOn>0.&&abs(vW.y-rY)<.3){vec2 ruv=vR.xy/vR.w+normal.xz*.006;float rr=roughnessFactor;float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.);
float b=.0016+rr*.011;vec3 rc=vec3(0.);for(int i=-2;i<3;i++)for(int j=-1;j<2;j++)rc+=min(texture2D(rMap,ruv+vec2(float(j)*b*.6,float(i)*b)).rgb,vec3(4.));rc/=15.;
outgoingLight=mix(outgoingLight,rc*mix(vec3(1.),diffuseColor.rgb*1.5,.4),rOn*(.1+.62*fr)*smoothstep(.85,.12,rr));}
#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'age' + !!reflect;
  }
  // ---- batching ----
  zone(y, z) { return z > 5.4 ? 'y' : y > 7 ? 'u' : y >= H - .3 ? '1' : '0'; }
  push(mat, g, cast = true) {
    g.computeBoundingBox(); const c = g.boundingBox.getCenter(V()), k = `${mat}|${this.zone(g.boundingBox.min.y + .05, c.z)}|${c.x > 30 ? 'e' : 'w'}|${cast ? 1 : 0}`;
    if (g.index) g = g.toNonIndexed(); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    (this.batches.get(k) || this.batches.set(k, []).get(k)).push(g);
  }
  boxGeo(x0, y0, z0, x1, y1, z1) { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.metreUV(g); }
  metreUV(g) { const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); ay > ax && ay > az ? u.setXY(i, p.getX(i), p.getZ(i)) : ax > az ? u.setXY(i, p.getZ(i), p.getY(i)) : u.setXY(i, p.getX(i), p.getY(i)); } return g; }
  box(mat, x0, y0, z0, x1, y1, z1, cast) { this.push(mat, this.boxGeo(x0, y0, z0, x1, y1, z1), cast); }
  // local-space part placed at (x,y,z) turned by ry
  at(o, ry = 0) { const m = new THREE.Matrix4().makeRotationY(ry).setPosition(o.x, o.y || 0, o.z); return {
    box: (mat, a, b, c, d, e, f, rx = 0, rz = 0) => { const g = new THREE.BoxGeometry(d, e, f); this.metreUV(g); if (rx || rz) g.applyMatrix4(M4.makeRotationFromEuler(new THREE.Euler(rx, 0, rz))); g.translate(a, b, c); g.applyMatrix4(m); this.push(mat, g); },
    cyl: (mat, a, b, c, r, h, ax = 'y', r2 = r, n = 14) => { const g = new THREE.CylinderGeometry(r2, r, h, n); if (ax === 'x') g.rotateZ(PI / 2); if (ax === 'z') g.rotateX(PI / 2); g.translate(a, b, c); g.applyMatrix4(m); this.push(mat, g); },
    geo: (mat, g) => { g.applyMatrix4(m); this.push(mat, g); } }; }
  rod(mat, a, b, r, n = 8) { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); this.push(mat, g); }
  flush() {
    for (const [k, gs] of this.batches) {
      const [mat, , , cast] = k.split('|'), g = mergeGeometries(gs), m = new THREE.Mesh(g, this.mat(mat));
      const tr = m.material.transparent; m.castShadow = cast === '1' && !tr; m.receiveShadow = !tr; m.matrixAutoUpdate = false; m.userData.zone = k.split('|')[1]; this.scene.add(m);
    } this.batches.clear();
  }
  plane(tex, x, y, z, w, h, ry = 0, o = {}) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new (o.basic ? THREE.MeshBasicMaterial : THREE.MeshStandardMaterial)({ map: tex, ...(o.basic ? { color: o.color || 0xffffff } : { roughness: .5 }) })); m.position.set(x, y, z); m.rotation.y = ry; this.scene.add(m); return m; }

  // ---- props ----
  p_floor(p) {
    const g = new THREE.PlaneGeometry(p.x1 - p.x0, p.z1 - p.z0).rotateX(-PI / 2).translate((p.x0 + p.x1) / 2, p.y, (p.z0 + p.z1) / 2); this.metreUV(g);
    const k = 'F' + p.mat; if (!this.mats[k]) { const m = this.mats[k] = new THREE.MeshStandardMaterial({ ...TF.get(p.mat), bumpScale: p.mat === 'paver' ? 2.4 : .5, roughness: 1, envMapIntensity: .8 }); this.age(m, ['tile', 'wetfloor'].includes(p.mat)); }
    const m = new THREE.Mesh(g, this.mats[k]); m.receiveShadow = true; m.userData.zone = p.y > 3 ? '1' : p.z0 >= 5 ? 'y' : '0'; this.scene.add(m); this.floors.push(m);
  }
  p_bars(p) {
    const n = Math.round((p.y1 - p.y0) / .13), P = (a, y, o = 0) => p.axis === 'x' ? V(a, y, p.at + o) : V(p.at + o, y, a);
    for (let i = 1; i < n; i++) { const y = p.y0 + (p.y1 - p.y0) * i / n; this.rod('steel', P(p.a, y, .05), P(p.b, y, .05), .008, 5); }
    for (const t of [0, .5, 1]) this.rod('dark', P(p.a + (p.b - p.a) * t, p.y0, 0), P(p.a + (p.b - p.a) * t, p.y1, 0), .024, 6);
    const g = new THREE.PlaneGeometry(p.b - p.a, p.y1 - p.y0); if (p.axis === 'z') g.rotateY(PI / 2); const c = P((p.a + p.b) / 2, (p.y0 + p.y1) / 2, -.03); g.translate(c.x, c.y, c.z); const q = g.clone(); q.index.array.reverse(); this.push('winglass', g, false); this.push('winglass', q, false);
  }
  p_arch(p) {
    const w = p.x1 - p.x0, h = p.top - p.y, s = new THREE.Shape(); s.moveTo(0, h); s.lineTo(w, h); s.lineTo(w, 0); s.bezierCurveTo(w - .12, h * .32, w - .34, h * .34, w * .72, h * .56); s.quadraticCurveTo(w / 2, h * .86, w * .28, h * .56); s.bezierCurveTo(.34, h * .34, .12, h * .32, 0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: .34, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2, curveSegments: 10 }); g.translate(p.x0, p.y, p.z - .17); this.metreUV(g); this.push('pink', g);
  }
  p_stairs(p) {
    const y = p.y, n = 11, run = 5.4 / n, rise = 1.8 / n;
    const fl = (x0, x1, y0, dir) => { for (let i = 0; i < n; i++) { const z1 = dir > 0 ? -1 - i * run : -6.4 + i * run + run, z0 = z1 - run, t = y0 + (i + 1) * rise; if (t > p.y + H) continue; this.box('granite', x0, t - rise, z0, x1, t, z1); this.box('trim', x0, t - .012, dir > 0 ? z1 - .05 : z0, x1, t + .004, dir > 0 ? z1 : z0 + .05, false); }
      const s = new THREE.BoxGeometry(x1 - x0, .16, Math.hypot(5.4, 1.8)); s.rotateX(dir > 0 ? Math.atan(1.8 / 5.4) : -Math.atan(1.8 / 5.4)); s.translate((x0 + x1) / 2, y0 + .78, -3.7); this.metreUV(s); this.push('concrete', s); };
    fl(2.9, 5.2, y, 1); fl(.12, 2.7, y + 1.8, -1); this.box('granite', .12, y + 1.62, -8.88, 5.3, y + 1.8, -6.4);
    // steel railing with a dark timber handrail
    const rail = (x, y0, y1, z0, z1) => { for (let i = 0; i <= 6; i++) { const t = i / 6, a = V(x, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t); this.rod('steel', a, a.clone().add(V(0, .95, 0)), .022); } for (let k = 1; k < 5; k++) this.rod('steel', V(x, y0 + k * .19, z0), V(x, y1 + k * .19, z1), .009, 6); this.rod('woodv', V(x, y0 + .98, z0), V(x, y1 + .98, z1), .034, 10); };
    rail(2.96, y + .1, y + 1.9, -1.1, -6.4); rail(2.64, y + H + .05, y + 1.9, -1.1, -6.4); rail(5.24, y + .1, y + 1.9, -1.1, -6.0);
    { const s = new THREE.Shape(); s.moveTo(1, y); s.lineTo(6.4, y); s.lineTo(6.4, y + 1.7); s.lineTo(1.0, y); const g = new THREE.ExtrudeGeometry(s, { depth: .05, bevelEnabled: false }); g.rotateY(PI / 2); g.translate(5.19, 0, 0); this.metreUV(g); this.push('cream', g); }
    if (!p.blocked) { this.box('concrete', 0, -.1, -9, 5.4, 0, -1); const s = new THREE.Shape(); s.moveTo(1, 0); s.lineTo(6.4, 0); s.lineTo(6.4, 1.66); s.lineTo(1, 3.4); const g = new THREE.ExtrudeGeometry(s, { depth: .06, bevelEnabled: false }); g.rotateY(PI / 2); g.translate(2.64, 0, 0); this.metreUV(g); this.push('cream', g); this.box('cream', .12, 0, -1.12, 2.7, 3.3, -1.04); }
  }
  p_liftdoor(p) {
    const a = this.at(p); a.box('dark', 0, 1.15, -.1, 1.6, 2.3, .02); for (const s of [-1, 1]) { a.box('metal', s * .4, 1.14, -.05, .79, 2.26, .04); a.box('dark', s * .32, 1.55, -.025, .14, .42, .012); for (let i = 0; i < 6; i++) a.box('steel', s * .32, 1.38 + i * .07, -.016, .12, .012, .01); }
    for (const s of [-1, 1]) a.box('granite', s * .9, 1.2, .03, .2, 2.5, .16); a.box('granite', 0, 2.42, .03, 2, .22, .16); a.box('steel', 0, .01, .02, 1.6, .03, .16);
    this.plane(canvasTex(160, 300, (g, w, h) => { g.fillStyle = '#85888c'; g.fillRect(0, 0, w, h); ['3', '2', '1', 'G'].forEach((t, i) => { const off = i < 2, y = 40 + i * 62; g.fillStyle = off ? '#2a1210' : '#15181c'; g.beginPath(); g.arc(44, y, 23, 0, 7); g.fill(); g.strokeStyle = off ? '#5c1c16' : '#ffb45a'; g.lineWidth = 4; g.stroke(); g.fillStyle = off ? '#7c3a32' : '#ffd9a0'; g.font = 'bold 28px Arial'; g.textAlign = 'center'; g.fillText(t, 44, y + 10); if (off) { g.fillStyle = '#8b1410'; g.fillRect(76, y - 18, 78, 36); g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.fillText('OUT OF', 115, y - 2); g.fillText('ORDER', 115, y + 14); } }); }), p.x + 1.25, p.y + 1.3, p.z + .1, .3, .56);
    this.plane(canvasTex(128, 48, g => { g.fillStyle = '#0a0504'; g.fillRect(0, 0, 128, 48); g.fillStyle = '#ff4a22'; g.font = 'bold 36px Consolas,monospace'; g.textAlign = 'center'; g.fillText(p.y ? '1' : 'G', 64, 37); }), p.x, p.y + 2.42, p.z + .12, .3, .11, 0, { basic: true });
  }
  p_sign(p) { const t = signTex(p.kind, p.text); this.plane(t, p.x, p.y, p.z + .012, p.w, p.h, p.ry || 0); }
  p_keypad(p) { const a = this.at(p); a.box('dark', 0, 0, 0, .04, .3, .1); a.box('ledr', .022, .1, 0, .004, .01, .05); }
  p_firehose(p) { const a = this.at(p); a.cyl('red', -.12, 0, 0, .33, .16, 'x', .33, 28); a.cyl('dark', -.21, 0, 0, .12, .03, 'x'); const t = new THREE.TorusGeometry(.35, .035, 8, 30); t.rotateY(PI / 2); t.translate(-.12, 0, 0); a.geo('rubber', t); for (const z of [.55, .75]) { a.cyl('red', -.1, -.1, z, .075, .42); a.cyl('dark', -.1, .15, z, .03, .09); } a.box('red', -.05, .55, -.55, .07, .36, .36); a.box('glass', -.09, .55, -.55, .01, .28, .28); }
  p_shoerack(p) { const a = this.at(p); for (const y of [.18, .4]) a.box('steel', 0, y, 0, .36, .02, 1.3); for (const z of [-.64, .64]) a.box('steel', 0, .24, z, .34, .48, .02); for (let i = 0; i < 5; i++) a.box('rubber', .02, .23 + (i % 2) * .22, -.5 + i * .25, .24, .07, .09); }
  p_rubble(p) { const a = this.at(p); let s = 3; const r = () => (s = (s * 73) % 997) / 997; for (let i = 0; i < 46; i++) { const g = new THREE.DodecahedronGeometry(.09 + r() * .26, 0); g.scale(1 + r(), .6 + r() * .6, 1); g.rotateY(r() * 6); const t = r(); g.translate(-1.05 + r() * 2.1, .08 + t * (1.15 - 0) * r() + .1 * r(), -t * 2.2 + .3); this.metreUV(g); a.geo('rubble', g); } a.box('woodv', -.2, .8, .3, 2.3, .16, .04, 0, .42); a.box('woodv', .1, .95, .34, 2.4, .16, .04, 0, -.36); a.box('concrete', .3, .7, -.6, 1.5, .18, .8, .5, .3); for (let i = 0; i < 4; i++) a.cyl('rust', -.8 + i * .5, 1.0, -.4, .012, 1.2, 'y', .012, 5); }
  p_tape(p) { for (const [h0, h1] of [[1.05, 1.25], [1.3, .95], [.6, .72]]) { const w = p.x1 - p.x0, g = new THREE.PlaneGeometry(w, .085); g.rotateZ((h1 - h0) / w); g.translate((p.x0 + p.x1) / 2, p.y + (h0 + h1) / 2, p.z + h0 * .02); this.push('tape', g); } }
  p_facade(p) {
    this.fm ??= [0, 1].map(l => { const t = facadeTex(l); t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ map: t, roughness: .9 }); });
    const sides = [[p.x0, p.x1, p.z0, PI], [p.x0, p.x1, p.z1, 0], [p.z0, p.z1, p.x0, -PI / 2], [p.z0, p.z1, p.x1, PI / 2]];
    for (const [a, b, c, ry] of sides) { const w = b - a, h = p.y1 - p.y0, g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * Math.round(w / 4), u.getY(i) * h / 10.8); const m = new THREE.Mesh(g, this.fm[p.far && w > 60 ? 1 : 0]); m.rotation.y = ry; const mid = (a + b) / 2; ry === 0 || ry === PI ? m.position.set(mid, (p.y0 + p.y1) / 2, c) : m.position.set(c, (p.y0 + p.y1) / 2, mid); m.castShadow = !p.far; this.scene.add(m); }
    this.box('pink', p.x0 - .4, p.y1, p.z0 - .4, p.x1 + .4, p.y1 + .35, p.z1 + .4);
    if (!p.far || p.x1 - p.x0 > 60) for (const t of [.3, .7]) { const g = new THREE.SphereGeometry(2, 20, 10, 0, 7, 0, PI / 2); g.scale(1, 1.15, 1); g.translate(p.x0 + (p.x1 - p.x0) * t, p.y1 + 1.3, (p.z0 + p.z1) / 2); this.push('concrete', g); const q = new THREE.CylinderGeometry(2.1, 2.3, 1.2, 12); q.translate(p.x0 + (p.x1 - p.x0) * t, p.y1 + .8, (p.z0 + p.z1) / 2); this.push('pink', q); }
  }
  p_balustrade(p) { const n = Math.round((p.x1 - p.x0) / .3); for (let i = 0; i <= n; i++) { const g = new THREE.CylinderGeometry(.045, .07, .5, 8); g.translate(p.x0 + i * (p.x1 - p.x0) / n, p.y + .25, p.z); this.push('pink', g); } this.box('pink', p.x0, p.y + .5, p.z - .1, p.x1, p.y + .62, p.z + .1); }
  p_toilet(p) { const a = this.at(p); const b = new THREE.LatheGeometry([[.13, 0], [.12, .15], [.2, .32], [.23, .4], [.2, .42], [.14, .36]].map(q => new THREE.Vector2(...q)), 20); b.scale(.9, 1, 1.2); a.geo('porcelain', b); a.box('porcelain', 0, .62, -.34, .42, .4, .18); a.box('porcelain', 0, .84, -.34, .45, .04, .21); a.box('chrome', 0, .87, -.34, .05, .02, .05); const s = new THREE.BoxGeometry(.4, .03, .48); s.rotateX(-1.35); s.translate(0, .66, -.2); a.geo('porcelain', s); }
  p_shower(p) { const a = this.at(p); a.box('porcelain', 0, .04, -.05, 1.1, .08, 1.0); a.box('glass', 0, 1.05, .55, 1.15, 1.95, .015); a.box('chrome', 0, 2.03, .55, 1.15, .03, .03); a.cyl('chrome', -.3 * p.s, 1.5, -.48, .012, 1.2); a.cyl('chrome', -.3 * p.s, 2.1, -.3, .012, .36, 'z'); a.cyl('chrome', -.3 * p.s, 2.07, -.12, .1, .03); a.cyl('dark', 0, .085, 0, .05, .01); const s = new THREE.PlaneGeometry(.9, .9); s.rotateX(-PI / 2); s.translate(.1, .09, 0); a.geo('stain', s); }
  p_sink(p) { const a = this.at(p); const b = new THREE.SphereGeometry(.27, 20, 10, 0, 7, PI / 2, PI / 2); b.scale(1, .6, 1.2); b.translate(0, .86, 0); a.geo('porcelain', b); const r = new THREE.TorusGeometry(.27, .025, 8, 24); r.rotateX(PI / 2); r.scale(1, 1, 1.2); r.translate(0, .86, 0); a.geo('porcelain', r); a.cyl('porcelain', .05 * p.s, .35, 0, .09, .7, 'y', .07); a.cyl('chrome', .2 * p.s, .95, 0, .015, .18); a.cyl('chrome', .13 * p.s, 1.03, 0, .012, .16, 'x'); }
  p_bed(p) {
    const a = this.at(p); for (const x of [-.8, .8]) for (const z of [-1.05, 1.05]) a.box('woodv', x, .22, z, .08, .44, .08); a.box('woodv', 0, .39, 0, 1.66, .1, 2.2); a.box('woodv', 0, .75, -1.1, 1.7, .9, .07); a.box('woodv', 0, .5, 1.1, 1.7, .36, .06);
    const soft = (w, h, d, x, y, z, mat, amp) => { const g = new THREE.BoxGeometry(w, h, d, 14, 2, 18), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const X = q.getX(i), Z = q.getZ(i), e = Math.min(1, (w / 2 - Math.abs(X)) * 9 + .25) * Math.min(1, (d / 2 - Math.abs(Z)) * 9 + .25); q.setY(i, q.getY(i) > 0 ? q.getY(i) * (.55 + .45 * Math.sqrt(e)) + Math.sin(X * 11 + Z * 5 + p.v) * Math.cos(Z * 9 - X * 4) * amp : q.getY(i)); } g.computeVertexNormals(); g.translate(x, y, z); this.metreUV(g); a.geo(mat, g); };
    soft(1.58, .22, 2.1, 0, .55, 0, 'sheet', .012); soft(1.66, .16, 1.35, .02, .62, .38, ['blanket', 'blanket2', 'blanket3'][p.v % 3], .03); for (const x of [-.4, .4]) soft(.62, .18, .38, x, .72, -.78, 'sheet', .02);
    if (p.v % 4 === 1) { const s = new THREE.PlaneGeometry(1.3, 1.3); s.rotateX(-PI / 2); s.translate(1.5, .014, .8); a.geo('stain', s); }
  }
  p_stand(p) { const a = this.at(p); a.box('woodv', 0, .3, -.02, .56, .6, .48); a.box('woodv', 0, .61, 0, .6, .03, .52); a.cyl('steel', .05, .7, -.05, .05, .14, 'y', .07); a.cyl('sheet', .05, .87, -.05, .15, .2, 'y', .09); }
  p_dresser(p) { const a = this.at(p); a.box('woodv', 0, .5, 0, .5, 1, 1.38); a.box('woodv', 0, 1.01, 0, .56, .04, 1.46); for (const y of [.2, .46]) { a.box('wood', .255 * p.s, y, 0, .02, .22, 1.24); a.cyl('steel', .275 * p.s, y, -.3, .012, .14, 'z'); a.cyl('steel', .275 * p.s, y, .3, .012, .14, 'z'); } a.box('winglass', -.2 * p.s, 1.5, 0, .02, .9, .9); a.box('woodv', -.22 * p.s, 1.5, 0, .02, 1, 1); }
  p_ward(p) { const a = this.at(p), s = p.s; a.box('woodv', -.36 * s, 1.12, 0, .03, 2.24, 1.7); for (const z of [-.84, .84]) a.box('woodv', 0, 1.12, z, .74, 2.24, .03); a.box('woodv', 0, 2.23, 0, .8, .05, 1.78); a.box('woodv', 0, .05, 0, .74, .1, 1.7); a.cyl('steel', 0, 1.95, 0, .014, 1.62, 'z'); for (let i = 0; i < 4; i++) a.box(['sheet', 'blanket2', 'blanket', 'blanket3'][i], -.08 * s, 1.5, -.72 + i * .13, .42, .84, .05, 0, 0); }
  p_desk(p) { const a = this.at(p); a.box('wood', 0, .75, 0, 1.3, .04, .6); for (const x of [-.6, .6]) for (const z of [-.25, .25]) a.box('woodv', x, .37, z, .05, .74, .05); a.box('sheet', -.2, .775, .05, .3, .008, .22); const c = this.at({ x: p.x + .1, y: p.y + (p.fallen ? .24 : 0), z: p.z + (p.fallen ? .95 : .6) }, p.fallen ? 1.1 : .2), k = p.fallen; if (k) { c.box('woodv', 0, .02, 0, .42, .42, .04); c.box('woodv', 0, -.2, .3, .42, .04, .5); for (const x of [-.18, .18]) { c.box('woodv', x, .18, -.22, .04, .04, .42); c.box('woodv', x, -.18, -.22, .04, .04, .42); } } else { c.box('woodv', 0, .45, 0, .42, .04, .42); c.box('woodv', 0, .75, .2, .42, .5, .04); for (const x of [-.18, .18]) for (const z of [-.18, .18]) c.box('woodv', x, .22, z, .04, .44, .04); } }
  p_rug(p) { const g = new THREE.PlaneGeometry(2.4, 1.7); g.rotateX(-PI / 2); g.rotateY(.06 * (p.v - 2)); g.translate(p.x, p.y, p.z); this.metreUV(g); this.push(['rug', 'blanket2', 'blanket3'][p.v % 3], g); }
  p_glass(p) { this.box('glass', p.x0, p.y, p.z - .012, p.x1, p.y + L.CEIL - .06, p.z + .012, false); this.box('dark', p.x0, p.y, p.z - .04, p.x1, p.y + .08, p.z + .04); this.box('dark', p.x0, p.y + 2.3, p.z - .03, p.x1, p.y + 2.36, p.z + .03); }
  p_station(p) {
    const a = this.at(p), d = p.dir, w = p.n > 1 ? .62 : .9; a.box('wood', 0, .75, 0, 1.7, .045, .75); for (const x of [-.8, .8]) a.box('dark', x, .37, 0, .05, .74, .65);
    for (let i = 0; i < p.n; i++) { const x = p.n > 1 ? (i - .5) * .7 : 0; a.box('dark', x, 1.14, -.2 * d, w + .04, .4, .03); a.cyl('dark', x, .86, -.22 * d, .02, .2); a.box('dark', x, .78, -.2 * d, .24, .015, .16); this.screens ??= []; this.screens.push(this.plane(screenTex(i ? (p.scr === 'edit' ? 'grade' : p.scr === 'design' ? 'logo' : p.scr) : p.scr), p.x + x, p.y + 1.14, p.z - .182 * d, w, .36, d > 0 ? 0 : PI, { basic: true, color: 0x8f98ab })); }
    a.box('rubber', -.05, .785, .14 * d, .46, .02, .15); a.box('rubber', .36, .785, .14 * d, .07, .025, .11); a.box('dark', .68, .33, -.02, .2, .46, .44); a.box('ledg', .68, .45, .205 * d, .02, .008, .006); if (p.scr === 'design') a.box('dark', -.58, .785, .12 * d, .34, .012, .24);
    const c = this.at({ x: p.x - .05, y: p.y, z: p.z + .72 * d }, d > 0 ? .25 : PI + .3); c.cyl('dark', 0, .27, 0, .03, .4); for (let i = 0; i < 5; i++) { const t = i * 1.257; c.box('dark', Math.cos(t) * .14, .07, Math.sin(t) * .14, .06, .04, .06); c.cyl('rubber', Math.cos(t) * .27, .035, Math.sin(t) * .27, .035, .04, 'x'); } c.cyl('dark', 0, .07, 0, .28, .03, 'y', .05, 5); c.box('sofa', 0, .48, 0, .5, .09, .48); c.box('sofa', 0, .88, .24, .46, .66, .07, .12); for (const x of [-.28, .28]) c.box('dark', x, .68, .05, .05, .04, .3);
  }
  p_rack(p) { const a = this.at(p); a.box('dark', 0, 1, 0, .9, 2, 1.1); for (let i = 0; i < 9; i++) { a.box('metal', .46, .25 + i * .19, 0, .012, .15, .96); for (let j = 0; j < 4; j++) a.box((i + j) % 4 ? 'ledg' : 'ledr', .47, .25 + i * .19, .2 + j * .06, .008, .012, .012); } }
  p_sofa(p) { const a = this.at(p); a.box('sofa', 0, .28, 0, .95, .34, 1.9); a.box('sofa', .4, .62, 0, .22, .6, 1.9); for (const z of [-.9, .9]) a.box('sofa', 0, .45, z, .95, .5, .2); for (const z of [-.42, .42]) a.box('sofa', -.06, .48, z, .78, .14, .78); }
  p_bigscreen(p) { this.box('dark', p.x - 1.2, p.y - .7, p.z - .03, p.x + 1.2, p.y + .7, p.z + .03); this.plane(screenTex('edit'), p.x, p.y, p.z + .036, 2.3, 1.3, 0, { basic: true, color: 0x6f7890 }); }
  p_foam(p) { const g0 = new THREE.ConeGeometry(.15, .09, 4); g0.rotateY(PI / 4); g0.rotateZ(PI / 2); for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) { const g = g0.clone(); g.translate(p.x - .04, p.y - .55 + j * .21, p.z - .9 + i * .21); this.push('foam', g); } }
  p_softbox(p) { const a = this.at(p); for (let i = 0; i < 3; i++) { const t = i * 2.1; this.rod('dark', V(p.x + Math.cos(t) * .4, p.y + .02, p.z + Math.sin(t) * .4), V(p.x, p.y + .7, p.z), .012); } a.cyl('dark', 0, 1.1, 0, .014, 1.2); a.box('dark', 0, 1.8, 0, .6, .6, .22, .3); a.box('sheet', 0, 1.77, .12, .56, .56, .01, .3); }
  p_car(p) {
    const a = this.at(p, p.r), k = 'paint' + p.v; // body by extruding a side profile, then bevelled
    const prof = (pts, w, mat, bev) => { const s = new THREE.Shape(); s.moveTo(...pts[0]); for (const q of pts.slice(1)) q.length > 2 ? s.quadraticCurveTo(...q) : s.lineTo(...q); const g = new THREE.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 3, curveSegments: 8 }); g.translate(0, 0, -w / 2 + bev); g.rotateY(PI / 2); a.geo(mat, g); };
    prof([[-2.05, .34], [-2.08, .62, -1.98, .8], [-1.3, .92, -1.0, .94], [1.5, .96], [2.0, .94, 2.05, .8], [2.08, .5, 2.03, .34]], 1.76, k, .07);
    prof([[-1.05, .92], [-.5, 1.3, -.32, 1.38], [.2, 1.45, .75, 1.39], [1.1, 1.32, 1.62, .94]], 1.5, 'carglass', .05); prof([[-.34, 1.37], [.2, 1.46, .76, 1.38], [.72, 1.43], [.2, 1.5, -.32, 1.42]], 1.5, k, .03);
    for (const x of [-.74, .74]) for (const z of [-.3, .5]) a.box(k, x, 1.17, -z, .035, .44, .06, .1);
    for (const x of [-.82, .82]) for (const z of [-1.3, 1.28]) { a.cyl('rubber', x, .32, z, .32, .2, 'x', .32, 22); a.cyl('steel', x * 1.04, .32, z, .2, .19, 'x', .2, 10); for (let i = 0; i < 5; i++) { const g = new THREE.BoxGeometry(.02, .34, .05); g.rotateX(i * .628); g.translate(x * 1.16, .32, z); a.geo('dark', g); } }
    for (const x of [-.62, .62]) { a.box('lightoff', x, .68, 2.07, .36, .14, .05); a.box('tail', x, .72, -2.06, .36, .13, .05); a.box(k, x * 1.52, 1.0, .72, .18, .11, .1); } a.box('dark', 0, .5, 2.1, 1.1, .16, .04); a.box('white', 0, .52, -2.1, .46, .11, .02); a.box('white', 0, .42, 2.13, .46, .11, .02); for (const x of [-.91, .91]) { a.box('steel', x, .82, .1, .02, .03, .16); a.box('dark', x * .995, .62, .5, .006, .5, .012); }
  }
  p_bike(p) {
    const a = this.at(p, p.r), c = ['paint1', 'paint4', 'paint2', 'paint4', 'paint0'][p.v]; for (const z of [-.62, .62]) { const t = new THREE.TorusGeometry(.25, .055, 8, 20); t.rotateY(PI / 2); t.translate(0, .3, z); a.geo('rubber', t); a.cyl('steel', 0, .3, z, .05, .1, 'x'); a.cyl('dark', 0, .3, z, .2, .02, 'x', .2, 14); }
    const tank = new THREE.SphereGeometry(.2, 14, 10); tank.scale(.85, .7, 1.5); tank.translate(0, .78, .15); a.geo(c, tank); a.box('rubber', 0, .8, -.36, .24, .08, .66); a.box('dark', 0, .44, 0, .24, .3, .42); a.cyl('steel', .13, .32, -.35, .04, .7, 'z'); a.box(c, 0, .62, -.62, .18, .14, .34, .3); a.cyl('steel', .07, .62, .55, .018, .72, 'y'); a.cyl('steel', -.07, .62, .55, .018, .72, 'y'); a.cyl('dark', 0, .98, .48, .015, .66, 'x'); a.cyl('lightoff', 0, .86, .66, .09, .08, 'z'); a.box(c, 0, .58, .62, .12, .03, .34);
  }
  p_planter(p) { const a = this.at({ ...p, y: 0 }); a.box('dark', 0, .36, 0, .8, .72, .8); a.box('bark', 0, .71, 0, .7, .04, .7); a.cyl('bark', 0, 1.3, 0, .035, 1.2, 'y', .025, 7); this.foliage(p.x, 2.2, p.z, .8, 11); }
  foliage(x, y, z, r, n) { for (let i = 0; i < n; i++) { const t = i * 2.4, h = (i / n - .5) * 1.5, q = Math.sqrt(1 - Math.min(.95, h * h)) * r * .55, g = new THREE.PlaneGeometry(r * 1.35, r * 1.35); g.rotateX(h * .9); g.rotateY(t); g.translate(x + Math.cos(t) * q, y + h * r, z + Math.sin(t) * q); this.push('leaf', g); } }
  p_tree(p) { const a = this.at({ ...p, y: 0 }); a.cyl('bark', 0, 1.9 * p.s, 0, .26 * p.s, 3.8 * p.s, 'y', .15 * p.s, 10); for (let i = 0; i < 6; i++) { const t = i * 1.05; this.rod('bark', V(p.x, 2.6 * p.s + i * .18, p.z), V(p.x + Math.cos(t) * 1.7 * p.s, 4.6 * p.s, p.z + Math.sin(t) * 1.7 * p.s), .055, 6); this.foliage(p.x + Math.cos(t) * 1.6 * p.s, 4.9 * p.s, p.z + Math.sin(t) * 1.6 * p.s, 1.5 * p.s, 9); } this.foliage(p.x, 6 * p.s, p.z, 1.9 * p.s, 12); }
  p_barrier(p) { const w = p.x1 - p.x0, a = this.at({ x: (p.x0 + p.x1) / 2, z: p.z }); for (const y of [.25, .95]) a.cyl('white', 0, y, 0, .025, w, 'x'); for (const x of [-w / 2, 0, w / 2]) { a.cyl('white', x, .5, 0, .025, 1); a.box('white', x, .03, 0, .05, .04, .6); } for (const x of [-w / 4, w / 4]) { a.box('barrier', x, .6, 0, w / 2 - .14, .56, .02); if (p.sign && x > 0) for (const s of [0, PI]) this.plane(signTex('welcome'), p.x0 + w / 2 + x, .6, p.z + (s ? -.016 : .016), w / 2 - .2, .5, s); } }
  p_post(p) { const a = this.at({ ...p, y: 0 }); a.cyl('dark', 0, 2.1, 0, .07, 4.2, 'y', .045, 10); a.box('granite', 0, .15, 0, .36, .3, .36); a.box('dark', 0, 4.2, .28, .08, .06, .7); a.box('dark', 0, 4.18, .5, .24, .08, .4); }

  // ---- moving parts ----
  items() {
    const G = (o, p) => { const g = new THREE.Group(); g.position.set(o.x, o.y, o.z); this.scene.add(g); g.userData.zone = o.f ? '1' : o.z > 5.4 ? 'y' : '0'; return g; };
    const part = (par, mat, x, y, z, w, h, d) => { const m = new THREE.Mesh(this.metreUV(new THREE.BoxGeometry(w, h, d)), this.mat(mat)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; par.add(m); return m; };
    for (const it of L.items) {
      if (it.type === 'door') {
        const g = G({ ...it, x: it.axis === 'x' ? it.a : it.at, z: it.axis === 'x' ? it.at : it.a }), w = it.b - it.a, p = new THREE.Group(); g.add(p); if (it.axis === 'z') g.rotation.y = -PI / 2;
        part(p, it.kind === 'bath' ? 'woodv' : 'wood', w / 2, 1.09, 0, w - .02, 2.17, .045);
        for (const s of [-1, 1]) { if (it.kind === 'studio') { part(p, 'dark', w - .1, 1.12, s * .035, .07, .26, .03); part(p, 'steel', w - .1, .86, s * .05, .025, .24, .02); } else { part(p, 'steel', w - .08, 1.02, s * .03, .05, .16, .015); part(p, 'steel', w - .13, 1.03, s * .06, .12, .02, .02); } } part(p, 'steel', w / 2, .1, .026, w - .1, .14, .004);
        this.dyn.set(it.id, { it, v: 0, set: v => p.rotation.y = (it.axis === 'z' ? -1 : 1) * v * 1.75 });
      } else if (it.type === 'ward') {
        const g = G(it), a = []; it.type === 'ward' && (this.wardRoot = g); for (const s of [-1, 1]) { const p = new THREE.Group(); p.position.z = s * .84; g.add(p); part(p, 'woodv', 0, 1.13, -s * .42, .035, 2.1, .82); part(p, 'steel', it.dir * .03, 1.1, -s * .74, .02, .22, .02); for (let i = 0; i < 5; i++) part(p, 'dark', it.dir * .019, 1.62 + i * .05, -s * .42, .004, .014, .46); a.push([p, s]); }
        this.dyn.set(it.id, { it, v: 0, root: this.wardRoot, set: v => a.forEach(([p, s]) => p.rotation.y = -s * it.dir * v * 1.9) });
      } else if (it.type === 'drawer') {
        const g = G(it), p = new THREE.Group(); g.add(p); const y = it.ay - it.y, x = it.axis === 'x', w = it.w, h = it.h, d = .34, D = it.dir, q = (m, a, b, c, e, f, k) => x ? part(p, m, c, b, a, k, f, e) : part(p, m, a, b, c, e, f, k);
        q('wood', 0, y, D * .01, w, h, .022); q('woodv', 0, y - h / 2 + .01, -D * d / 2, w - .04, .012, d); for (const s of [-1, 1]) q('woodv', s * (w / 2 - .03), y, -D * d / 2, .012, h * .8, d); q('woodv', 0, y, -D * d, w - .04, h * .8, .012); q('steel', 0, y, D * .035, .16, .018, .018);
        this.dyn.set(it.id, { it, v: 0, set: v => p.position[x ? 'x' : 'z'] = D * v * .3 });
      } else if (it.type === 'cab') {
        const g = G(it), D = it.dir, p = new THREE.Group(); part(g, 'white', -D * .02, 1.6, 0, .2, .6, .5).material = this.mat('white'); p.position.set(D * .09, 1.6, -.25); g.add(p); part(p, 'chrome', D * .012, 0, .25, .018, .6, .5);
        this.dyn.set(it.id, { it, v: 0, set: v => p.rotation.y = D * v * 1.9 });
      } else if (it.type === 'gate') {
        const g = G({ x: 25, y: 0, z: 40, f: 0 }), W = (L.GATE.x1 - L.GATE.x0) / 2, lv = []; this.padlocks = [];
        for (const s of [-1, 1]) { const p = new THREE.Group(); p.position.x = s * W; g.add(p); for (const y of [.12, 1.1, 2.1, 3]) part(p, 'rust', -s * W / 2, y, 0, W - .04, .07, .06); for (let i = 0; i <= 10; i++) { part(p, 'rust', -s * (W - .04) * i / 10, 1.6, 0, .035, 3, .035); const c = new THREE.Mesh(new THREE.ConeGeometry(.045, .18, 6), this.mat('rust')); c.position.set(-s * (W - .04) * i / 10, 3.2, 0); p.add(c); } part(p, 'rust', -s * W / 2, .62, 0, W - .06, .9, .015); lv.push([p, s]); }
        for (let i = 0; i < 4; i++) { const k = new THREE.Group(), y = .78 + i * .36; k.position.set(0, y, -.09); part(k, 'rust', 0, .04, .05, .5, .05, .03); const sh = new THREE.Mesh(new THREE.TorusGeometry(.055, .014, 8, 16, PI), this.mat('chrome')); sh.position.y = .04; k.add(sh); const b = new THREE.Mesh(new THREE.BoxGeometry(.17, .15, .06), new THREE.MeshStandardMaterial({ color: 0xa9802c, metalness: .95, roughness: .3, emissive: 0x2a1800 })); b.position.y = -.04; k.add(b); part(k, 'dark', 0, -.04, -.032, .022, .05, .004); g.add(k); this.padlocks.push(k); }
        this.dyn.set('gate', { it, v: 0, slow: true, set: v => lv.forEach(([p, s]) => p.rotation.y = -s * v * 1.45) });
      }
    }
  }
  setLocks(n) { this.padlocks.forEach((k, i) => { k.visible = i >= n; }); }

  // ---- lights ----
  lights() {
    const S = this.scene; this.hemi = new THREE.HemisphereLight(0x5b76a8, 0x1a1411, .5); S.add(this.hemi);
    const m = this.moon = new THREE.DirectionalLight(0xa9c4ff, 2.5); m.position.set(25 - 22, 46, 15 + 42); m.target.position.set(25, 0, 15); m.castShadow = true; const c = m.shadow.camera; c.left = -46; c.right = 46; c.top = 34; c.bottom = -34; c.near = 5; c.far = 130; m.shadow.mapSize.set(this.Q.moon, this.Q.moon); m.shadow.bias = -.0006; m.shadow.normalBias = .035; S.add(m, m.target);
    this.pool = []; for (let i = 0; i < this.Q.lamps; i++) { const p = new THREE.PointLight(0xffffff, 0, 11, 1.7); S.add(p); this.pool.push({ l: p, lamp: null, k: 0 }); }
    const tube = new THREE.BoxGeometry(1.3, .05, .16), bulb = new THREE.SphereGeometry(.075, 10, 8), head = new THREE.BoxGeometry(.2, .03, .34), glow = softTex();
    for (const q of L.lamps) { const m = new THREE.Mesh(q.kind === 'tube' ? tube : q.kind === 'post' ? head : bulb, new THREE.MeshBasicMaterial({ color: q.c })); m.position.set(q.x, q.y + .03, q.z); S.add(m); q.mesh = m; q.col = new THREE.Color(q.c); q.seed = q.x * 7.3 + q.z * 3.1 + q.f * 11; if (q.p) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: q.c, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .3 })); s.scale.setScalar(q.kind === 'post' ? 2.6 : 1.3); s.position.copy(m.position); s.position.y -= .06; S.add(s); q.glow = s; } q.on = 1; }
  }
  sky() {
    const S = this.scene, g = new THREE.SphereGeometry(170, 24, 16);
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: this.time }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;uniform float t;float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){vec3 v=normalize(d);vec3 mo=normalize(vec3(-22.,46.,42.));float u=max(v.y,0.);vec3 c=mix(vec3(.028,.04,.07),vec3(.005,.009,.022),pow(u,.5));vec2 q=v.xz/(u+.18)*2.2+t*.008;float cl=n(q)*.5+n(q*2.1)*.3+n(q*4.3)*.2;float a=dot(v,mo);float halo=pow(max(a,0.),24.);
vec2 sp=v.xz/(u+.3)*90.;float st=step(.9965,h(floor(sp)))*smoothstep(.5,.1,length(fract(sp)-.5));c+=st*.5*(1.-cl);c+=vec3(.16,.2,.28)*halo*.5;c=mix(c,vec3(.05,.065,.095)*(1.+halo*5.),smoothstep(.45,.8,cl)*.8);
float disc=smoothstep(.99925,.9994,a);vec3 mc=vec3(1.5,1.55,1.5)*(.72+.35*n(v.xy*120.));c=mix(c,mc,disc*(1.-smoothstep(.62,.95,cl)*.7));gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}` }); this.skyMesh = new THREE.Mesh(g, m); this.skyMesh.position.set(25, 0, 15); S.add(this.skyMesh);
    const tx = softTex('rgba(150,170,205,1)'); this.mist = []; for (let i = 0; i < this.Q.mist; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, opacity: .05, depthWrite: false })); s.scale.set(14, 4, 1); s.position.set(-10 + (i * 37 % 70), 1 + (i % 3) * .5, 9 + (i * 23 % 29)); s.userData.x = s.position.x; S.add(s); this.mist.push(s); }
  }
  environment(renderer) { // image based light from a small procedural night scene
    const s = new THREE.Scene(), sky = this.skyMesh.clone(); sky.position.set(0, 0, 0); s.add(sky); const add = (c, i, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    add(0x9db8ff, 5, -20, 42, 38, 14, 14); add(0xffb066, 2.2, 30, 8, -12, 10, 1.6); add(0xffb066, 1.6, -28, 8, -14, 10, 1.6); add(0x2a3550, .5, 0, -30, 0, 90, 90);
    const p = new THREE.PMREMGenerator(renderer); this.scene.environment = p.fromScene(s, .03, .1, 400).texture; this.scene.environmentIntensity = .42; p.dispose();
  }
  lampLevel(q, t) { // 0..1
    if (!q.p) return 0; const n = Math.sin(t * 13 + q.seed) * Math.sin(t * 7.3 + q.seed * 2) * Math.sin(t * 3.1 + q.seed * .7), slow = Math.sin(t * .7 + q.seed);
    if (q.fl > .6) return n > .12 + (1 - q.fl) * .5 || slow > .82 ? .06 : 1 - Math.max(0, n) * .5; return 1 - q.fl * .25 * (.5 + n * .5) - (slow > .985 ? .8 : 0);
  }
  update(t, dt, cam, hyper) {
    this.time.value = t; const fl = cam.y > 3.2 ? 1 : 0;
    for (const d of this.dyn.values()) { const g = d.it.open ? 1 : 0; if (d.v !== g) { const s = dt * (d.slow ? .5 : 2.6); d.v = Math.abs(g - d.v) < s ? g : d.v + Math.sign(g - d.v) * s; const e = d.v * d.v * (3 - 2 * d.v); d.set(e); this.moon.shadow.needsUpdate = true; } }
    for (const q of L.lamps) { q.lv = this.lampLevel(q, t) * (hyper ? (Math.sin(t * 5 + q.x * .2) > 0 ? 1 : .15) : 1); q.mesh.material.color.copy(q.col).multiplyScalar(.04 + q.lv * 1.9); if (hyper) q.mesh.material.color.lerp(new THREE.Color(2, .1, .05), .7); if (q.glow) q.glow.material.opacity = q.lv * .28; q.d = (q.x - cam.x) ** 2 + (q.z - cam.z) ** 2 + (q.f !== fl && q.kind !== 'post' ? 250 : 0) + (q.p ? 0 : 1e6) + ((q.z < 0) !== (cam.z < 0) ? 22 : 0); }
    const want = L.lamps.slice().sort((a, b) => a.d - b.d).slice(0, this.pool.length);
    for (const s of this.pool) { if (s.lamp && !want.includes(s.lamp)) { s.k -= dt * 5; if (s.k <= 0) s.lamp = null; } else if (s.lamp) s.k = Math.min(1, s.k + dt * 5); if (!s.lamp) { const n = want.find(q => !this.pool.some(o => o.lamp === q)); if (n) { s.lamp = n; s.k = 0; s.l.position.set(n.x, n.y - .22, n.z); s.l.color.copy(n.col); s.l.distance = n.kind === 'post' ? 17 : 10; } } s.l.intensity = s.lamp ? s.lamp.p * s.k * s.lamp.lv : 0; if (hyper && s.lamp) s.l.color.copy(s.lamp.col).lerp(RED, .75); }
    for (const m of this.mist) m.position.x = m.userData.x + Math.sin(t * .05 + m.userData.x) * 6;
  }
  // ---- planar reflection for the polished floors of the storey the camera is on ----
  initReflection(w, h) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: false }); this.refl.map.value = this.rt.texture; this.rcam = new THREE.PerspectiveCamera(); }
  reflect(renderer, cam, hide) {
    const on = cam.position.z < 9 && cam.position.y > .2; this.refl.on.value = on ? 1 : 0; if (!on) return;
    const y = cam.position.y > 3.5 ? H : 0, rc = this.rcam; this.refl.y.value = y; cam.updateMatrixWorld();
    const p = cam.getWorldPosition(V()), d = cam.getWorldDirection(V()), up = V(0, 1, 0).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()));
    rc.position.set(p.x, 2 * y - p.y, p.z); rc.up.set(up.x, -up.y, up.z); rc.lookAt(p.x + d.x, 2 * y - p.y - d.y, p.z + d.z); rc.near = cam.near; rc.far = 60; rc.updateMatrixWorld(); rc.projectionMatrix.copy(cam.projectionMatrix);
    this.refl.mat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(V(0, 1, 0), V(0, y + .004, 0)).applyMatrix4(rc.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), pm = rc.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(cp.x) + pm[8]) / pm[0], (Math.sign(cp.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
    cp.multiplyScalar(2 / cp.dot(q)); pm[2] = cp.x; pm[6] = cp.y; pm[10] = cp.z + 1; pm[14] = cp.w; rc.projectionMatrixInverse.copy(rc.projectionMatrix).invert();
    const vis = [...this.floors, ...hide].filter(m => m.visible); vis.forEach(m => m.visible = false); const sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; this.refl.on.value = 0;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, rc); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = sh; vis.forEach(m => m.visible = true); this.refl.on.value = 1;
  }
}
const RED = new THREE.Color(1, .08, .04);

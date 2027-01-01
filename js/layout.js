// Pure data: building geometry, colliders, interactables and the navigation grid.
// No Three.js here, so the host simulation can run (and be tested) without a renderer.
// Units are metres. x runs along the corridor, z towards the yard, y up.
export const H = 3.6, CEIL = 3.35;
export const ROOMS = 5, ROOM_W = 8, RX = 10;
export const GATE = { x0: 22.6, x1: 27.4, z: 40 };
export const SPAWNS = [[3, 15], [7, 15], [5, 17], [2, 18], [8, 18], [5, 14]];
export const CREATURE_SPAWN = [47, H, 2.5];

export const boxes = [], solids = [], items = [], props = [], lamps = [], zones = [];
const ITEM = {};
export const item = id => ITEM[id];

function solid(x0, y0, z0, x1, y1, z1, o = {}) {
  const s = { x0: Math.min(x0, x1), y0, z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1, z1: Math.max(z0, z1),
    move: o.move !== false, sight: o.sight !== false, wall: !!o.wall, on: true };
  solids.push(s); return s;
}
function box(mat, x0, y0, z0, x1, y1, z1, o = {}) {
  boxes.push({ mat, x0: Math.min(x0, x1), y0, z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1, z1: Math.max(z0, z1), cast: o.cast !== false });
  if (o.solid !== false) return solid(x0, y0, z0, x1, y1, z1, o);
}
const prop = (type, o) => { props.push({ type, ...o }); };
function addItem(o) { o.open = false; ITEM[o.id] = o; items.push(o); return o; }

// A wall along an axis with openings [{a,b,y0,y1}], trimmed with granite like the reference corridor.
function wall(axis, at, a, b, y, h, t, mat, ops = [], o = {}) {
  const put = (m, p, q, y0, y1, th, oo) => axis === 'x'
    ? box(m, p, y0, at - th / 2, q, y1, at + th / 2, oo) : box(m, at - th / 2, y0, p, at + th / 2, y1, q, oo);
  ops = [...ops].sort((m, n) => m.a - n.a);
  let c = a;
  const W = { wall: true }, N = { solid: false, cast: false };
  const trim = o.trim !== false;
  const run = (p, q) => {
    if (q - p < 0.01) return;
    put(mat, p, q, y, y + h, t, W);
    if (trim) { put('granite', p, q, y, y + 0.24, t + 0.05, N); put('trim', p, q, y + h - 0.12, y + h, t + 0.07, N); }
  };
  for (const w of ops) {
    run(c, w.a);
    if (w.y0 > 0) { put(mat, w.a, w.b, y, y + w.y0, t, W); if (trim) put('granite', w.a, w.b, y, y + 0.24, t + 0.05, N); }
    put(mat, w.a, w.b, y + w.y1, y + h, t, W);
    if (w.frame !== false) {
      const f = 0.11, T = t + 0.07;
      put('granite', w.a - f, w.a, y + w.y0, y + w.y1 + f, T, N); put('granite', w.b, w.b + f, y + w.y0, y + w.y1 + f, T, N);
      put('granite', w.a, w.b, y + w.y1, y + w.y1 + f, T, N);
      if (w.y0 > 0) put('granite', w.a - f, w.b + f, y + w.y0 - f, y + w.y0, T, N);
    }
    if (w.win) {
      const p = { move: true, sight: false };
      axis === 'x' ? solid(w.a, y + w.y0, at - .05, w.b, y + w.y1, at + .05, p) : solid(at - .05, y + w.y0, w.a, at + .05, y + w.y1, w.b, p);
      prop('bars', { axis, at, a: w.a, b: w.b, y0: y + w.y0, y1: y + w.y1 });
    }
    c = w.b;
  }
  run(c, b);
}
function door(id, axis, at, a, b, y, kind, swing) {
  const s = axis === 'x' ? solid(a, y, at - .04, b, y + 2.2, at + .04, { wall: false }) : solid(at - .04, y, a, at + .04, y + 2.2, b, { wall: false });
  const m = (a + b) / 2;
  addItem({ id, type: 'door', kind, axis, at, a, b, y, swing, solid: s, x: axis === 'x' ? m : at, z: axis === 'x' ? at : m, ay: y + 1.15, f: y > 1 ? 1 : 0 });
}

// ---------- structure ----------
for (let f = 0; f < 2; f++) {
  const y = f * H;
  // floors: the polished corridor and hall, then the rooms
  if (f) {
    box('slab', 0, CEIL, -1, 50, H - .02, 5, { move: false, wall: true });
    box('slab', 5.3, CEIL, -9, 50, H - .02, -1, { move: false, wall: true });
    box('slab', -9, CEIL, -9, 0, H - .02, 5, { move: false, wall: true });
  }
  prop('floor', { mat: 'tile', x0: 0, x1: 50, z0: -1, z1: 5, y });
  prop('floor', { mat: 'tile', x0: 5.3, x1: 10, z0: -6, z1: -1, y });
  // corridor wall, north wall and ends
  const ops = [];
  for (let i = 0; i < ROOMS; i++) {
    const x0 = RX + i * ROOM_W, mir = i % 2 === 1, u = v => mir ? x0 + ROOM_W - v : x0 + v;
    const d = [u(1), u(2.2)].sort((p, q) => p - q), w = [u(3.6), u(6.4)].sort((p, q) => p - q);
    ops.push({ a: d[0], b: d[1], y0: 0, y1: 2.2 }, { a: w[0], b: w[1], y0: .95, y1: 2.35, win: true });
    room(f, i, x0, y, u, mir, d);
  }
  wall('x', 0, RX, 50, y, CEIL, .2, 'cream', ops);
  for (let i = 0; i <= ROOMS; i++) wall('z', RX + i * ROOM_W, -9, i === ROOMS ? 5 : 0, y, CEIL, .2, 'cream');
  const nw = []; for (let i = 0; i < ROOMS; i++) { const m = i % 2 ? RX + i * 8 + 8 - 3.9 : RX + i * 8 + 3.9; nw.push({ a: m - .7, b: m + .7, y0: 1.1, y1: 2.3, win: true }); }
  wall('x', -9, RX, 50, y, CEIL, .24, 'cream', nw);
  wall('x', -9, 0, RX, y, H, .24, 'cream');
  wall('z', 0, -9, 5, y, f ? CEIL : H, .24, 'cream', f ? [{ a: 2, b: 3.2, y0: 0, y1: 2.2 }] : []);
  // yard side: arches with a parapet; the hall is the open entrance at ground level
  for (let x = f ? 2 : 10; x < 50; x += 4) {
    const open = !f && x === 42;
    box('pink', x - .28, y, 4.75, x + .28, y + CEIL, 5.3, { wall: true });
    if (!open) { box('cream', x + .28, y, 4.9, x + 3.72, y + .95, 5.15, { wall: true }); box('granite', x + .2, y + .95, 4.84, x + 3.8, y + 1.03, 5.22, { solid: false }); solid(x + .28, y + .95, 4.95, x + 3.72, y + 2.9, 5.1, { sight: false }); }
    solid(x + .28, y + 2.9, 4.75, x + 3.72, y + CEIL, 5.3);
    prop('arch', { x0: x + .28, x1: x + 3.72, y: y + 1.9, top: y + CEIL, z: 5.02 });
  }
  if (!f) {
    box('pink', -.2, 0, 4.7, 1.2, CEIL, 5.3, { wall: true }); box('pink', 8.8, 0, 4.7, 10, CEIL, 5.3, { wall: true });
    box('pink', 1.2, 2.85, 4.75, 8.8, CEIL, 5.3, { wall: true });
  } else box('pink', -.2, H, 4.75, 2, H + CEIL, 5.3, { wall: true });
  // stairs beside the lift
  prop('stairs', { y, blocked: f === 1 });
  solid(2.68, y - (f ? 1.8 : 0), -6.4, 2.92, y + H + (f ? 0 : 1), -1, { sight: false });
  solid(5.2, y, -6, 5.5, y + CEIL, -1, { sight: false });
  if (!f) solid(0, 0, -6.3, 2.7, 1.5, -1.05);
  wall('z', 5.6, -9, -6, y, H, .6, 'cream');
  // lift shaft
  box('cream', 5.9, y, -6.2, 7.2, y + CEIL, -6, { wall: true }); box('cream', 8.8, y, -6.2, 10, y + CEIL, -6, { wall: true });
  box('cream', 7.2, y + 2.3, -6.2, 8.8, y + CEIL, -6, { wall: true });
  solid(7.2, y, -6.3, 8.8, y + 2.3, -6.1, { wall: true });
  prop('liftdoor', { x: 8, y, z: -6.08 });
  addItem({ id: 'lift' + f, type: 'lift', x: 9.25, z: -5.95, y, ay: y + 1.3, f });
  prop('sign', { kind: 'lift', x: 6.55, y: y + 1.75, z: -5.97, w: .75, h: .95 });
  prop('firehose', { x: 9.86, y: y + 1.2, z: -2.6 });
  prop('shoerack', { x: 9.6, y, z: -4.6 }); solid(9.35, y, -5.3, 9.9, y + .5, -3.9, { sight: false });
  box('ceil', 0, y + CEIL - .06, -1, 50, y + CEIL - .01, 4.75, { solid: false }); box('ceil', 5.9, y + CEIL - .06, -6, 10, y + CEIL - .01, -1, { solid: false });
  for (let x = 14; x < 50; x += 4) box('ceil', x - .15, y + CEIL - .42, .1, x + .15, y + CEIL - .05, 4.75, { solid: false });
  for (const x of [5, 12, 20, 28, 36, 44]) lamps.push({ x, y: y + CEIL - .14, z: x === 5 ? 1.5 : 2.4, c: 0xffc98a, p: 9, fl: x === 5 ? .15 : [.9, .3, 1, .5, .8][((x - 12) / 8 + f * 2) % 5], f, kind: 'tube' });
}
box('slab', -9, H + CEIL, -9, 50, 7.2, 5.3, { move: false });
// blocked way up to floors 2 and 3
solid(2.9, H, -1.7, 5.2, H + CEIL, -1, { sight: false });
prop('rubble', { x: 4.05, y: H, z: -1.7 }); prop('tape', { x0: 2.8, x1: 5.3, y: H, z: -.95 });
prop('sign', { kind: 'closed', x: 4.05, y: H + 1.45, z: -.92, w: 1.1, h: .55 });
// closed mass under the studio and the upper storeys seen from the yard
box('pink', -9, 0, -9, -.12, CEIL, 5.2, { wall: true });
prop('facade', { x0: -9, x1: 50, y0: 7.2, y1: 14.2, z0: -9, z1: 5.25 });

function room(f, i, x0, y, u, mir, d) {
  const n = `${f}${i}`, sgn = mir ? -1 : 1;
  const ubox = (m, a, y0, z0, b, y1, z1, o) => box(m, u(a), y + y0, z0, u(b), y + y1, z1, o);
  prop('floor', { mat: 'roomfloor', x0, x1: x0 + 8, z0: -9, z1: 0, y, v: i });
  const b0 = Math.min(u(5), u(8)), b1 = Math.max(u(5), u(8));
  prop('floor', { mat: 'wetfloor', x0: b0, x1: b1, z0: -9, z1: -5.6, y: y + .012 });
  box('ceil', x0, y + CEIL - .06, -9, x0 + 8, y + CEIL - .01, 0, { solid: false });
  door('d' + n, 'x', 0, d[0], d[1], y, 'room', -1);
  prop('sign', { kind: 'num', text: `${f ? 1 : 0}0${i + 1}`, x: u(2.62), y: y + 1.75, z: .13, w: .34, h: .2 });
  // bathroom
  wall('z', u(5), -9, -5.6, y, CEIL, .14, 'bathwall', [], { trim: false });
  const bd = [u(5.6), u(6.6)].sort((p, q) => p - q);
  wall('x', -5.6, b0, b1, y, CEIL, .14, 'bathwall', [{ a: bd[0], b: bd[1], y0: 0, y1: 2.2 }], { trim: false });
  door('b' + n, 'x', -5.6, bd[0], bd[1], y, 'bath', -1);
  for (const [a, b, za, zb] of [[5.07, 7.9, -8.88, -8.84], [7.86, 7.9, -8.88, -5.67]]) ubox('bathwall', a, 0, za, b, 2.3, zb, { solid: false });
  prop('toilet', { x: u(7.3), y, z: -8.4 }); ubox('none', 7.0, 0, -8.8, 7.6, .8, -8.0, { sight: false });
  prop('shower', { x: u(5.65), y, z: -8.3, s: sgn });
  solid(u(5.1), y, -7.78, u(6.25), y + 2, -7.72, { sight: false });
  prop('sink', { x: u(7.62), y, z: -6.6, s: sgn }); solid(u(7.3), y, -7, u(7.9), y + .85, -6.2, { sight: false });
  addItem({ id: 'c' + n, type: 'cab', x: u(7.78), y, z: -6.6, ay: y + 1.6, dir: -sgn, f, key: [u(7.72), y + 1.5, -6.6] });
  // bedroom
  prop('bed', { x: u(1.2), y, z: -7.7, v: i + f * 5 });
  solid(u(.35), y + .36, -8.85, u(2.05), y + .75, -6.55, { sight: false });
  addItem({ id: 'e' + n, type: 'bed', x: u(1.6), y, z: -6.9, ay: y + .45, f, hide: [u(1.25), y, -7.4], stand: [u(2.6), -6.6], look: [u(2.6), -6.2] });
  prop('stand', { x: u(2.5), y, z: -8.6 }); solid(u(2.2), y, -8.88, u(2.8), y + .6, -8.35, { sight: false });
  addItem({ id: 'n' + n, type: 'drawer', axis: 'z', x: u(2.5), y, z: -8.35, ay: y + .42, dir: 1, w: .5, h: .2, f, key: [u(2.5), y + .44, -8.12] });
  prop('dresser', { x: u(.38), y, z: -3.6, s: sgn }); solid(u(.1), y, -4.3, u(.66), y + 1, -2.9, { sight: false });
  addItem({ id: 'r' + n, type: 'drawer', axis: 'x', x: u(.66), y, z: -3.6, ay: y + .74, dir: sgn, w: 1.2, h: .24, f, key: [u(.92), y + .76, -3.6] });
  prop('ward', { x: u(7.5), y, z: -2.4, s: -sgn });
  solid(u(7.12), y, -3.25, u(7.9), y + 2.25, -1.55);
  addItem({ id: 'w' + n, type: 'ward', x: u(7.12), y, z: -2.4, ay: y + 1.25, dir: -sgn, f, hide: [u(7.5), y, -2.4], stand: [u(6.3), -2.4], look: [u(4), -2.4], key: [u(7.35), y + .4, -2.65] });
  prop('desk', { x: u(4.15), y, z: -8.55, fallen: (i + f) % 3 === 1 }); solid(u(3.5), y, -8.88, u(4.8), y + .78, -8.25, { sight: false });
  prop('rug', { x: u(3.3), y: y + .01, z: -4.6, v: i });
  lamps.push({ x: u(3.5), y: y + CEIL - .14, z: -3.8, c: i % 2 ? 0xffb070 : 0xffd9a8, p: (i + f) % 3 === 2 ? 0 : 4.5, fl: (i + f) % 2 ? .25 : .8, f, kind: 'bulb' });
  lamps.push({ x: u(6.5), y: y + CEIL - .14, z: -7.3, c: 0xbfe6df, p: 3, fl: .7, f, kind: 'bulb' });
  zones.push({ id: n, x0, x1: x0 + 8, z0: -9, z1: 0, f });
}

// ---------- corner studio: design bay, edit bay, render and review bay ----------
{
  const y = H;
  prop('floor', { mat: 'carpet', x0: -9, x1: 0, z0: -9, z1: 5, y });
  box('ceil', -9, y + CEIL - .06, -9, 0, y + CEIL - .01, 5, { solid: false });
  wall('z', -9, -9, 5, y, CEIL, .24, 'studio', [{ a: 1, b: 3.4, y0: .95, y1: 2.35, win: true }, { a: -7.6, b: -5.6, y0: .95, y1: 2.35, win: true }]);
  wall('x', -9, -9, 0, y, CEIL, .24, 'studio');
  wall('x', 5, -9, 0, y, CEIL, .24, 'studio', [{ a: -7.4, b: -4.4, y0: .95, y1: 2.35, win: true }]);
  box('studio', -.14, y, -9, -.121, y + CEIL, 1.88, { solid: false }); box('studio', -.14, y, 3.32, -.121, y + CEIL, 5, { solid: false });
  door('ds', 'z', 0, 2, 3.2, y, 'studio', -1);
  prop('sign', { kind: 'studio', x: .15, y: y + 2.6, z: 2.6, w: 1.3, h: .36, ry: Math.PI / 2 });
  prop('keypad', { x: .14, y: y + 1.35, z: 1.72 });
  // glass partitions make the three parts
  for (const [z, a, b] of [[.3, -3.2, -1.7], [-4.3, -7.3, -5.8]]) {
    for (const [p, q] of [[-8.88, a], [b, -.14]]) { prop('glass', { x0: p, x1: q, y, z }); solid(p, y, z - .06, q, y + CEIL, z + .06, { sight: false, wall: true }); }
    box('dark', a - .06, y, z - .05, a, y + 2.3, z + .05, { solid: false }); box('dark', b, y, z - .05, b + .06, y + 2.3, z + .05, { solid: false }); box('dark', -8.88, y + 2.3, z - .05, -.14, y + 2.4, z + .05, { solid: false });
  }
  const station = (x, z, scr, n = 2, dir = 1) => { prop('station', { x, y, z, scr, n, dir }); solid(x - .85, y, z - .38, x + .85, y + .78, z + .38, { sight: false }); };
  station(-7.6, 4.35, 'design', 2, -1); station(-5.4, 4.35, 'type', 2, -1); station(-7.6, .95, 'logo', 1, 1);
  station(-7.6, -.3, 'edit', 2, -1); station(-5.2, -.3, 'grade', 2, -1); station(-2.2, -3.75, 'edit', 1, 1);
  station(-3.2, -8.45, 'render', 2, 1); station(-1.2, -8.45, 'audio', 1, 1);
  prop('rack', { x: -8.4, y, z: -8.2 }); solid(-8.85, y, -8.85, -7.9, y + 2, -7.6);
  prop('sofa', { x: -1, y, z: -5.6 }); solid(-1.5, y, -6.6, -.2, y + .7, -4.7, { sight: false });
  prop('bigscreen', { x: -5.3, y: y + 1.65, z: -8.85 });
  prop('foam', { x: -.16, y: y + 1.6, z: -2 });
  prop('softbox', { x: -6.6, y, z: -7.6 });
  for (const [k, x, z] of [['s0', -6.2, 4.0], ['s1', -4.1, -.65], ['s2', -2.2, -8.1]]) {
    const dir = k === 's2' ? 1 : -1;
    box('dark', x - .25, y, z - .28 * dir - .25, x + .25, y + .62, z - .28 * dir + .25, { sight: false });
    addItem({ id: k, type: 'drawer', axis: 'z', x, y, z: z - .03 * dir, ay: y + .44, dir, w: .44, h: .2, f: 1, key: [x, y + .46, z + .2 * dir] });
  }
  for (const [x, z] of [[-4.5, 2.6], [-4.5, -2], [-4.5, -6.6]]) lamps.push({ x, y: y + CEIL - .14, z, c: 0xc4d6ff, p: 8, fl: .5, f: 1, kind: 'tube' });
  zones.push({ id: 'studio', x0: -9, x1: 0, z0: -9, z1: 5, f: 1 });
}

// ---------- yard ----------
prop('floor', { mat: 'paver', x0: -14, x1: 64, z0: 5, z1: 40, y: 0 });
prop('floor', { mat: 'asphalt', x0: -14, x1: 64, z0: 40, z1: 62, y: -.01 });
const per = (x0, z0, x1, z1) => { box('pink', x0, 0, z0, x1, 2.9, z1, { wall: true }); box('granite', x0 - .05, 2.9, z0 - .05, x1 + .05, 3.05, z1 + .05, { solid: false }); };
per(-14, 39.8, GATE.x0 - .6, 40.2); per(GATE.x1 + .6, 39.8, 64, 40.2); per(-14.2, 5, -13.8, 40); per(63.8, 5, 64.2, 40);
per(-14, 4.9, -9, 5.2); per(50.1, 4.9, 64, 5.2);
for (const x of [GATE.x0 - .6, GATE.x1]) { box('pink', x, 0, 39.55, x + .6, 4.1, 40.45, { wall: true }); box('granite', x - .08, 4.1, 39.45, x + .68, 4.3, 40.55, { solid: false }); }
const gateSolid = solid(GATE.x0, 0, 39.9, GATE.x1, 3.2, 40.1, { sight: false });
addItem({ id: 'gate', type: 'gate', x: 25, y: 0, z: 39.8, ay: 1.35, f: 0, solid: gateSolid });
solid(-14, 0, 47, 64, 4, 47.4); solid(14, 0, 40.2, 14.3, 4, 47); solid(36, 0, 40.2, 36.3, 4, 47);
// entrance portico
for (const [x, z] of [[1.4, 11], [8.6, 11]]) { box('pink', x - .32, 0, z - .32, x + .32, 3.3, z + .32, { wall: true }); box('granite', x - .4, 0, z - .4, x + .4, .5, z + .4, { solid: false }); }
box('pink', .7, 3.3, 5.3, 9.3, 3.75, 11.7, { solid: false }); prop('balustrade', { x0: .7, x1: 9.3, z: 11.6, y: 3.75 });
lamps.push({ x: 5, y: 3.2, z: 8.2, c: 0xffb765, p: 10, fl: .35, f: 0, kind: 'bulb' });
[[14, 15, .04, 0], [18.5, 15, -.05, 1], [35, 16, .1, 2], [40, 15.5, 0, 3], [-6, 22, 1.5, 4], [56, 20, 1.62, 5]].forEach(([x, z, r, v], i) => {
  const side = Math.abs(Math.sin(r)) > .7;
  prop('car', { x, z, r, v, i }); side ? solid(x - 2.15, 0, z - .95, x + 2.15, 1.4, z + .95, {}) : solid(x - .95, 0, z - 2.15, x + .95, 1.4, z + 2.15, {});
  const st = side ? [x, z + 1.5] : [x + 1.5, z];
  addItem({ id: 'k' + i, type: 'car', x: side ? x : x + .8, y: 0, z: side ? z + .8 : z, ay: 1, r, f: 0, hide: [x, 0, z], stand: st, look: [5, 5] });
});
for (let k = 0; k < 4; k++) for (let j = 0; j < 6; j++) { const x = 11 + k * 8 + j * .85 + (k > 1 ? 3 : 0), z = 27; prop('bike', { x, z: z + (j % 2) * .12, r: .12 * Math.sin(j * 7 + k), v: (k * 3 + j) % 5 }); if (!j) solid(x - .4, 0, z - .9, x + 4.7, 1, z + .9, { sight: false }); }
for (const [x, z] of [[11, 31], [15.5, 31], [20, 31], [30, 31], [34.5, 31], [39, 31], [43.5, 31]]) {
  prop('planter', { x, z, v: x }); solid(x - .42, 0, z - .42, x + .42, .8, z + .42, { sight: false });
  if (x !== 20 && x !== 43.5) { prop('barrier', { x0: x + .6, x1: x + 3.9, z, sign: x === 15.5 || x === 34.5 }); solid(x + .6, 0, z - .1, x + 3.9, 1, z + .1, { sight: false }); }
}
for (const [x, z, s] of [[-9, 31, 1.3], [57, 32, 1.15], [-10, 11, .9], [55, 10, .9]]) { prop('tree', { x, z, s }); solid(x - .35, 0, z - .35, x + .35, 3, z + .35, {}); }
for (const [x, z] of [[28.5, 22], [3, 34], [48, 34]]) { prop('post', { x, z }); solid(x - .12, 0, z - .12, x + .12, 3, z + .12, { sight: false }); lamps.push({ x, y: 4.1, z: z + .5, c: 0xffa850, p: 16, fl: x === 48 ? .9 : .12, f: 0, kind: 'post' }); }
for (const o of [{ x0: -60, x1: 90, z0: 70, z1: 82, y1: 12 }, { x0: -62, x1: -40, z0: -10, z1: 60, y1: 13 }, { x0: 92, x1: 112, z0: -10, z1: 60, y1: 15 }]) prop('facade', { ...o, y0: 0, far: true });

// ---------- physics helpers ----------
const inStairs = (x, z) => x > 0 && x < 5.35 && z < -1 && z > -9;
export function groundY(x, z, y) {
  if (inStairs(x, z)) {
    const t = Math.min(1, (-1 - z) / 5.4) * 1.8;
    return z < -6.4 ? 1.8 : x > 2.8 ? t : H - t;
  }
  return y > 2.6 && x > -9 && x < 50 && z > -9 && z < 5.3 ? H : 0;
}
export const layerOf = (x, y, z) => inStairs(x, z) ? (x < 2.8 ? 1 : 0) : y > 2 ? 1 : 0;
export function collide(p, r, h, stepUp = .38) {
  for (let it = 0; it < 2; it++) for (const s of solids) {
    if (!s.move || !s.on || p.y + h < s.y0 || p.y + stepUp > s.y1) continue;
    const cx = Math.max(s.x0, Math.min(p.x, s.x1)), cz = Math.max(s.z0, Math.min(p.z, s.z1));
    let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
    else {
      const a = p.x - s.x0, b = s.x1 - p.x, c = p.z - s.z0, e = s.z1 - p.z, m = Math.min(a, b, c, e);
      if (m === a) p.x = s.x0 - r; else if (m === b) p.x = s.x1 + r; else if (m === c) p.z = s.z0 - r; else p.z = s.z1 + r;
    }
  }
}
export function clear(ax, ay, az, bx, by, bz, key = 'sight') {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  for (const s of solids) {
    if (!s[key] || !s.on) continue;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-7) { if (ax < s.x0 || ax > s.x1) continue; } else { let a = (s.x0 - ax) / dx, b = (s.x1 - ax) / dx; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) continue; }
    if (Math.abs(dy) < 1e-7) { if (ay < s.y0 || ay > s.y1) continue; } else { let a = (s.y0 - ay) / dy, b = (s.y1 - ay) / dy; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) continue; }
    if (Math.abs(dz) < 1e-7) { if (az < s.z0 || az > s.z1) continue; } else { let a = (s.z0 - az) / dz, b = (s.z1 - az) / dz; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) continue; }
    return false;
  }
  return true;
}

// ---------- navigation grid (two layers joined on the half landing) ----------
const C = .4, GX = -14, GZ = -9, NX = 195, NZ = 140, N = NX * NZ;
const grid = new Uint8Array(N * 2);
const cx = i => GX + (i + .5) * C, cz = j => GZ + (j + .5) * C;
const blocked = (x, z, y, r) => {
  for (const s of solids) {
    if (!s.move || (s === gateSolid) || ITEM_SOLID.has(s)) continue;
    if (x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r && y + .38 < s.y1 && y + 1.7 > s.y0) return true;
  }
  return false;
};
const ITEM_SOLID = new Set(items.filter(i => i.type === 'door').map(i => i.solid));
for (let l = 0; l < 2; l++) for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const x = cx(i), z = cz(j); let ok, y;
  if (inStairs(x, z)) { ok = l ? x < 2.7 : x > 2.9; y = groundY(x, z, l * H); }
  else if (l) { ok = x > -9 && x < 50 && z > -9 && z < 4.8; y = H; }
  else { ok = z > 5 || (x > 0 && x < 50); y = 0; }
  if (ok && !(x > 5.9 && x < 10 && z < -6) && !blocked(x, z, y, .28)) grid[l * N + j * NX + i] = 1;
}
const idx = (l, x, z) => { const i = Math.floor((x - GX) / C), j = Math.floor((z - GZ) / C); return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : l * N + j * NX + i; };
export function nearest(l, x, z, max = 8) {
  const c = idx(l, x, z); if (c >= 0 && grid[c]) return c;
  const i0 = Math.floor((x - GX) / C), j0 = Math.floor((z - GZ) / C);
  let best = -1, bd = 1e9;
  for (let j = j0 - max; j <= j0 + max; j++) for (let i = i0 - max; i <= i0 + max; i++) {
    if (i < 0 || j < 0 || i >= NX || j >= NZ || !grid[l * N + j * NX + i]) continue;
    const d = (cx(i) - x) ** 2 + (cz(j) - z) ** 2; if (d < bd) { bd = d; best = l * N + j * NX + i; }
  }
  return best;
}
const pt = c => { const l = c >= N ? 1 : 0, r = c - l * N, x = cx(r % NX), z = cz((r / NX) | 0); return { x, z, l, y: groundY(x, z, l * H) }; };
export function walkLine(l, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / .15);
  for (let k = 1; k <= n; k++) { const c = idx(l, ax + (bx - ax) * k / n, az + (bz - az) * k / n); if (c < 0 || !grid[c]) return false; }
  return true;
}
const gS = new Float32Array(N * 2), from = new Int32Array(N * 2), seen = new Uint32Array(N * 2), done = new Uint32Array(N * 2); let stamp = 0;
export function findPath(ax, ay, az, bx, by, bz) {
  const s = nearest(layerOf(ax, ay, az), ax, az), e = nearest(layerOf(bx, by, bz), bx, bz);
  if (s < 0 || e < 0) return null;
  stamp++; const E = pt(e), heap = [], hf = [];
  const push = (c, f) => { let i = heap.length; heap.push(c); hf.push(f); while (i) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = c; hf[i] = f; };
  const pop = () => { const r = heap[0], c = heap.pop(), f = hf.pop(), n = heap.length; if (n) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && hf[k + 1] < hf[k]) k++; if (hf[k] >= f) break; heap[i] = heap[k]; hf[i] = hf[k]; i = k; } heap[i] = c; hf[i] = f; } return r; };
  const h = c => { const l = c >= N, r = c - (l ? N : 0); const x = cx(r % NX), z = cz((r / NX) | 0); return l === !!E.l ? Math.hypot(x - E.x, z - E.z) : Math.hypot(x - 2.8, z + 7.5) + Math.hypot(E.x - 2.8, E.z + 7.5); };
  gS[s] = 0; seen[s] = stamp; from[s] = -1; push(s, h(s));
  while (heap.length) {
    const c = pop(); if (done[c] === stamp) continue; done[c] = stamp;
    if (c === e) break;
    const l = c >= N ? 1 : 0, r = c - l * N, i = r % NX, j = (r / NX) | 0;
    const rel = (n, w) => { const g = gS[c] + w; if (done[n] !== stamp && (seen[n] !== stamp || g < gS[n])) { seen[n] = stamp; gS[n] = g; from[n] = c; push(n, g + h(n)); } };
    for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) {
      if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
      const n = l * N + b * NX + a; if (!grid[n]) continue;
      if (di && dj && (!grid[l * N + j * NX + a] || !grid[l * N + b * NX + i])) continue;
      rel(n, di && dj ? C * 1.414 : C);
    }
    const x = cx(i), z = cz(j);
    if (z < -6.6 && x > 1.6 && x < 4) for (let a = i - 3; a <= i + 3; a++) { const n = (1 - l) * N + j * NX + a; if (grid[n] && (a < i) === (l === 0)) rel(n, Math.abs(a - i) * C); }
  }
  if (done[e] !== stamp) return null;
  const raw = []; for (let c = e; c >= 0; c = from[c]) raw.push(pt(c)); raw.reverse();
  const out = [raw[0]]; let k = 0;
  while (k < raw.length - 1) {
    let m = k + 1; for (let q = Math.min(raw.length - 1, k + 40); q > k + 1; q--) if (raw[q].l === raw[k].l && walkLine(raw[k].l, raw[k].x, raw[k].z, raw[q].x, raw[q].z)) { m = q; break; }
    out.push(raw[m]); k = m;
  }
  return out;
}
export const PATROL = [];
for (let f = 0; f < 2; f++) { for (const x of [4, 14, 24, 34, 47]) PATROL.push([x, f * H, 2.5]); for (let i = 0; i < ROOMS; i++) PATROL.push([RX + i * 8 + 4, f * H, -4.5]); }
PATROL.push([-3, H, 2.5], [-5, H, -2.5], [-4, H, -6.5], [5, 0, 12], [25, 0, 24], [25, 0, 36], [45, 0, 20], [-4, 0, 30]);

export function setOpen(it, o) { it.open = o; if (it.solid) it.solid.on = !o; }

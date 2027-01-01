// Host-side rules: creature brain, hearing and sight, keys, hiding, lives, revive, escape.
// The host's browser runs this; everyone else sends inputs and receives snapshots.
import * as L from './layout.js';
const { H } = L;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const rnd = a => a[Math.floor(Math.random() * a.length)];
const num = (v, d = 0) => Number.isFinite(v) ? v : d;
const lerpAng = (a, b, t) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
export const SPEED = { walk: 2.7, run: 4.6, crouch: 1.35, crawl: .55, cwalk: 3.3, crun: 5.2 };
export const OPENABLE = L.items.filter(i => ['door', 'drawer', 'cab', 'ward'].includes(i.type));
const SPOTS = ['ward', 'bed', 'car'];
const HEAR = { run: 17, walk: 4 };

export class Game {
  constructor({ mode, players, emit }) {
    this.mode = mode; this.emit = emit; this.t = 0; this.over = null; this.locks = 0; this.gate = false; this.P = new Map();
    for (const it of L.items) L.setOpen(it, false);
    const roles = [...players];
    const cre = mode === 'pvp' ? rnd(roles) : null;
    roles.forEach((p, i) => this.addPlayer(p, i, p === cre));
    if (cre && roles.length === 1) ['Bolt', 'Momo', 'Pixel'].forEach((n, i) => this.addPlayer({ id: 'bot' + i, name: n, color: i + 1 }, i + 1, false, true));
    this.C = { x: L.CREATURE_SPAWN[0], y: H, z: 2.5, yaw: Math.PI / 2 * 3, state: 'patrol', anim: 'walk', path: null, wait: 3, target: null, t: 0, seen: {}, mem: null, scr: 0, atk: 0, speed: 0, calm: 20 };
    // one key each in a drawer, a wardrobe, a bathroom and the studio, on both floors, in different rooms
    const rooms = []; for (let f = 0; f < 2; f++) for (let i = 0; i < 5; i++) rooms.push(`${f}${i}`);
    rooms.sort(() => Math.random() - .5);
    let pick = rooms.slice(0, 3); if (pick.every(r => r[0] === '1')) pick[0] = rooms.find(r => r[0] === '0');
    const at = [(Math.random() < .5 ? 'r' : 'n') + pick[0], 'w' + pick[1], 'c' + pick[2], rnd(['s0', 's1', 's2'])];
    this.keys = at.map(c => { const k = L.item(c).key; return { s: 0, in: c, x: k[0], y: k[1], z: k[2], by: null, found: false }; }); // 0 hidden 1 floor 2 carried 3 used
    this.searched = new Set();
  }
  addPlayer(p, i, cre, bot) {
    const s = L.SPAWNS[i % L.SPAWNS.length];
    const q = { id: p.id, name: p.name, color: p.color, x: s[0], y: 0, z: s[1], yaw: 0, pitch: 0, cr: false, sp: false, mv: false, li: true, hide: null, wit: false, st: cre ? 'cre' : 'up', lives: 3, tm: 0, rev: 0, inv: 3, tp: 1, bot: !!bot, gone: 0, B: bot ? { wait: 1 + i, path: null } : null };
    if (cre) { q.x = L.CREATURE_SPAWN[0]; q.y = H; q.z = 2.5; q.yaw = Math.PI / 2; this.cre = p.id; }
    this.P.set(p.id, q); return q;
  }
  survivors() { return [...this.P.values()].filter(p => p.st !== 'cre'); }
  leave(id) {
    const p = this.P.get(id); if (!p) return;
    this.drop(p); this.P.delete(id); this.emit({ e: 'left', name: p.name });
    if (p.st === 'cre') { this.cre = null; this.C.state = 'patrol'; this.C.path = null; this.emit({ e: 'ai' }); } // the bot takes over
  }
  input(id, m) {
    const p = this.P.get(id); if (!p || p.bot) return;
    p.yaw = num(m.yaw); p.pitch = Math.max(-1.6, Math.min(1.6, num(m.pi))); p.cr = !!m.c; p.sp = !!m.s; p.mv = !!m.m; p.li = !!m.l;
    if (m.tp !== p.tp || p.hide || p.lift || p.st === 'out' || p.st === 'spec') return;
    const x = num(m.x, p.x), y = num(m.y, p.y), z = num(m.z, p.z), d = Math.hypot(x - p.x, z - p.z), now = this.t;
    const max = Math.max(1.2, (now - (p.lt ?? now)) * 7 + 1); p.lt = now;
    if (d > max) { p.tp++; return; } // too far for one step: put them back
    p.x = x; p.y = Math.max(-1, Math.min(9, y)); p.z = z;
  }
  near(p, it, r = 3.1) { return Math.hypot(p.x - it.x, p.z - it.z) < r && Math.abs(p.y - it.y) < 2; }
  action(id, m) {
    const p = this.P.get(id); if (!p || this.over) return;
    const it = typeof m.id === 'string' ? L.item(m.id) : null;
    if (m.a === 'open' && it && OPENABLE.includes(it) && (p.st === 'up' || p.st === 'cre') && !p.hide && this.near(p, it)) {
      if (it.type === 'ward' && this.occupant(it.id)) return;
      if (it.type === 'door' && it.open && [...this.P.values(), this.C].some(q => Math.hypot(q.x - it.x, q.z - it.z) < .55 && Math.abs(q.y - it.y) < 1.5)) return;
      this.toggle(it, !it.open); return;
    }
    if (m.a === 'lift' && it?.type === 'lift' && (p.st === 'up' || p.st === 'cre') && !p.hide && !p.lift && this.near(p, it)) {
      if (this.t < (this.liftCd || 0)) return this.emit({ e: 'busy', p: p.id });
      this.liftCd = this.t + 14; p.lift = 2.7; p.liftTo = 1 - it.f; p.inv = Math.max(p.inv, 3.4); this.emit({ e: 'lift', p: p.id, id: it.id }); this.hearAt(it.x, it.y, -4.5, 24); return;
    }
    if (p.lift) return;
    if (p.st === 'cre') {
      const C = this.C;
      if (m.a === 'atk' && C.atk <= 0) {
        C.atk = 1.3; this.emit({ e: 'atk' });
        const v = this.survivors().filter(q => q.st === 'up' && !q.hide && q.inv <= 0 && dist(p, q) < 2.3 && Math.abs(p.y - q.y) < 1.6 && this.los(p, q)).sort((a, b) => dist(p, a) - dist(p, b))[0];
        if (v) this.down(v);
      } else if (m.a === 'scream' && C.scr <= 0) { C.scr = 15; this.emit({ e: 'scream', x: p.x, y: p.y, z: p.z }); }
      else if (m.a === 'rip' && it) { const v = this.occupant(it.id); if (v && v.wit && this.near(p, it, 3.4)) { this.rip(it, v); } }
      return;
    }
    if (m.a === 'rev') { p.reviving = m.on && p.st === 'up' ? m.p : null; return; }
    if (m.a === 'give' && p.st === 'down') { p.tm = 0; return; }
    if (p.st !== 'up') return;
    if (m.a === 'out' && p.hide) return this.unhide(p);
    if (p.hide) return;
    if (m.a === 'hide' && it && SPOTS.includes(it.type) && this.near(p, it) && !this.occupant(it.id)) {
      if (it.type === 'ward' && !it.open) return;
      const c = this.C; p.wit = this.sees(p) || (c.seen[p.id] && this.t - c.seen[p.id] < .5) || false;
      if (it.type === 'ward') this.toggle(it, false, true);
      p.hide = it.id; [p.x, p.y, p.z] = it.hide; p.tp++; this.emit({ e: 'hide', id: it.id, p: p.id });
    } else if (m.a === 'key') {
      const k = this.keys[m.k | 0]; if (!k || k.s > 1 || Math.hypot(k.x - p.x, k.z - p.z) > 3 || Math.abs(k.y - p.y) > 2.2) return;
      if (k.s === 0 && !L.item(k.in).open) return;
      k.s = 2; k.by = p.id; const first = !k.found; k.found = true;
      this.emit({ e: 'key', name: p.name, n: this.keys.filter(q => q.found).length, first });
    } else if (m.a === 'lock' && this.near(p, L.item('gate'), 4) && this.locks < 4) {
      const k = this.keys.find(q => q.by === p.id && q.s === 2); if (!k) return;
      k.s = 3; k.by = null; this.locks++; this.emit({ e: 'lock', name: p.name, n: this.locks });
      if (this.locks === 4) { this.gate = true; L.setOpen(L.item('gate'), true); this.C.calm = 0; this.emit({ e: 'gate' }); }
    }
  }
  hearAt(x, y, z, R) { const C = this.C; if (!this.cre && C.calm <= 0 && ['patrol', 'investigate', 'search'].includes(C.state) && Math.hypot(C.x - x, C.z - z) + Math.abs(C.y - y) * 1.6 < R) { this.go(C, x, y, z); C.state = 'investigate'; C.rp = 3; C.t = 0; } }
  occupant(id) { for (const p of this.P.values()) if (p.hide === id) return p; return null; }
  toggle(it, o, quiet) { if (it.open === o) return; L.setOpen(it, o); this.emit({ e: 'open', id: it.id, o: o ? 1 : 0, q: quiet ? 1 : 0 }); }
  unhide(p) {
    const it = L.item(p.hide); if (!it) return; p.hide = null; p.wit = false;
    if (it.type === 'ward') this.toggle(it, true);
    p.x = it.stand[0]; p.z = it.stand[1]; p.y = it.y; p.tp++;
  }
  drop(p) {
    let n = 0; for (const k of this.keys) if (k.by === p.id && k.s === 2) { const a = n * 2.1; k.s = 1; k.by = null; k.x = p.x + Math.sin(a) * .3 * (n ? 1 : 0); k.z = p.z + Math.cos(a) * .3 * (n ? 1 : 0); k.y = L.groundY(p.x, p.z, p.y) + .06; n++; }
    if (n) this.emit({ e: 'drop', name: p.name, n });
  }
  down(p) {
    if (p.st !== 'up') return; if (p.hide) this.unhide(p);
    this.drop(p); p.st = 'down'; p.tm = 30; p.rev = 0; p.reviving = null; this.emit({ e: 'down', p: p.id, name: p.name });
  }
  rip(it, v) { if (it.type === 'ward') this.toggle(it, true); this.emit({ e: 'rip', id: it.id, p: v.id }); this.down(v); }
  eye(o, h) { return [o.x, o.y + h, o.z]; }
  los(c, p) {
    const [x, y, z] = this.eye(c, 2.05), h = p.st === 'down' ? .3 : p.cr ? .85 : 1.55;
    return L.clear(x, y, z, p.x, p.y + h, p.z) || (!p.cr && L.clear(x, y, z, p.x, p.y + .9, p.z));
  }
  body() { return this.cre ? this.P.get(this.cre) : this.C; }
  sees(p) {
    if (p.st !== 'up' || p.hide || p.inv > 0) return false;
    const c = this.body(), d = dist(c, p), hyper = this.gate;
    let R = hyper ? 34 : p.cr ? 9 : 17; if (p.li && !p.cr) R += 6;
    if (d > R) return false;
    if (d > 1.4) { // field of view: 130 degrees, forward is (-sin yaw, -cos yaw)
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), dot = ((p.x - c.x) * fx + (p.z - c.z) * fz) / d;
      if (dot < (hyper ? 0 : .42)) return false;
    }
    return this.los(c, p);
  }
  tick(dt) {
    if (this.over) return; this.t += dt;
    const S = this.survivors(), C = this.C; C.atk -= dt; C.scr -= dt; if (C.calm > 0) C.calm -= dt;
    for (const p of this.P.values()) if (p.lift) { p.lift -= dt; if (p.lift <= 0) { p.lift = 0; p.x = 8; p.y = p.liftTo * H; p.z = -5; p.tp++; } }
    for (const p of S) {
      if (p.inv > 0) p.inv -= dt;
      if (p.st === 'down') {
        const r = S.find(q => q.reviving === p.id && q.st === 'up' && !q.hide && dist(p, q) < 2.4 && Math.abs(p.y - q.y) < 1.5);
        if (r) { p.rev += dt; if (p.rev >= 4) { p.st = 'up'; p.inv = 3; p.rev = 0; r.reviving = null; this.emit({ e: 'revived', p: p.id, name: p.name, by: r.name }); } }
        else { p.rev = Math.max(0, p.rev - dt * 2); p.tm -= dt; }
        if (p.st === 'down' && p.tm <= 0) {
          p.lives--; p.rev = 0;
          if (p.lives <= 0) { p.st = 'spec'; this.emit({ e: 'dead', p: p.id, name: p.name }); }
          else { const s = rnd(L.SPAWNS); p.x = s[0]; p.y = 0; p.z = s[1]; p.st = 'up'; p.inv = 5; p.tp++; this.emit({ e: 'respawn', p: p.id, name: p.name, n: p.lives }); }
        }
      }
      if (this.gate && p.st === 'up' && p.z > 41.3 && p.x > 14 && p.x < 36) { p.st = 'out'; this.emit({ e: 'out', p: p.id, name: p.name }); }
      if (p.bot) this.bot(p, dt);
    }
    if (this.cre) {
      const c = this.P.get(this.cre); Object.assign(C, { x: c.x, y: c.y, z: c.z, yaw: c.yaw, anim: C.atk > .6 ? 'attack' : C.scr > 14 ? 'scream' : c.mv ? (c.sp ? 'run' : 'walk') : 'idle' });
      for (const p of S) if (this.sees(p)) this.spot(p);
    } else this.brain(dt, S);
    if (S.length && !S.some(p => p.st === 'up' || p.st === 'down')) this.finish(S);
    if (!S.length && this.P.size) this.finish(S);
  }
  finish(S) { const o = S.filter(p => p.st === 'out').map(p => p.name); this.over = { win: o.length > 0, out: o, lost: S.filter(p => p.st !== 'out').map(p => p.name), t: Math.round(this.t) }; this.emit({ e: 'over', ...this.over }); }
  spot(p) {
    const C = this.C, last = C.seen[p.id] ?? -99; C.seen[p.id] = this.t;
    if (this.t - last > 7) { this.emit({ e: 'spot', p: p.id, x: C.x, y: C.y, z: C.z }); return true; }
    return false;
  }
  go(o, x, y, z) { o.path = L.findPath(o.x, o.y, o.z, x, y, z); o.pi = 1; o.goal = [x, y, z]; return !!o.path; }
  follow(o, speed, dt, smash) {
    o.speed = speed; if (!o.path || o.pi >= o.path.length) return true;
    let left = speed * dt;
    while (left > 0 && o.pi < o.path.length) {
      const q = o.path[o.pi], dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz);
      if (d > .01) o.yaw = lerpAng(o.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 9));
      if (d <= left) { o.x = q.x; o.z = q.z; o.pi++; left -= d; } else { o.x += dx / d * left; o.z += dz / d * left; left = 0; }
    }
    o.y = L.groundY(o.x, o.z, o.y);
    for (const it of L.items) if (it.type === 'door' && !it.open && Math.abs(it.y - o.y) < 1 && Math.hypot(it.x - o.x, it.z - o.z) < 1.25) { this.toggle(it, true, !smash); if (smash) this.emit({ e: 'bang', id: it.id }); }
    return o.pi >= o.path.length;
  }
  brain(dt, S) {
    const C = this.C, hyper = this.gate; C.t += dt; C.rp = (C.rp || 0) - dt;
    // sight
    let best = null, bd = 1e9;
    if (!['rip', 'leave', 'strike'].includes(C.state) && C.calm <= 0) for (const p of S) if (this.sees(p)) { const d = dist(C, p); if (d < bd) { bd = d; best = p; } }
    if (best && (C.state !== 'chase' || (C.target !== best.id && bd < 4))) {
      const fresh = this.spot(best); C.target = best.id; C.mem = [best.x, best.y, best.z];
      C.state = fresh ? 'scream' : 'chase'; C.t = 0; C.rp = 0; if (fresh) C.scr = 1;
    }
    // hearing: running carries far, walking only up close, crouching is silent
    if (['patrol', 'investigate', 'search', 'idle'].includes(C.state) && C.calm <= 0) {
      let hp = null, hs = 0;
      for (const p of S) if (p.st === 'up' && !p.hide && p.mv && !p.cr && p.inv <= 0) {
        const R = (p.sp ? HEAR.run : HEAR.walk) * (hyper ? 1.6 : 1), d = dist(C, p) + Math.abs(C.y - p.y) * 1.6, v = 1 - d / R;
        if (v > hs) { hs = v; hp = p; }
      }
      if (hp && (C.state !== 'investigate' || C.rp <= 0)) { if (C.state !== 'investigate') this.emit({ e: 'heard', x: C.x, y: C.y, z: C.z }); this.go(C, hp.x, hp.y, hp.z); C.state = 'investigate'; C.rp = .8; C.t = 0; }
    }
    const tgt = C.target && this.P.get(C.target);
    switch (C.state) {
      case 'scream': C.anim = 'scream'; if (tgt) C.yaw = lerpAng(C.yaw, Math.atan2(C.x - tgt.x, C.z - tgt.z), .25); if (C.t > (hyper ? .35 : .85)) { C.state = 'chase'; C.t = 0; } break;
      case 'chase': {
        C.anim = 'run';
        if (!tgt || tgt.st !== 'up') { C.state = 'patrol'; C.path = null; break; }
        if (tgt.hide) { // witnessed: walk up and tear it open. Otherwise the trail is cold.
          if (tgt.wit) { const s = L.item(tgt.hide); this.go(C, s.stand[0], s.y, s.stand[1]); C.state = 'rip'; C.t = 0; C.spot = s.id; break; }
          C.state = 'search'; C.n = 0; C.path = null; C.t = 0; break;
        }
        const vis = this.sees(tgt) || (dist(C, tgt) < 3 && this.los(C, tgt));
        if (vis) { C.seen[tgt.id] = this.t; C.mem = [tgt.x, tgt.y, tgt.z]; }
        else if (this.t - C.seen[tgt.id] < 1.2) C.mem = [tgt.x, tgt.y, tgt.z]; // momentum round a corner
        const d = dist(C, tgt);
        if (vis && d < 1.45 && Math.abs(C.y - tgt.y) < 1.5 && C.atk <= 0) { C.state = 'strike'; C.t = 0; C.atk = 1.2; this.emit({ e: 'atk' }); break; }
        if (C.rp <= 0) { this.go(C, ...C.mem); C.rp = .3; }
        const end = this.follow(C, hyper ? 5.5 : 4.8, dt, true);
        if (end && !vis && this.t - C.seen[tgt.id] > 1.2) { C.state = 'search'; C.n = 0; C.path = null; C.t = 0; }
        break;
      }
      case 'strike':
        C.anim = 'attack'; if (tgt) { C.yaw = lerpAng(C.yaw, Math.atan2(C.x - tgt.x, C.z - tgt.z), .4); }
        if (C.t > .42 && !C.hit) { C.hit = true; if (tgt && tgt.st === 'up' && !tgt.hide && dist(C, tgt) < 2.1 && Math.abs(C.y - tgt.y) < 1.6) { this.down(tgt); C.ate = true; } }
        if (C.t > .95) { C.hit = false; if (C.ate) { C.ate = false; this.away(); } else { C.state = 'chase'; C.rp = 0; } } break;
      case 'rip': {
        const s = L.item(C.spot), v = this.occupant(C.spot); C.anim = C.t < 99 ? 'stalk' : 'attack';
        if (!v) { C.state = tgt && tgt.st === 'up' ? 'chase' : 'search'; C.n = 0; C.rp = 0; C.t = 0; if (tgt) C.mem = [tgt.x, tgt.y, tgt.z]; break; }
        if (C.t < 99) { if (this.follow(C, hyper ? 4.5 : 2.6, dt, true)) C.t = 100; }
        else { C.yaw = lerpAng(C.yaw, Math.atan2(C.x - s.x, C.z - s.z), .3); if (C.t > 100.9) { this.rip(s, v); this.away(); } } break;
      }
      case 'leave': C.anim = 'walk'; if (this.follow(C, hyper ? 4 : 3, dt) || C.t > (hyper ? 3 : 12)) { C.state = 'patrol'; C.path = null; } break;
      case 'investigate': C.anim = 'stalk'; if (this.follow(C, hyper ? 4.6 : 3, dt)) { C.state = 'search'; C.n = 0; C.path = null; C.t = 0; } break;
      case 'search': // look around, then check a few nearby places
        if (C.path) { C.anim = 'stalk'; if (this.follow(C, hyper ? 4.4 : 2.3, dt)) { C.path = null; C.t = 0; } }
        else { C.anim = 'idle'; C.yaw += Math.sin(C.t * 2.2) * dt * 1.7; if (C.t > (hyper ? .5 : 1.7)) { if (++C.n > 3) { C.state = 'patrol'; break; } const near = L.PATROL.filter(q => Math.abs(q[1] - C.y) < 1 && Math.hypot(q[0] - C.x, q[2] - C.z) < 14); const q = rnd(near.length ? near : L.PATROL); this.go(C, ...q); } } break;
      default: // patrol, drifting towards survivors so nobody is left in peace
        if (!C.path) {
          C.anim = 'idle'; C.wait -= dt;
          if (C.wait <= 0) {
            const live = S.filter(p => p.st === 'up' && !p.hide); let q = rnd(L.PATROL);
            if (live.length && Math.random() < (hyper ? 1 : .45)) { const v = rnd(live); q = hyper ? [v.x, v.y, Math.min(v.z, 39)] : L.PATROL.slice().sort((a, b) => Math.hypot(a[0] - v.x, (a[1] - v.y) * 4, a[2] - v.z) - Math.hypot(b[0] - v.x, (b[1] - v.y) * 4, b[2] - v.z))[1 + (Math.random() * 4 | 0)]; }
            this.go(C, ...q);
          }
        } else { C.anim = hyper ? 'run' : 'walk'; if (this.follow(C, hyper ? 4.2 : 1.9, dt)) { C.path = null; C.wait = hyper ? .2 : 1 + Math.random() * 2; } }
    }
  }
  away() { const C = this.C; C.state = 'leave'; C.t = 0; C.target = null; const far = L.PATROL.filter(q => Math.hypot(q[0] - C.x, q[2] - C.z) > 16 || Math.abs(q[1] - C.y) > 2); this.go(C, ...rnd(far)); }

  // stand-in survivors, used when someone plays the creature alone
  bot(p, dt) {
    const B = p.B, c = this.body(); p.mv = false; p.sp = false;
    if (p.st === 'down') return; if (p.st !== 'up') return;
    const danger = dist(p, c) < 11 && Math.abs(p.y - c.y) < 2 && this.los(c, p);
    if (p.hide) { B.wait -= dt; if (B.wait <= 0) this.unhide(p); return; }
    if (danger && !(B.flee > 0) && !(this.gate && p.z > 30)) { B.flee = 4; const q = L.PATROL.slice().sort((a, b) => this.fleeScore(b, p, c) - this.fleeScore(a, p, c))[Math.random() * 3 | 0]; this.go(p, ...q); B.job = null; }
    if (B.flee > 0) {
      B.flee -= dt; p.mv = true; p.sp = true; const end = this.follow(p, 4.5, dt);
      if (end || B.flee <= 0) { B.flee = 0; p.path = null; const w = L.items.find(i => SPOTS.includes(i.type) && this.near(p, i, 5) && !this.occupant(i.id)); if (w && Math.random() < .7) { p.x = w.stand[0]; p.z = w.stand[1]; if (w.type === 'ward') this.toggle(w, true); this.action(p.id, { a: 'hide', id: w.id }); B.wait = 7; } } return;
    }
    if (B.wait > 0) { B.wait -= dt; return; }
    if (!B.job) {
      const d = this.survivors().find(q => q.st === 'down' && !this.survivors().some(o => o !== p && o.B?.job?.t === 'rev' && o.B.job.p === q.id));
      const loose = this.keys.findIndex(k => k.s === 1), mine = this.keys.filter(k => k.by === p.id).length;
      if (d) B.job = { t: 'rev', p: d.id, to: [d.x, d.y, d.z] };
      else if (this.gate) B.job = { t: 'run', to: [25, 0, 44] };
      else if (loose >= 0) { const k = this.keys[loose]; B.job = { t: 'key', k: loose, to: [k.x, k.y, k.z] }; }
      else if (mine && (mine > 1 || this.keys.every(k => k.found) || Math.random() < .5)) B.job = { t: 'lock', to: [25, 0, 38.6] };
      else { const pool = L.items.filter(i => i.key && !this.searched.has(i.id)).sort((a, b) => dist(a, p) - dist(b, p)); const i = pool[Math.random() * Math.min(5, pool.length) | 0]; if (!i) { this.searched.clear(); return; } this.searched.add(i.id); B.job = { t: 'look', id: i.id, to: i.stand ? [i.stand[0], i.y, i.stand[1]] : [i.x + (i.axis !== 'z' ? i.dir * .6 : 0), i.y, i.z + (i.axis === 'z' ? i.dir * .6 : 0)] }; }
      if (!this.go(p, ...B.job.to)) { B.job = null; B.wait = .5; return; }
    }
    p.mv = true; p.cr = false; const j = B.job;
    if (this.follow(p, j.t === 'run' ? 4.5 : SPEED.walk, dt)) {
      p.mv = false; p.path = null;
      if (j.t === 'rev') { const d = this.P.get(j.p); if (d?.st === 'down' && dist(p, d) < 2.4) { p.reviving = j.p; return; } p.reviving = null; }
      if (j.t === 'key') this.action(p.id, { a: 'key', k: j.k });
      if (j.t === 'lock') this.action(p.id, { a: 'lock' });
      if (j.t === 'look') { const it = L.item(j.id); this.toggle(it, true); this.keys.forEach((k, n) => { if (k.s === 0 && k.in === j.id) this.action(p.id, { a: 'key', k: n }); }); }
      B.job = null; B.wait = .9;
    }
  }
  fleeScore(q, p, c) { return Math.hypot(q[0] - c.x, q[2] - c.z) + Math.abs(q[1] - c.y) * 3 - .8 * Math.hypot(q[0] - p.x, q[2] - p.z) - Math.abs(q[1] - p.y); }
  snapshot() {
    const r = v => Math.round(v * 100) / 100, C = this.C;
    return {
      t: 'w', n: r(this.t),
      p: [...this.P.values()].map(p => [p.id, r(p.x), r(p.y), r(p.z), r(p.yaw), r(p.pitch), (p.cr ? 1 : 0) | (p.sp ? 2 : 0) | (p.mv ? 4 : 0) | (p.li ? 8 : 0) | (p.wit ? 16 : 0) | (p.inv > 0 ? 32 : 0), p.st, p.lives, Math.ceil(p.tm), r(p.rev), p.hide || 0, this.keys.filter(k => k.by === p.id).length, p.tp, p.name, p.color]),
      c: [r(C.x), r(C.y), r(C.z), r(C.yaw), C.anim, r(Math.max(0, C.scr))],
      o: OPENABLE.map(i => i.open ? 1 : 0).join(''), k: this.keys.map(k => [k.s, r(k.x), r(k.y), r(k.z), k.found ? 1 : 0, L.item(k.in).open ? 1 : 0]), l: this.locks, g: this.gate ? 1 : 0,
    };
  }
}

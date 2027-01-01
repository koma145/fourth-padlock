import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import * as L from './layout.js';
import { Game, SPEED, OPENABLE } from './sim.js';
import { TextureFactory, setTextureQuality, cookieTex } from './textures.js';
import { World } from './world.js';
import { Creature, Survivor, COLORS, makeBeam, makeTorch } from './actors.js';
import { Sound } from './audio.js';
import { hostRoom, joinRoom, steadyTimer } from './net.js';

const $ = id => document.getElementById(id), Qs = new URLSearchParams(location.search), TOUCH = matchMedia('(pointer:coarse)').matches || Qs.has('touch');
const store = { get(k, d) { try { return localStorage.getItem('fp.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('fp.' + k, v); } catch { /* private mode */ } } };
const MAX = 6, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- quality ----------
const TIERS = { low: { tex: 256, dpr: 1, refl: 0, bloom: 0, torch: 0, moon: 1024, lamps: 3, mist: 6, dust: 160, post: 0, msaa: 0, spots: 0 }, med: { tex: 512, dpr: 1.3, refl: .33, bloom: 1, torch: 512, moon: 2048, lamps: 4, mist: 10, dust: 380, post: 1, msaa: 2, spots: 1 }, high: { tex: 512, dpr: 1.75, refl: .5, bloom: 1, torch: 1024, moon: 4096, lamps: 5, mist: 16, dust: 700, post: 1, msaa: 4, spots: 2 } };
const pref = Qs.get('q') || store.get('qual', 'auto'), known = store.get('tier', ''), tier = TIERS[pref] ? pref : TIERS[known] ? known : TOUCH ? ((navigator.deviceMemory || 4) >= 6 ? 'med' : 'low') : 'high', Q = { ...TIERS[tier] };

// ---------- renderer ----------
let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: !Q.post, powerPreference: 'high-performance' }); } catch { $('lt').textContent = 'This browser cannot show 3D graphics. Turn on hardware acceleration or try another browser.'; throw new Error('no webgl'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25; renderer.info.autoReset = false;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x070b14, .021); scene.background = new THREE.Color(0x04060c);
const cam = new THREE.PerspectiveCamera(72, 1, .05, 260); cam.rotation.order = 'YXZ'; scene.add(cam);
let world, beast, composer, bloom, grade, torch, spot, beam, dust, scale = 1; const friends = new Map(), helpers = [];
const Grade = { uniforms: { tDiffuse: { value: null }, t: { value: 0 }, hit: { value: 0 }, red: { value: 0 }, asp: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `uniform sampler2D tDiffuse;uniform float t,hit,red,asp;varying vec2 u;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 d=u-.5;float r=dot(d,d);vec2 o=d*(.0016+r*.005+hit*.03);vec3 c=vec3(texture2D(tDiffuse,u+o).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-o).b);float l=dot(c,vec3(.2126,.7152,.0722));
c=mix(vec3(l),c,.8);c=mix(c*vec3(.82,.95,1.17),c*vec3(1.1,1.0,.86),smoothstep(.1,.62,l));c=max(c-.012,0.)*1.02;c=mix(c,c*c*(3.-2.*c),.42);c=mix(c,vec3(l*1.7+.03,l*.42,l*.3),red*.72);c*=1.-smoothstep(.16,.62,r*1.15)*.75;c+=(h(u*vec2(asp,1.)*900.+fract(t)*61.)-.5)*(.032+.05*hit);gl_FragColor=vec4(c,1.);}` };
function resize() {
  const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, Q.dpr) * scale; renderer.setPixelRatio(d); renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 84 : 72; cam.updateProjectionMatrix(); composer?.setPixelRatio(d); composer?.setSize(w, h); Grade.uniforms.asp.value = w / h; if (world && Q.refl) world.initReflection(Math.max(64, w * d * Q.refl | 0), Math.max(64, h * d * Q.refl | 0));
}
addEventListener('resize', resize);
const breathe = () => new Promise(r => setTimeout(r, 0)), prog = (p, s) => { $('load').querySelector('i').style.width = p + '%'; $('lt').textContent = s; return breathe(); };
async function build() {
  await prog(8, 'Painting surfaces'); setTextureQuality(Q.tex, Math.min(renderer.capabilities.getMaxAnisotropy(), 8)); TextureFactory.init();
  for (let i = 0; i < TextureFactory.names.length; i++) { TextureFactory.get(TextureFactory.names[i]); await prog(8 + i * 1.7, 'Painting surfaces'); }
  await prog(55, 'Raising the building'); world = new World(scene, Q); world.environment(renderer); await prog(72, 'Waking the creature'); beast = new Creature(tier !== 'low'); beast.root.visible = false; scene.add(beast.root); await prog(88, 'Lighting lamps');
  spot = new THREE.SpotLight(0xffe7c2, 0, 32, .5, .5, 1.45); spot.map = cookieTex(); if (Q.torch) { spot.castShadow = true; spot.shadow.mapSize.set(Q.torch, Q.torch); spot.shadow.bias = -.002; spot.shadow.normalBias = .02; spot.shadow.camera.near = .25; spot.shadow.radius = 3; } cam.add(spot, spot.target); spot.position.set(.17, -.14, -.2); spot.target.position.set(0, 0, -6);
  beam = makeBeam(9, 2.3, .075); beam.position.set(.17, -.148, -.5); cam.add(beam); beam.rotation.set(.012, .018, 0);
  for (let i = 0; i < Q.spots; i++) { const s = new THREE.SpotLight(0xffe7c2, 0, 22, .46, .6, 1.5); scene.add(s, s.target); helpers.push(s); }
  const n = Q.dust, p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = Math.random() * 12; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  dust = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Vector3() }, d: { value: new THREE.Vector3() }, t: { value: 0 }, on: { value: 0 }, px: { value: 1 } }, vertexShader: 'uniform vec3 c,d;uniform float t,on,px;varying float a;void main(){vec3 p=position+vec3(sin(t*.11+position.y*3.)*.5+t*.05,t*-.035,cos(t*.09+position.x*2.)*.5);p=mod(p-c,12.)-6.+c;vec3 v=p-c;float l=length(v);float b=smoothstep(.87,.985,dot(v/l,d))*on*(1.-l/8.);a=(.035+b*.62)*smoothstep(6.,4.,l)*smoothstep(.25,.9,l);vec4 q=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=min(px*9.,px*(5.+4.*fract(position.x*7.))/max(.9,-q.z));}', fragmentShader: 'varying float a;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.93,.8)*a*smoothstep(.5,.1,r),1.);}' })); dust.frustumCulled = false; scene.add(dust);
  if (Q.post) { composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q.msaa })); composer.addPass(new RenderPass(scene, cam)); if (Q.bloom) composer.addPass(bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .3, .5, .95)); composer.addPass(new OutputPass()); composer.addPass(grade = new ShaderPass(Grade)); }
  // the moon only redraws its shadows when something moves
  world.moon.shadow.autoUpdate = false; world.moon.shadow.needsUpdate = true; resize(); await prog(96, 'Opening the gate'); renderer.compile(scene, cam);
  // time real frames once per device and step down if this level is too heavy
  if (pref === 'auto' && !known && !document.hidden) { const ms = timeFrames(14), to = tier === 'high' ? (ms > 42 ? 'low' : ms > 17 ? 'med' : 'high') : tier === 'med' && ms > 30 ? 'low' : tier; store.set('tier', to); if (to !== tier && store.get('tier', '') === to) { await prog(100, 'Matching graphics to this device'); location.reload(); return; } }
  await prog(100, 'Ready'); $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 900); requestAnimationFrame(frame);
}

// ---------- session ----------
let S = null; // {role:'host'|'client'|'solo', code, net, players, mode, game, state:'lobby'|'play'|'end', pid}
let W = null, me = null, prevEnd = null;
const P = { x: 0, y: 0, z: 0, vy: 0, yaw: 0, pitch: 0, cr: false, run: false, light: true, stam: 1, tired: 0, tp: -1, ground: true, eye: 1.6, bob: 0, mv: false, sp: false, lastStep: 0, kx: 0, kz: 0 };
const key = (() => { let k = null; try { k = sessionStorage.getItem('fp.key'); if (!k) { k = crypto.getRandomValues(new Uint32Array(4)).join('-'); sessionStorage.setItem('fp.key', k); } } catch { k = String(Math.random()); } return k; })();
const cleanName = n => String(n || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, 14) || 'Player';
const say = (t, id = 'msg') => { $(id).textContent = t; };
$('name').value = store.get('name', ''); $('code').value = (Qs.get('room') || '').replace(/\D/g, '').slice(0, 4); $('sens').value = store.get('sens', 1); $('qual').value = pref; if ($('code').value) say('You were invited to room ' + $('code').value + '. Type your name and press Join room.');
const myName = () => { const n = cleanName($('name').value); if (!$('name').value.trim()) { say('Type your name first.'); $('name').focus(); return null; } store.set('name', n); return n; };
const show = id => { $('menu').hidden = !id; for (const s of ['home', 'lobby', 'end']) $(s).hidden = s !== id; $('hud').hidden = !!id; };
const busy = b => { for (const i of ['create', 'solo']) $(i).disabled = b; $('joinf').querySelector('button').disabled = b; };

const freeColor = () => { const u = S.players.map(p => p.color); for (let i = 0; i < MAX; i++) if (!u.includes(i)) return i; return 0; };
const lobbyMsg = () => ({ t: 'lobby', code: S.code, mode: S.mode, state: S.state, players: S.players.map(({ id, name, color }) => ({ id, name, color })) });
const cast = (m, lossy) => { S.net?.all(m, lossy); };
function hostBase(name) { S.players = [{ id: 'p0', name, color: 0, key, cid: null }]; S.pid = 'p0'; S.n = 1; S.mode = 'coop'; S.state = 'lobby'; }
$('create').onclick = async () => {
  const name = myName(); if (!name) return; Sound.start(); busy(true); say('Opening a room');
  S = { role: 'host', queue: [] }; hostBase(name); const s = S;
  try { const net = await hostRoom({ join: () => {}, msg: hostGot, leave: hostLeft }, Qs.get('net')); if (S !== s) return net.close(); S.net = net; S.code = net.code; say(''); S.stop = steadyTimer(50, hostTick); drawLobby(); show('lobby'); }
  catch { S = null; say('Could not reach the room service. Check your internet connection, or play solo.'); } busy(false);
};
$('solo').onclick = () => { const name = myName(); if (!name) return; Sound.start(); say(''); S = { role: 'solo' }; hostBase(name); S.stop = steadyTimer(50, hostTick); drawLobby(); show('lobby'); };
$('joinf').onsubmit = async e => {
  e.preventDefault(); const name = myName(), code = $('code').value.trim(); if (!name) return; if (!/^\d{4}$/.test(code)) return say('The room password is 4 digits.');
  Sound.start(); busy(true); say('Joining room ' + code); const s = S = { role: 'client', code, players: [], state: 'lobby' };
  try { s.net = await joinRoom(code, { msg: clientGot, close: () => lost('The connection to the host was lost.') }, Qs.get('net')); if (S !== s) return s.net.close(); s.net.send({ t: 'join', name, key }); s.stop = steadyTimer(83, clientTick); say(''); }
  catch (er) { S = null; say(er.missing ? 'No open room has the password ' + code + '.' : 'Could not connect to room ' + code + '. Try again in a moment.'); } busy(false);
};
function hostGot(cid, m) {
  if (!S) return; let p = S.players.find(q => q.cid === cid);
  if (m.t === 'join' && !p) {
    const k = String(m.key || '').slice(0, 60), old = k && S.players.find(q => q.key === k && q.id !== 'p0');
    if (old) { if (old.cid) S.net.send(old.cid, { t: 'full', why: 'This player joined from another tab.' }); old.cid = cid; old.gone = 0; p = old; }
    else { if (S.players.length >= MAX) return S.net.send(cid, { t: 'full', why: 'That room already has 6 players.' }); p = { id: 'p' + S.n++, name: cleanName(m.name), color: freeColor(), key: k, cid }; S.players.push(p); if (S.game && !S.game.over) { S.game.addPlayer(p, S.players.length, false); hostEvent({ e: 'joined', name: p.name }); } }
    S.net.send(cid, { t: 'you', pid: p.id }); cast(lobbyMsg()); if (S.state === 'play') S.net.send(cid, { t: 'start' }); drawLobby(); return;
  }
  if (!p || !S.game) return; if (m.t === 'i') S.game.input(p.id, m); else if (m.t === 'a' && typeof m.a === 'string') S.game.action(p.id, m);
}
function hostLeft(cid) { const p = S?.players.find(q => q.cid === cid); if (!p) return; p.cid = null; if (S.state === 'play' && S.game) { p.gone = Date.now(); const g = S.game.P.get(p.id); if (g) { S.game.drop(g); g.mv = false; } hostEvent({ e: 'drop?', name: p.name }); } else { S.players = S.players.filter(q => q !== p); cast(lobbyMsg()); drawLobby(); } }
let evq = []; const hostEvent = e => { evq.push(e); };
let lastT = 0, snapN = 0;
function hostTick() {
  if (!S || S.role === 'client') return; const now = performance.now(), dt = Math.min(.25, (now - lastT) / 1000); lastT = now; if (S.state !== 'play') return; const g = S.game;
  for (const p of [...S.players]) if (p.gone && Date.now() - p.gone > 20000) { S.players = S.players.filter(q => q !== p); g.leave(p.id); cast(lobbyMsg()); }
  if (S.role === 'solo' && $('set').open) return; g.input(S.pid, myInput()); for (let r = dt; r > 0; r -= .05) g.tick(Math.min(r, .05));
  const ev = evq; evq = []; if (snapN++ % 2 === 0 || g.over) { const w = g.snapshot(); cast(w, !g.over); applySnap(w); } if (ev.length) { cast({ t: 'e', e: ev }); ev.forEach(onEvent); }
}
const myInput = () => ({ t: 'i', x: +P.x.toFixed(3), y: +P.y.toFixed(3), z: +P.z.toFixed(3), yaw: +P.yaw.toFixed(3), pi: +P.pitch.toFixed(3), c: P.cr ? 1 : 0, s: P.sp ? 1 : 0, m: P.mv ? 1 : 0, l: P.light ? 1 : 0, tp: P.tp });
function clientTick() { if (S?.state === 'play' && S.net) S.net.send(myInput()); }
const act = (a, o = {}) => { if (!S) return; S.role === 'client' ? S.net.send({ t: 'a', a, ...o }) : S.game?.action(S.pid, { a, ...o }); };
function clientGot(m) {
  if (!S) return;
  if (m.t === 'you') S.pid = m.pid; else if (m.t === 'lobby') { S.players = m.players; S.mode = m.mode; S.code = m.code; if (m.state === 'lobby' && S.state !== 'end') { S.state = 'lobby'; show('lobby'); } drawLobby(); }
  else if (m.t === 'start') begin(); else if (m.t === 'w') applySnap(m); else if (m.t === 'e') m.e.forEach(onEvent); else if (m.t === 'full') { const w = m.why; leave(); say(w); }
}
function lost(t) { if (!S) return; leave(); say(t); }
function leave() { S?.stop?.(); S?.net?.close(); S = null; W = null; me = null; for (const f of friends.values()) f.dispose(scene); friends.clear(); if (beast) beast.root.visible = false; document.exitPointerLock?.(); if ($('set').open) $('set').close(); $('fx').className = ''; $('fade').classList.remove('on'); history.replaceState(null, '', location.pathname); show('home'); }
function drawLobby() {
  if (!S) return; const host = S.role !== 'client', solo = S.role === 'solo'; $('bigcode').textContent = solo ? 'Solo' : S.code || ''; $('lobby').querySelector('.lbl').textContent = solo ? 'Playing' : 'Room password'; $('link').parentElement.hidden = solo; if (!solo) { $('link').value = `${location.origin}${location.pathname}?room=${S.code}`; history.replaceState(null, '', '?room=' + S.code); }
  $('who').replaceChildren(...Array.from({ length: solo ? 1 : MAX }, (_, i) => { const p = S.players[i], li = document.createElement('li'); if (p) { const c = document.createElement('i'); c.style.setProperty('--c', COLORS[p.color]?.[1] || '#888'); li.append(c, p.name + (p.id === S.pid ? ' (you)' : '')); } else { li.className = 'free'; li.textContent = 'Open place'; } return li; }));
  for (const r of document.getElementsByName('mode')) { r.checked = r.value === S.mode; r.disabled = !host; } $('start').hidden = !host; say(host ? '' : S.state === 'play' ? 'Game in progress' : 'Waiting for the host to start.', 'lmsg');
}
for (const r of document.getElementsByName('mode')) r.onchange = () => { if (S && S.role !== 'client') { S.mode = r.value; cast(lobbyMsg()); } };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('link').value); $('copy').textContent = 'Copied'; } catch { $('link').select(); document.execCommand?.('copy'); $('copy').textContent = 'Selected'; } setTimeout(() => $('copy').textContent = 'Copy link', 1600); };
$('start').onclick = () => { Sound.start(); S.players = S.players.filter(p => p.cid || p.id === 'p0'); evq = []; S.game = new Game({ mode: S.mode, players: S.players, emit: hostEvent }); S.state = 'play'; lastT = performance.now(); cast(lobbyMsg()); cast({ t: 'start' }); begin(); const w = S.game.snapshot(); cast(w); applySnap(w); lock(); };
$('quit').onclick = $('quit2').onclick = leave;
$('again').onclick = () => { if (S.role !== 'client') { S.state = 'lobby'; S.game = null; cast(lobbyMsg()); } else S.state = S.state === 'end' ? 'lobby' : S.state; drawLobby(); show('lobby'); };
function begin() { S.state = 'play'; W = null; me = null; P.tp = -1; P.light = true; P.cr = false; P.stam = 1; prevEnd = null; for (const f of friends.values()) f.dispose(scene); friends.clear(); beast.first = true; show(null); $('touch').hidden = !TOUCH; $('fx').className = ''; if (torch) { cam.remove(torch); torch = null; } introT = 6; shake = 0; if (TOUCH) { document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } }
let introT = 0;

// ---------- snapshots and events ----------
function applySnap(w) {
  if (!S || S.state !== 'play') return; W = w; W.P = new Map();
  for (const a of w.p) { const [id, x, y, z, yaw, pitch, f, st, lives, tm, rev, hide, keys, tp, name, color] = a; W.P.set(id, { id, x, y, z, yaw, pitch, cr: !!(f & 1), sp: !!(f & 2), mv: !!(f & 4), li: !!(f & 8), wit: !!(f & 16), inv: !!(f & 32), st, lives, tm, rev, hide, keys, tp, name, color }); }
  if (S.role === 'client') OPENABLE.forEach((it, i) => { const o = w.o[i] === '1'; if (it.open !== o) L.setOpen(it, o); }); const gate = L.item('gate'); if (gate.open !== !!w.g) L.setOpen(gate, !!w.g); world.setLocks(w.l);
  me = W.P.get(S.pid) || null; if (me && me.tp !== P.tp) { const first = P.tp < 0; P.tp = me.tp; P.x = me.x; P.y = me.y; P.z = me.z; P.vy = 0; if (first) { P.yaw = me.st === 'cre' ? Math.PI / 2 : Math.PI * 0; P.pitch = 0; P.eye = me.st === 'cre' ? 2.2 : 1.6; if (me.st !== 'cre') torch = cam.children.includes(torch) ? torch : (() => { const t = makeTorch(me.color); cam.add(t); return t; })(); $('cbtns').hidden = !(TOUCH && me.st === 'cre'); } }
  if ((me?.hide || null) !== hideId) { // face outwards and look through the gap
    const d = id => world.dyn.get(id)?.root, o = hideId && d(hideId), n = me?.hide && d(me.hide); if (o) o.visible = true; hideId = me?.hide || null; const it = hideId && L.item(hideId);
    if (it) { if (it.type === 'ward' && n) n.visible = false; P.yaw = Math.atan2(-(it.look[0] - it.hide[0]), -(it.look[1] - it.hide[2])); P.pitch = it.type === 'bed' ? .06 : -.04; P.eye = hideEye[it.type]; }
  }
  hud();
}
let hideId = null, shake = 0, hit = 0, bt = 0; const banner = (t, bad) => { const b = $('banner'); b.textContent = t; b.className = 'on' + (bad ? ' bad' : ''); bt = 4.2; };
const at = id => { const i = L.item(id); return i ? [i.x, i.ay, i.z] : null; }, cpos = () => W ? [W.c[0], W.c[1] + 2, W.c[2]] : null, you = id => S && id === S.pid;
function onEvent(e) {
  if (!S || S.state !== 'play') { return; }
  switch (e.e) {
    case 'spot': { const d = Math.hypot(e.x - P.x, e.z - P.z), k = you(e.p) ? 1 : clamp(.75 - d / 70, .18, .75); if (me?.st !== 'cre') { shake = Math.max(shake, k); hit = Math.max(hit, k); } beast.act = ''; Sound.scream(me?.st === 'cre' ? null : [e.x, e.y + 2, e.z], you(e.p) ? 1 : .8); if (you(e.p)) banner('It has seen you', true); break; }
    case 'scream': Sound.scream(me?.st === 'cre' ? null : [e.x, e.y + 2, e.z]); { const d = Math.hypot(e.x - P.x, e.z - P.z); if (me?.st !== 'cre') { shake = Math.max(shake, clamp(1 - d / 35, .15, .9)); hit = shake; } else reveal = 3.5; } break;
    case 'heard': Sound.growl([e.x, e.y + 2, e.z], 1.1); break;
    case 'atk': Sound.strike(cpos()); break;
    case 'down': Sound.sting(); if (you(e.p)) { shake = 1; hit = 1; } banner(you(e.p) ? 'You are down' : `${e.name} is down`, true); break;
    case 'revived': Sound.sting(1); banner(`${e.by} revived ${e.name}`); break;
    case 'dead': banner(`${e.name} is out of lives`, true); break;
    case 'respawn': banner(`${e.name} lost a life. ${e.n} left`, true); break;
    case 'key': Sound.key(); banner(e.first ? `${e.name} found a key! (${e.n}/4)` : `${e.name} picked up a dropped key`); break;
    case 'drop': Sound.key(); banner(`${e.name} dropped ${e.n > 1 ? e.n + ' keys' : 'a key'}`, true); break;
    case 'lock': Sound.lock([25, 1.3, 39.8]); banner(`${e.name} opened a padlock (${e.n}/4)`); break;
    case 'gate': Sound.gate(); banner('The gate is open. Run!', true); shake = Math.max(shake, .5); setTimeout(() => { if (S?.state === 'play') Sound.scream(cpos()); }, 1300); break;
    case 'open': { const t = L.item(e.id)?.type; if (S.role === 'client') L.setOpen(L.item(e.id), !!e.o); e.q && t === 'ward' ? Sound.drawer(at(e.id)) : t === 'drawer' ? Sound.drawer(at(e.id)) : Sound.door(at(e.id), e.o); break; }
    case 'bang': case 'rip': Sound.bang(at(e.id)); if (you(e.p)) { shake = 1; hit = 1; Sound.scream(null, .9); } break;
    case 'hide': Sound.drawer(at(e.id)); break;
    case 'lift': Sound.lift(at(e.id)); if (you(e.p)) { $('fade').classList.add('on'); setTimeout(() => $('fade').classList.remove('on'), 3000); } break;
    case 'busy': if (you(e.p)) banner('The lift is still moving'); break;
    case 'out': Sound.sting(1); banner(`${e.name} escaped`); break;
    case 'joined': banner(`${e.name} joined`); break; case 'left': banner(`${e.name} left the game`); break; case 'drop?': banner(`${e.name} lost connection`, true); break; case 'ai': banner('The creature is now on its own', true); break;
    case 'over': finish(e); break;
  }
}
function finish(o) {
  S.state = 'end'; document.exitPointerLock?.(); const cre = me?.st === 'cre', w = cre ? !o.win : o.out.length && me?.st === 'out' || (o.win && me?.st === 'spec'); Sound.sting(w ? 1 : 0);
  setTimeout(() => { if (!S || S.state !== 'end') return; $('et').textContent = o.win ? (me?.st === 'out' ? 'You got out' : cre ? 'They got away' : 'Some got out') : cre ? 'Nobody left alive' : 'Nobody got out'; $('eb').textContent = [o.out.length ? 'Escaped: ' + o.out.join(', ') + '.' : '', o.lost.length ? 'Lost: ' + o.lost.join(', ') + '.' : '', `Time ${Math.floor(o.t / 60)}:${String(o.t % 60).padStart(2, '0')}.`].filter(Boolean).join(' '); $('again').textContent = 'Back to lobby'; $('fx').className = ''; if ($('set').open) $('set').close(); show('end'); }, 1800);
}
// ---------- HUD ----------
const KEY = '<path d="M3 10a6 6 0 1 1 11.3 2.8h15.2v5h-4v-3h-3v3h-3v-3h-5.6A6 6 0 0 1 3 10zm4 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0z"/>', HEART = '<path d="M12 21C5 15 2 11.500 2 7.800 2 5 4.200 3 6.800 3 9 3 11 4.300 12 6.200 13 4.300 15 3 17.200 3 19.800 3 22 5 22 7.800 22 11.500 19 15 12 21z"/>';
$('keys').innerHTML = `<svg viewBox="0 0 34 22">${KEY}</svg>`.repeat(4); $('lives').innerHTML = `<svg viewBox="0 0 24 24">${HEART}</svg>`.repeat(3); let hudSig = '';
function hud() {
  if (!me) return; const sig = JSON.stringify([W.k.map(k => k[0] + '' + k[4]), W.l, me.lives, me.st, me.keys, [...W.P.values()].map(p => [p.st, p.lives, p.keys, p.tm])]); if (sig === hudSig) return; hudSig = sig;
  const used = W.k.filter(k => k[0] === 3).length, held = W.k.filter(k => k[0] === 2).length, lostK = W.k.filter(k => k[0] === 1).length, c = [...Array(used).fill('used'), ...Array(held).fill('found'), ...Array(lostK).fill('lost')]; [...$('keys').children].forEach((s, i) => s.setAttribute('class', c[i] || '')); $('keys').setAttribute('aria-label', `${used + held + lostK} of 4 keys found, ${used} padlocks open`);
  $('lives').hidden = me.st === 'cre'; [...$('lives').children].forEach((s, i) => s.setAttribute('class', i < me.lives ? '' : 'x'));
  $('team').replaceChildren(...[...W.P.values()].filter(p => p.id !== S.pid && p.st !== 'cre').map(p => { const s = document.createElement('span'), i = document.createElement('i'); i.style.setProperty('--c', COLORS[p.color][1]); s.append(i, p.name + (p.st === 'down' ? ` down ${p.tm}s` : p.st === 'out' ? ' escaped' : p.st === 'spec' ? ' out' : p.keys ? `, ${p.keys} key${p.keys > 1 ? 's' : ''}` : '')); s.className = p.st === 'down' ? 'd' : p.st === 'spec' || p.st === 'out' ? 'x' : ''; return s; }));
}

// ---------- input ----------
const K = {}, joy = { x: 0, y: 0, id: null }, look = { id: null, x: 0, y: 0 }; let useDown = false, useHeld = 0, target = null, target2 = null, sens = +$('sens').value, jumpQ = false;
const playing = () => S?.state === 'play' && !$('set').open;
const lock = () => { if (!TOUCH) { try { $('view').requestPointerLock()?.catch?.(() => {}); } catch { /* click again */ } } };
$('view').addEventListener('click', () => { if (playing() && !TOUCH && document.pointerLockElement !== $('view')) lock(); else if (playing() && me?.st === 'cre' && !TOUCH) act('atk'); });
document.addEventListener('mousemove', e => { if (document.pointerLockElement === $('view') && playing()) turn(e.movementX, e.movementY, .0021); });
const turn = (x, y, k) => { if (Math.abs(x) > 400 || Math.abs(y) > 400) return; P.yaw -= x * k * sens; P.pitch = clamp(P.pitch - y * k * sens, -1.5, 1.5); };
addEventListener('keydown', e => {
  if (!playing() || /INPUT|SELECT/.test(e.target.tagName)) return; if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code) || e.ctrlKey && e.code !== 'KeyR') e.preventDefault(); if (e.repeat) return; K[e.code] = true;
  if (e.code === 'KeyF') toggleLight(); if (e.code === 'KeyC') P.cr = !P.cr; if (e.code === 'Space') jumpQ = true; if (e.code === 'KeyE') press(true); if (e.code === 'KeyQ') { if (me?.st === 'cre') act('scream'); else fire(target2); } if (e.code === 'Escape' || e.code === 'KeyP') openSet();
});
addEventListener('keyup', e => { K[e.code] = false; if (e.code === 'KeyE') press(false); }); addEventListener('blur', () => { for (const k in K) K[k] = false; press(false); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing() && !TOUCH) openSet(); });
const toggleLight = () => { P.light = !P.light; Sound.n && P.light !== null && Sound.step(null, 'x'); };
function press(d) { if (d === useDown) return; useDown = d; useHeld = 0; if (d && target) { if (target.hold) { if (target.a === 'rev') act('rev', { p: target.p, on: true }); } else fire(target); } if (!d) act('rev', { on: false }); }
const fire = t => { if (t && t.a) act(t.a, t.o); };
for (const [el, f] of [['use', press], ['use2', d => d && fire(target2)]]) { $(el).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { $(el).setPointerCapture(e.pointerId); } catch { /* synthetic */ } f(true); }); for (const u of ['pointerup', 'pointercancel']) $(el).addEventListener(u, () => f(false)); }
for (const b of document.querySelectorAll('[data-b]')) b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); const k = b.dataset.b; if (k === 'light') toggleLight(); if (k === 'jump') jumpQ = true; if (k === 'crouch') { P.cr = !P.cr; if (P.cr) P.run = false; } if (k === 'run') { P.run = !P.run; if (P.run) P.cr = false; } if (k === 'atk') act('atk'); if (k === 'scr') act('scream'); });
if (TOUCH) { // left thumb moves, anywhere else on the screen looks
  const v = $('view'), st = $('stick'), nub = st.firstElementChild; let ox = 0, oy = 0;
  const mv = (x, y) => { let dx = x - ox, dy = y - oy; const d = Math.hypot(dx, dy), m = Math.min(1, 46 / (d || 1)); dx *= m; dy *= m; nub.style.transform = `translate(${dx}px,${dy}px)`; const q = Math.min(1, d / 46), dead = q < .16 ? 0 : 1; joy.x = dx / 46 * dead; joy.y = dy / 46 * dead; };
  v.addEventListener('pointerdown', e => { if (!playing()) return; v.setPointerCapture(e.pointerId); if (e.clientX < innerWidth * .42 && e.clientY > innerHeight * .3 && joy.id === null) { joy.id = e.pointerId; const r = st.getBoundingClientRect(); ox = r.left + r.width / 2; oy = r.top + r.height / 2; if (Math.hypot(e.clientX - ox, e.clientY - oy) > 90) { ox = e.clientX; oy = e.clientY; } mv(e.clientX, e.clientY); } else if (look.id === null) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; } });
  v.addEventListener('pointermove', e => { if (e.pointerId === joy.id) mv(e.clientX, e.clientY); else if (e.pointerId === look.id) { turn(e.clientX - look.x, e.clientY - look.y, .0052); look.x = e.clientX; look.y = e.clientY; } });
  for (const u of ['pointerup', 'pointercancel', 'lostpointercapture']) v.addEventListener(u, e => { if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; nub.style.transform = ''; } if (e.pointerId === look.id) look.id = null; });
}
function openSet() { if ($('set').open || S?.state !== 'play') return; document.exitPointerLock?.(); for (const k in K) K[k] = false; $('setn').textContent = S.role === 'solo' ? 'The game is paused.' : 'The game keeps running while this is open.'; $('set').showModal(); }
$('bset').onclick = openSet; $('sclose').onclick = () => { $('set').close(); lock(); }; $('sleave').onclick = leave; $('sens').oninput = () => { sens = +$('sens').value; store.set('sens', sens); }; $('snd').onchange = () => Sound.mute(!$('snd').checked); $('qual').onchange = () => { store.set('qual', $('qual').value); $('setn').textContent = 'The new graphics level applies next time the page loads.'; };
document.addEventListener('contextmenu', e => { if (S?.state === 'play') e.preventDefault(); });

// ---------- what am I looking at ----------
const F = new THREE.Vector3(), E3 = new THREE.Vector3();
function findTarget() {
  target2 = null; if (!me || S.state !== 'play') return null; if (me.st === 'down') return { label: 'Give up', hold: 2.5, a: 'give' }; if (me.hide) return { label: 'Get out', a: 'out' }; if (me.st !== 'up' && me.st !== 'cre') return null;
  const cre = me.st === 'cre', c = []; const add = (x, y, z, r, t, w = 0) => { E3.set(x - cam.position.x, y - cam.position.y, z - cam.position.z); const d = E3.length(), h = Math.hypot(E3.x, E3.z); if (h > r || Math.abs(E3.y) > 2.3) return; const dot = E3.dot(F) / (d || 1); if (dot < .8 && d > .55) return; const s = (1 - dot) * 5 + d * .22 - w; c.push({ s, t, x, y, z, d }); };
  if (!cre) { W.k.forEach((k, i) => { if (k[0] === 1 || (k[0] === 0 && k[5])) add(k[1], k[2], k[3], 2.6, { label: 'Pick up key', a: 'key', o: { k: i } }, .9); }); for (const p of W.P.values()) if (p.st === 'down' && p.id !== me.id) add(p.x, p.y + .5, p.z, 2.3, { label: 'Revive ' + p.name, hold: 4, a: 'rev', p: p.id }, 1.2); }
  const taken = id => [...W.P.values()].find(p => p.hide === id);
  for (const it of L.items) {
    if (Math.abs(it.y - P.y) > 1.6 || Math.abs(it.x - P.x) > 4 || Math.abs(it.z - P.z) > 4) continue; const o = { id: it.id }, occ = ['ward', 'bed', 'car'].includes(it.type) && taken(it.id);
    if (occ) { if (cre && occ.wit) add(it.x, it.ay, it.z, 3.2, { label: 'Tear open', a: 'rip', o }, 1); continue; }
    if (it.type === 'ward') { if (!it.open) add(it.x, it.ay, it.z, 2.4, { label: 'Open', a: 'open', o }); else if (cre) add(it.x, it.ay, it.z, 2.4, { label: 'Close', a: 'open', o }); else add(it.x, it.ay, it.z, 2.6, { label: 'Hide', a: 'hide', o, alt: { label: 'Close', a: 'open', o } }); }
    else if (['door', 'drawer', 'cab'].includes(it.type)) add(it.x, it.ay, it.z, it.type === 'door' ? 2.5 : 2.1, { label: it.open ? 'Close' : 'Open', a: 'open', o }, it.open ? -.25 : 0);
    else if (it.type === 'lift') add(it.x, it.ay, it.z, 2.2, { label: it.f ? 'Lift to ground' : 'Lift to floor 1', a: 'lift', o });
    else if (!cre && (it.type === 'bed' || it.type === 'car')) add(it.x, it.ay, it.z, it.type === 'car' ? 3 : 2.5, { label: it.type === 'bed' ? 'Hide under bed' : 'Hide in car', a: 'hide', o });
    else if (!cre && it.type === 'gate' && !it.open) { E3.set(0, 0, 1); if (P.z > 36.4 && Math.abs(P.x - 25) < 3.2 && F.z > .3) c.push({ s: -1, t: me.keys ? { label: 'Unlock padlock', a: 'lock' } : { label: 'Bring a key' }, x: it.x, y: 1.3, z: 39.2, d: 2 }); }
  }
  c.sort((a, b) => a.s - b.s); for (const q of c) if (L.clear(cam.position.x, cam.position.y, cam.position.z, q.x, q.y, q.z, 'wall')) { target2 = q.t.alt || null; return q.t; } return null;
}
let shown = ''; function drawPrompt() {
  const t = target, u = $('use'), sig = (t?.label || '') + '|' + (target2?.label || ''); if (sig !== shown) { shown = sig; for (const [el, q, k] of [[u, t, 'E'], [$('use2'), target2, 'Q']]) { el.className = q ? 'on' : ''; el.replaceChildren(); if (q) { if (!TOUCH && q.a) { const b = document.createElement('kbd'); b.textContent = k; el.append(b); } el.append((q.hold ? 'Hold: ' : '') + q.label); } } }
  let f = 0; if (t?.hold && useDown) { f = t.a === 'rev' ? (W.P.get(t.p)?.rev || 0) / 4 : useHeld / t.hold; } $('hold').style.width = clamp(f, 0, 1) * 100 + '%';
}

// ---------- local movement ----------
let specI = 0, reveal = 0, heartT = 0;
function move(dt) {
  const cre = me.st === 'cre', can = (me.st === 'up' || me.st === 'down' || cre) && !me.hide && !$('fade').classList.contains('on') && !$('set').open; let mx = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + joy.x, mz = (K.KeyS || K.ArrowDown ? 1 : 0) - (K.KeyW || K.ArrowUp ? 1 : 0) + joy.y; const m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; } if (!can) mx = mz = 0;
  const cr = (P.cr || K.ControlLeft) && !cre && me.st === 'up', wantRun = (K.ShiftLeft || K.ShiftRight || P.run) && m > .3 && !cr && me.st !== 'down' && can; P.tired -= dt; if (P.stam <= 0) P.tired = 1.6; P.sp = wantRun && P.tired <= 0 && P.stam > 0; P.stam = clamp(P.stam + (P.sp ? -dt / (cre ? 7 : 5.5) : dt / (m > .1 ? 11 : 6)), 0, 1); P.crouched = cr;
  const v = me.st === 'down' ? SPEED.crawl : cre ? (P.sp ? SPEED.crun + (W.g ? .5 : 0) : SPEED.cwalk) : cr ? SPEED.crouch : P.sp ? SPEED.run : SPEED.walk, s = Math.sin(P.yaw), c = Math.cos(P.yaw), tx = (mx * c + mz * s) * v, tz = (-mx * s + mz * c) * v, a = 1 - Math.exp(-dt * (P.ground ? 12 : 3)); P.kx += (tx - P.kx) * a; P.kz += (tz - P.kz) * a; P.mv = Math.hypot(P.kx, P.kz) > .35 && can;
  if (can) {
    const n = Math.ceil(Math.hypot(P.kx, P.kz) * dt / .12) || 1, h = me.st === 'down' ? .5 : cr ? 1 : 1.7; for (let i = 0; i < n; i++) { P.x += P.kx * dt / n; P.z += P.kz * dt / n; L.collide(P, cre ? .32 : .28, h); } P.x = clamp(P.x, -13.6, 63.6); P.z = clamp(P.z, -8.9, 46.7);
    const g = L.groundY(P.x, P.z, P.y); if (jumpQ && P.ground && me.st !== 'down' && !cr) { P.vy = 4.3; P.ground = false; } P.vy -= 12.5 * dt; P.y += P.vy * dt; if (P.y <= g || (P.ground && P.y - g < .35 && P.vy <= 0)) { if (!P.ground && P.vy < -2.5) { dip = .09; Sound.step(null, 'x', true); } P.y = g; P.vy = 0; P.ground = true; } else P.ground = false;
  } else { P.kx = P.kz = 0; } jumpQ = false;
  const sp = Math.hypot(P.kx, P.kz); if (P.ground && can) P.bob += sp * dt * (cr ? 1.5 : P.sp ? 1.85 : 2.15); const st = Math.floor(P.bob / Math.PI); if (st !== P.lastStep) { P.lastStep = st; if (!cr && sp > .8 && me.st !== 'down') Sound.step(cre ? [P.x, P.y, P.z] : null, cre ? 'beast' : 'x', P.sp); }
  P.cr = P.cr && !cre; return cr;
}
let dip = 0; const hideEye = { ward: 1.5, bed: .24, car: 1.08 };
function camera(dt, t, cr) {
  let ey = me.st === 'cre' ? 2.2 : me.st === 'down' ? .38 : cr ? .88 : 1.6, x = P.x, y = P.y, z = P.z; const hi = me.hide && L.item(me.hide); if (hi) { ey = hideEye[hi.type]; if (hi.type === 'car') { x += Math.sin(hi.r) * .2; z += Math.cos(hi.r) * .2; } else if (hi.type === 'ward') x += hi.dir * .3; else { const q = Math.atan2(hi.look[0] - hi.hide[0], hi.look[1] - hi.hide[2]); x += Math.sin(q) * .35; z += Math.cos(q) * .35; } }
  if (me.st === 'spec' || me.st === 'out') { const l = [...W.P.values()].filter(p => p.st === 'up' || p.st === 'down'); if (useDown && useHeld === 0) specI++; const q = l[specI % (l.length || 1)]; if (q) { const a = friends.get(q.id)?.p || q, r = 2.6; let bx = a.x + Math.sin(P.yaw) * r, bz = a.z + Math.cos(P.yaw) * r, k = 1; while (k > .2 && !L.clear(a.x, a.y + 1.6, a.z, a.x + Math.sin(P.yaw) * r * k, a.y + 1.9, a.z + Math.cos(P.yaw) * r * k)) k -= .1; cam.position.set(a.x + (bx - a.x) * k * .9, a.y + 1.9, a.z + (bz - a.z) * k * .9); } cam.rotation.set(P.pitch, P.yaw, 0); return; }
  P.eye += (ey - P.eye) * (1 - Math.exp(-dt * 10)); dip *= Math.exp(-dt * 9); const sp = Math.hypot(P.kx, P.kz), b = Math.min(1, sp / 3) * (P.ground ? 1 : 0); shake *= Math.exp(-dt * 2.6); hit *= Math.exp(-dt * 2.2); const k = shake * shake;
  cam.position.set(x + Math.cos(P.yaw) * Math.sin(P.bob) * .022 * b, y + P.eye - dip - Math.abs(Math.sin(P.bob)) * .034 * b + Math.sin(t * 1.5) * .006, z - Math.sin(P.yaw) * Math.sin(P.bob) * .022 * b);
  cam.rotation.set(P.pitch + (Math.sin(t * 61) + Math.sin(t * 97)) * .034 * k, P.yaw + (Math.sin(t * 71) + Math.sin(t * 113)) * .034 * k, Math.sin(P.bob) * .004 * b + Math.sin(t * 83) * .06 * k + (me.st === 'down' ? .22 : 0));
}

// ---------- frame ----------
const keyMeshes = []; let last = performance.now(), T = 0, fc = 0, slow = 0, acc = 0, accN = 0;
function makeKey() { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xe0b04a, metalness: 1, roughness: .22, emissive: 0x6a4205, emissiveIntensity: .7 }); const a = new THREE.Mesh(new THREE.TorusGeometry(.036, .009, 8, 20), m), b = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, .12, 8).rotateZ(Math.PI / 2), m); b.position.x = .095; g.add(a, b); for (const x of [.13, .15]) { const c = new THREE.Mesh(new THREE.BoxGeometry(.01, .028, .007), m); c.position.set(x, -.016, 0); g.add(c); } const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: world.mist[0].material.map, color: 0xffd890, blending: THREE.AdditiveBlending, depthWrite: false })); g.add(s); g.gl = s; g.rotation.x = -Math.PI / 2; const o = new THREE.Group(); o.add(g); o.gl = s; scene.add(o); return o; }
function frame(now) {
  if (!manual) requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; const dt = Math.min(.05, Math.max(.001, raw)); T += dt; fc++; const play = W && me && S && (S.state === 'play' || S.state === 'end');
  if (raw < .5) { acc += raw; accN++; if (acc > 2.5) { const f = acc / accN; slow = f > .027 ? slow + 1 : 0; if (slow >= 2 && T > 5 && pref === 'auto') degrade(); acc = accN = 0; } }
  if (play) {
    const cr = move(dt); camera(dt, T, cr); cam.getWorldDirection(F); if (useDown) { useHeld += dt; if (target?.a === 'give' && useHeld > target.hold) { act('give'); press(false); } if (target?.a === 'rev' && fc % 20 === 0) act('rev', { p: target.p, on: true }); } if (fc % 4 === 0) { const o = target; target = findTarget(); if (useDown && o?.a === 'rev' && target?.a !== 'rev') act('rev', { on: false }); } drawPrompt();
    actors(dt); ui(dt); Sound.listen(cam.position, F);
  } else { const a = T * .03; cam.position.set(25 + Math.sin(a) * 13, 2.2 + Math.sin(a * .7) * .5, 33.5); cam.rotation.set(.07, Math.sin(a) * .28, 0); cam.getWorldDirection(F); if (torch) torch.visible = false; beast.root.visible = false; }
  if (dbg) { cam.position.set(dbg[0], dbg[1], dbg[2]); cam.rotation.set(dbg[4] || 0, dbg[3], 0); cam.getWorldDirection(F); }
  const on = play && P.light && me.st === 'up' && !me.hide; if (torch) { torch.visible = !!on; const b = Math.min(1, Math.hypot(P.kx, P.kz) / 3); torch.position.set(.17 + Math.sin(P.bob) * .007 * b, -.15 - Math.abs(Math.cos(P.bob)) * .009 * b - (P.sp ? .02 : 0), -.36); torch.rotation.z = .02 + Math.sin(P.bob) * .03 * b; } const fl = on ? (W.c && Math.hypot(W.c[0] - P.x, W.c[2] - P.z) < 9 && Math.sin(T * 31) * Math.sin(T * 17) > .55 ? .25 : 1) : 0; spot.intensity = fl * 52; beam.visible = !!on; beam.material.uniforms.a.value = .075 * fl; const cv = play && me.st === 'cre'; world.hemi.intensity = cv ? 1.9 : .5; Grade.uniforms.red.value = cv ? 1 : 0; scene.fog.density = cv ? .012 : .021;
  world.update(T, dt, cam.position, play && W.g); world.skyMesh.position.set(cam.position.x, 0, cam.position.z); const du = dust.material.uniforms; du.c.value.copy(cam.position); du.d.value.copy(F); du.t.value = T; du.on.value = fl; du.px.value = renderer.getPixelRatio();
  if (Q.torch && play && fc % 3 === 0) world.moon.shadow.needsUpdate = true; renderer.info.reset(); if (Q.refl) world.reflect(renderer, cam, [dust, beam, ...(torch ? [torch] : []), ...world.mist]);
  if (composer) { const g = grade.uniforms; g.t.value = T; g.hit.value = hit; g.red.value = Grade.uniforms.red.value; g.asp.value = cam.aspect; composer.render(dt); } else renderer.render(scene, cam);
}
function degrade() { slow = 0; if (Q.refl > .2) Q.refl = .2; else if (scale > .8) scale = .75; else if (Q.refl) { Q.refl = 0; world.refl.on.value = 0; } else if (bloom?.enabled) bloom.enabled = false; else if (scale > .6) scale = .6; else return; resize(); }
const stepAcc = new Map(); let dbg = null, manual = false;
function timeFrames(n) { manual = true; const gl = renderer.getContext(), b = new Uint8Array(4), one = () => { frame(last + 16.7); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); }; for (let i = 0; i < 6; i++) one(); const t = performance.now(); for (let i = 0; i < n; i++) one(); manual = false; last = performance.now(); return (performance.now() - t) / n; }
function actors(dt) {
  const c = W.c, cre = me.st === 'cre'; beast.root.visible = !cre; if (!cre || fc % 2) beast.update(dt, c, !!W.g); const cd = Math.hypot(beast.p.x - P.x, beast.p.z - P.z) + Math.abs(beast.p.y - P.y) * 1.5;
  const feet = (id, ph, pos, kind, run, loud) => { const s = Math.floor(ph / Math.PI); if (stepAcc.get(id) !== s) { stepAcc.set(id, s); if (loud) Sound.step([pos.x, pos.y + .1, pos.z], kind, run); } }; if (!cre) feet('c', beast.ph, beast.p, 'beast', 1, beast.speed > .3 && cd < 45); if (!cre && cd < 26 && Math.random() < dt * .16) Sound.growl([beast.p.x, beast.p.y + 2, beast.p.z], .8);
  reveal -= dt; for (const [id, f] of friends) if (!W.P.has(id)) { f.dispose(scene); friends.delete(id); } let hi = 0;
  for (const p of W.P.values()) { if (p.id === S.pid || p.st === 'cre') continue; let f = friends.get(p.id); if (!f) { f = new Survivor(p.name, p.color); friends.set(p.id, f); scene.add(f.root); } p.scared = Math.hypot(c[0] - p.x, c[2] - p.z) < 13; f.root.visible = !p.hide && p.st !== 'spec' && p.st !== 'out'; f.update(dt, p, cam.position); f.tag.visible = !cre; if (cre) f.beacon.visible = false; if (cre && (reveal > 0 || (p.sp && p.mv)) && p.st === 'up' && !p.hide && Math.hypot(p.x - P.x, p.z - P.z) < 30) { f.beacon.visible = true; f.timer.visible = false; f.ring.scale.setScalar(.8); f.beacon.position.y = 1; } else f.timer.visible = true; feet(p.id, f.ph, f.p, 'x', p.sp, !p.cr && p.st === 'up' && f.speed > .8); if (p.li && p.st === 'up' && !p.hide && hi < helpers.length && f.p.distanceTo(cam.position) < 24) { const s = helpers[hi++], q = f.p; s.position.set(q.x + Math.cos(f.yaw) * .36 - Math.sin(f.yaw) * .55, q.y + 1.1, q.z - Math.sin(f.yaw) * .36 - Math.cos(f.yaw) * .55); s.target.position.set(s.position.x - Math.sin(f.yaw) * 5, s.position.y + Math.tan(p.pitch) * 5, s.position.z - Math.cos(f.yaw) * 5); s.intensity = 34; } } for (; hi < helpers.length; hi++) helpers[hi].intensity = 0;
  W.k.forEach((k, i) => { const m = keyMeshes[i] ??= makeKey(); m.visible = k[0] === 1 || (k[0] === 0 && !!k[5]); if (m.visible) { m.position.set(k[1], k[2], k[3]); m.rotation.y = T * (k[0] ? .9 : .2); const g = Math.pow(Math.max(0, Math.sin(T * 2.3 + i)), 8); m.gl.material.opacity = .22 + g * .78; m.gl.scale.setScalar(.14 + g * .3); } });
  // heartbeat and dread as it closes in
  if (!cre && me.st === 'up') { heartT -= dt; if (cd < 20 && heartT <= 0) { heartT = clamp(cd / 17, .42, 1.15); Sound.heart(clamp(1.1 - cd / 20, .12, .9)); } if (cd < 7) shake = Math.max(shake, .16 * (1 - cd / 7) + .06); }
  const ty = me.hide && L.item(me.hide).type; $('fx').className = ty || (me.st === 'down' ? 'down' : !cre && me.st === 'up' && cd < 9 ? 'near' : '');
}
function ui(dt) {
  if (bt > 0 && (bt -= dt) <= 0) $('banner').className = ''; $('stam').style.opacity = P.stam > .99 ? 0 : 1; $('stam').firstElementChild.style.width = P.stam * 100 + '%'; introT -= dt;
  let s = ''; if (me.st === 'down') s = me.rev > 0 ? `Being revived: ${Math.ceil(4 - me.rev)}` : `Bleeding out: ${me.tm}s`; else if (me.hide) s = me.wit ? 'It saw you get in' : ''; else if (me.st === 'spec') s = 'You are out of lives. Watching your team.'; else if (me.st === 'out') s = 'You escaped'; else if (me.st === 'cre') s = introT > 0 ? 'You are the creature. Catch them all.\nNobody knows it is you.' : W.c[5] > 0 ? `Scream ready in ${Math.ceil(W.c[5])}` : TOUCH ? '' : 'Click to attack. Q to scream.'; else if (W.g) s = 'Get through the gate'; else if (introT > 0) s = 'Find four keys inside. Unlock the gate across the yard.'; if ($('state').textContent !== s) $('state').textContent = s;
  if (TOUCH) { const q = { light: P.light, crouch: P.cr, run: P.run }; for (const b of document.querySelectorAll('#btns button')) b.classList.toggle('on', !!q[b.dataset.b]); document.querySelector('[data-b=light]').hidden = document.querySelector('[data-b=crouch]').hidden = me.st === 'cre'; }
}
if (Qs.has('debug')) window.__g = { get S() { return S; }, get W() { return W; }, get me() { return me; }, P, K, L, cam, scene, renderer, act, get world() { return world; }, get beast() { return beast; }, get target() { return target; }, get tier() { return tier; }, Q, press, get shake() { return shake; }, bench(n = 60) { const r = timeFrames(n); requestAnimationFrame(frame); return +r.toFixed(2); }, sheet(views, cols = 2, w = 900, h = 506) { // contact sheet of fixed camera views
  let o = document.getElementById('sheet') || document.body.appendChild(Object.assign(document.createElement('canvas'), { id: 'sheet', style: 'position:fixed;inset:0;z-index:99;width:100%;height:100%;object-fit:contain;background:#000' })); o.width = w * cols; o.height = h * Math.ceil(views.length / cols); const g = o.getContext('2d'), a = cam.aspect; manual = true;
  views.forEach((v, i) => { dbg = v; for (let k = 0; k < 12; k++) frame(last + 40); g.drawImage($('view'), (i % cols) * w, Math.floor(i / cols) * h, w, h); }); dbg = null; manual = false; last = performance.now(); requestAnimationFrame(frame); return views.length + ' ' + a; }, step: n => { for (let i = 0; i < n; i++) { hostTick(); } } };
build().catch(e => { console.error(e); $('lt').textContent = 'The game could not start: ' + e.message; });

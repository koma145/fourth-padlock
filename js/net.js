// Rooms without accounts. Players connect browser to browser (WebRTC, matched through the free
// public PeerJS broker). When a mobile network blocks that, messages go through a public MQTT relay.
const TAG = 'fourth-padlock-v1-', BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const enc = new TextEncoder(), dec = new TextDecoder(), wait = ms => new Promise(r => setTimeout(r, ms));
const rid = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
const parse = d => { try { const m = typeof d === 'string' ? JSON.parse(d) : d; return m && typeof m === 'object' ? m : null; } catch { return null; } };

// Minimal MQTT 3.1.1 over WebSocket: connect, subscribe, publish at QoS 0, ping.
class Mqtt {
  constructor(url) { this.url = url; this.on = () => {}; this.closed = () => {}; this.buf = new Uint8Array(0); }
  static str(s) { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
  pkt(h, body) { const l = []; let n = body.length; do { let b = n % 128; n = n / 128 | 0; if (n) b |= 128; l.push(b); } while (n); const u = new Uint8Array(1 + l.length + body.length); u[0] = h; u.set(l, 1); u.set(body, 1 + l.length); if (this.ws.readyState === 1) this.ws.send(u); }
  open() {
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.close(); rej(new Error('relay timeout')); }, 7000); try { this.ws = new WebSocket(this.url, 'mqtt'); } catch (e) { clearTimeout(t); return rej(e); } this.ws.binaryType = 'arraybuffer';
      this.ws.onopen = () => this.pkt(0x10, [...Mqtt.str('MQTT'), 4, 2, 0, 60, ...Mqtt.str('fp' + rid())]);
      this.ws.onmessage = e => { const a = new Uint8Array(e.data), b = new Uint8Array(this.buf.length + a.length); b.set(this.buf); b.set(a, this.buf.length); this.buf = b; for (;;) { if (this.buf.length < 2) return; let n = 0, m = 1, i = 1, d; do { if (i >= this.buf.length) return; d = this.buf[i++]; n += (d & 127) * m; m *= 128; } while (d & 128); if (this.buf.length < i + n) return; const h = this.buf[0], p = this.buf.slice(i, i + n); this.buf = this.buf.slice(i + n); if (h >> 4 === 2) { clearTimeout(t); p[1] ? rej(new Error('relay refused')) : res(this); } if (h >> 4 === 3) { const q = p[0] << 8 | p[1]; this.on(dec.decode(p.subarray(2, 2 + q)), dec.decode(p.subarray(2 + q + (h & 6 ? 2 : 0)))); } } };
      this.ws.onerror = () => { clearTimeout(t); rej(new Error('relay unreachable')); }; this.ws.onclose = () => { clearInterval(this.ping); this.closed(); }; this.ping = setInterval(() => this.pkt(0xc0, []), 25000);
    });
  }
  sub(t) { this.pkt(0x82, [0, 1, ...Mqtt.str(t), 0]); }
  pub(t, s) { this.pkt(0x30, [...Mqtt.str(t), ...enc.encode(s)]); }
  close() { clearInterval(this.ping); try { this.ws?.close(); } catch { /* already closed */ } }
}

export async function hostRoom(h, force) { // h: {join(cid), msg(cid,m), leave(cid)}
  const conns = new Map(), relays = []; let peer = null, code, dead = false;
  const claim = c => new Promise(res => { if (!window.Peer || force === 'relay') return res('off'); const p = new window.Peer(TAG + c, { debug: 0 }); const t = setTimeout(() => { p.destroy(); res('off'); }, 8000); p.on('open', () => { clearTimeout(t); peer = p; res('ok'); }); p.on('error', e => { if (peer === p) return; clearTimeout(t); p.destroy(); res(e.type === 'unavailable-id' ? 'taken' : 'off'); }); });
  let st; for (let i = 0; i < 8; i++) { code = String(1000 + crypto.getRandomValues(new Uint16Array(1))[0] % 9000); st = await claim(code); if (st !== 'taken') break; }
  const gone = id => { const c = conns.get(id); if (!c) return; conns.delete(id); try { c.close(); } catch { /* gone */ } h.leave(id); };
  const got = (id, d) => { const c = conns.get(id), m = parse(d); if (c && m) { c.last = Date.now(); if (m.t === 'bye') gone(id); else if (m.t !== 'ping') h.msg(id, m); } };
  if (peer) {
    peer.on('connection', c => { const id = 'w' + rid(); c.on('open', () => { if (conns.size > 11) return c.close(); conns.set(id, { last: Date.now(), send: s => c.open && c.send(s), close: () => c.close(), buf: () => c.dataChannel?.bufferedAmount || 0 }); h.join(id); }); c.on('data', d => got(id, d)); c.on('close', () => gone(id)); c.on('error', () => gone(id)); });
    peer.on('disconnected', () => { if (!dead) setTimeout(() => { try { if (!dead && !peer.destroyed) peer.reconnect(); } catch { /* next time */ } }, 1500); });
  }
  const relay = async url => { const q = new Mqtt(url), base = TAG + code; await q.open(); q.sub(base + '/h/+'); q.on = (t, s) => { const cid = t.split('/').pop(); if (!/^[0-9a-f]{16}$/.test(cid) || s.length > 4000) return; const id = 'r' + cid; if (!conns.has(id)) { if (conns.size > 11 || parse(s)?.t !== 'hi') return; conns.set(id, { last: Date.now(), send: m => q.pub(`${base}/c/${cid}`, m), close() {}, buf: () => q.ws.bufferedAmount }); q.pub(`${base}/c/${cid}`, '{"t":"hi"}'); h.join(id); return; } got(id, s); }; q.closed = () => { if (!dead) setTimeout(() => relay(url).catch(() => {}), 4000); }; relays.push(q); };
  const rs = await Promise.allSettled(BROKERS.map(relay));
  if (!peer && rs.every(r => r.status === 'rejected')) throw new Error('offline');
  const sweep = setInterval(() => { const n = Date.now(); for (const [id, c] of conns) if (n - c.last > 13000) gone(id); }, 3000);
  return { code, send: (id, m) => { try { conns.get(id)?.send(JSON.stringify(m)); } catch { /* swept later */ } }, all(m, lossy) { const s = JSON.stringify(m); for (const c of conns.values()) { try { if (!(lossy && c.buf() > 60000)) c.send(s); } catch { /* swept later */ } } }, close() { dead = true; clearInterval(sweep); this.all({ t: 'bye' }); setTimeout(() => { peer?.destroy(); relays.forEach(r => r.close()); }, 300); } };
}

export async function joinRoom(code, h, force) { // h: {msg(m), close()}
  const ends = [];
  if (window.Peer && force !== 'relay') try {
    return await new Promise((res, rej) => {
      const p = new window.Peer({ debug: 0 }); let ok = false; const fail = e => { clearTimeout(t); if (!ok) { p.destroy(); rej(e); } }, t = setTimeout(() => fail(new Error('slow')), 9000);
      p.on('error', e => fail(e)); p.on('open', () => { const c = p.connect(TAG + code, { reliable: true }); let last = Date.now(), over = false; const end = () => { if (ok && !over) { over = true; clearInterval(iv); p.destroy(); h.close(); } }, iv = setInterval(() => { if (!ok) return; try { c.send('{"t":"ping"}'); } catch { /* closing */ } if (Date.now() - last > 13000) end(); }, 3000); c.on('open', () => { ok = true; clearTimeout(t); res({ via: 'direct', send: m => { if (c.open) c.send(JSON.stringify(m)); }, close() { over = true; clearInterval(iv); try { c.send('{"t":"bye"}'); } catch { /* closing */ } setTimeout(() => p.destroy(), 200); } }); }); c.on('data', d => { last = Date.now(); const m = parse(d); if (m?.t === 'bye') end(); else if (m) h.msg(m); }); c.on('close', end); c.on('error', end); });
    });
  } catch (e) { ends.push(e.type || e.message); }
  for (const url of BROKERS) try {
    const q = new Mqtt(url), cid = rid(), base = TAG + code; await q.open(); q.sub(`${base}/c/${cid}`); let live = false, over = false, last = Date.now(); const up = s => q.pub(`${base}/h/${cid}`, s), end = () => { if (live && !over) { over = true; clearInterval(iv); q.close(); h.close(); } };
    let iv; q.on = (t, s) => { last = Date.now(); const m = parse(s); if (!m) return; if (m.t === 'hi') live = true; else if (m.t === 'bye') end(); else h.msg(m); }; q.closed = end;
    for (let i = 0; i < 8 && !live; i++) { if (i % 3 === 0) up('{"t":"hi"}'); await wait(400); } if (!live) { q.close(); ends.push('no answer'); continue; }
    iv = setInterval(() => { up('{"t":"ping"}'); if (Date.now() - last > 13000) end(); }, 3000);
    return { via: 'relay', send: m => up(JSON.stringify(m)), close() { over = true; clearInterval(iv); up('{"t":"bye"}'); setTimeout(() => q.close(), 200); } };
  } catch (e) { ends.push(e.message); }
  const er = new Error(ends.join(', ')); er.missing = ends.some(e => e === 'peer-unavailable' || e === 'no answer'); throw er;
}
// Timers in a worker keep running when the host switches tabs.
export function steadyTimer(ms, f) { try { const w = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' }))); w.onmessage = f; return () => w.terminate(); } catch { const i = setInterval(f, ms); return () => clearInterval(i); } }

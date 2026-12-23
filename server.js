'use strict';
// เซิร์ฟเวอร์เกมออนไลน์รวม: Hit & Stay · เกมกำแพง · Soul Link · Poker Memory · ไล่สี
// ห้องละ 1 เกม สร้างด้วยรหัส 4 ตัว เชิญเพื่อนด้วยลิงก์ /?r=CODE
// เซิร์ฟเวอร์เป็นผู้ตัดสินกติกาและถือข้อมูลลับ (ไพ่คว่ำ) ไคลเอนต์ได้เฉพาะมุมมองของตัวเอง
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const ADAPTERS = {
  hit: require('./adapters/hit'), wall: require('./adapters/wall'),
  link: require('./adapters/link'), poker: require('./adapters/poker'), grad: require('./adapters/grad'),
};

const PORT = process.env.PORT !== undefined ? +process.env.PORT : 3000;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const MAX_ROOMS = +process.env.MAX_ROOMS || 300;
const MAX_CONN_PER_IP = +process.env.MAX_CONN_PER_IP || 20;
const LOBBY_GRACE_MS = +process.env.LOBBY_GRACE_MS || 60000;  // ที่นั่งในล็อบบี้ที่หลุดเกินนี้ถูกเอาออก
const ROOM_IDLE_MS = +process.env.ROOM_IDLE_MS || 15 * 60000; // ห้องที่ไม่มีใครออนไลน์เกินนี้ถูกลบ

const rooms = new Map();
const INDEX = path.join(__dirname, 'public', 'index.html');
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  // หน้าเว็บเป็นไฟล์เดียวมีสคริปต์/สไตล์ในไฟล์ จึงต้องอนุญาต inline (ข้อความจากผู้เล่นทุกจุดแสดงด้วย textContent หรือถูกกรอง <>& ก่อน)
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self' ws: wss:; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if ((url !== '/' && url !== '/index.html') || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found');
  }
  fs.readFile(INDEX, (err, buf) => {
    if (err) { res.writeHead(500); return res.end('error'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...HEADERS });
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
const perIp = new Map();
const newToken = () => crypto.randomBytes(16).toString('hex');
const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').trim().slice(0, 12) || 'ผู้เล่น';
function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let t = 0; t < 50; t++) { const c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); if (!rooms.has(c)) return c; }
  return null;
}
const send = (ws, m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
const humansOnline = room => room.seats.some(s => !s.bot && s.ws);

function defaultOpts(A) { const o = {}; for (const k of Object.keys(A.meta.opts)) o[k] = A.meta.opts[k].def; return o; }
// ตรวจค่าตั้งห้องตามสเปกของเกม คืนค่าที่ถูกต้อง หรือ undefined ถ้าไม่ผ่าน
function checkOpt(A, k, v) {
  const d = A.meta.opts[k]; if (!d) return undefined;
  v = Number(v);
  if (d.enum) return d.enum.includes(v) ? v : undefined;
  return Number.isInteger(v) && v >= d.min && v <= d.max ? v : undefined;
}

function view(room, ws, now) {
  const A = ADAPTERS[room.gameId];
  const you = room.seats.findIndex(s => s.ws === ws);
  return {
    t: 'room', code: room.code, game: room.gameId, status: room.status, you, opts: room.opts,
    min: A.meta.min, max: A.meta.max, bots: A.meta.bots,
    seats: room.seats.map(s => ({ name: s.name, bot: !!s.bot, online: !!s.bot || !!s.ws })),
    g: room.status === 'play' && room.game ? A.view(room, you, now) : null,
    over: room.status === 'play' && A.over(room),
  };
}
function broadcast(room) {
  const now = Date.now();
  for (const s of room.seats) if (s.ws) send(s.ws, view(room, s.ws, now));
  for (const w of room.spec) send(w, view(room, w, now));
}
// ให้เกมเดินต่อ: บอท/หมดเวลา/เปิดไพ่ถัดไป ฯลฯ (ตรรกะอยู่ใน adapters/*.tick) แล้วตั้งเวลาปลุกครั้งถัดไป
function drive(room) {
  clearTimeout(room.timer); room.timer = null;
  if (room.status !== 'play' || !room.game || !rooms.has(room.code)) return;
  const A = ADAPTERS[room.gameId];
  let wake = null;
  for (let i = 0; i < 12; i++) {
    const r = A.tick(room, Date.now());
    if (r.changed) continue;
    wake = r.wake; break;
  }
  if (wake) room.timer = setTimeout(() => step(room), Math.max(30, wake - Date.now()));
}
function step(room) { if (!rooms.has(room.code)) return; drive(room); broadcast(room); }
function closeRoom(room, msg) {
  clearTimeout(room.timer); rooms.delete(room.code);
  for (const s of room.seats) if (s.ws) { s.ws.room = null; send(s.ws, { t: 'left', m: msg }); }
  for (const w of room.spec) { w.room = null; send(w, { t: 'left', m: msg }); }
}
function detach(ws) {
  const room = ws.room; if (!room) return;
  ws.room = null; room.spec.delete(ws);
  const i = room.seats.findIndex(s => s.ws === ws);
  if (i >= 0) { room.seats[i].ws = null; room.seats[i].lastSeen = Date.now(); }
  room.last = Date.now();
  if (i >= 0) { if (room.status === 'play') step(room); else broadcast(room); }
}

function onMessage(ws, m) {
  switch (m.t) {
    case 'create': {
      if (ws.room) return send(ws, { t: 'err', m: 'อยู่ในห้องแล้ว' });
      const A = ADAPTERS[m.game]; if (!A) return send(ws, { t: 'err', m: 'ไม่รู้จักเกมนี้' });
      if (rooms.size >= MAX_ROOMS) return send(ws, { t: 'err', m: 'เซิร์ฟเวอร์เต็ม ลองใหม่ภายหลัง' });
      const code = newCode(); if (!code) return send(ws, { t: 'err', m: 'สร้างห้องไม่สำเร็จ' });
      const opts = defaultOpts(A);
      if (m.opts && typeof m.opts === 'object') for (const k of Object.keys(m.opts)) { const v = checkOpt(A, k, m.opts[k]); if (v !== undefined) opts[k] = v; }
      const token = newToken();
      const room = { code, gameId: m.game, opts, status: 'lobby', seats: [{ token, name: cleanName(m.name), ws, lastSeen: Date.now() }], spec: new Set(), game: null, timer: null, last: Date.now() };
      rooms.set(code, room); ws.room = room;
      send(ws, { t: 'hello', code, token });
      return broadcast(room);
    }
    case 'join': {
      if (ws.room) return send(ws, { t: 'err', m: 'อยู่ในห้องแล้ว' });
      const room = rooms.get(String(m.code || '').toUpperCase());
      if (!room) return send(ws, { t: 'err', m: 'ไม่พบห้องนี้', gone: true });
      const A = ADAPTERS[room.gameId];
      const tok = typeof m.token === 'string' ? m.token : '';
      const i = tok ? room.seats.findIndex(s => s.token === tok) : -1;
      if (i >= 0) {
        const old = room.seats[i].ws; if (old && old !== ws) { old.room = null; send(old, { t: 'err', m: 'เปิดห้องนี้จากที่อื่นแล้ว' }); }
        room.seats[i].ws = ws; ws.room = room; send(ws, { t: 'hello', code: room.code, token: tok });
      } else if (room.status === 'lobby' && room.seats.length < A.meta.max) {
        const token = newToken();
        room.seats.push({ token, name: cleanName(m.name), ws, lastSeen: Date.now() }); ws.room = room;
        send(ws, { t: 'hello', code: room.code, token });
      } else { room.spec.add(ws); ws.room = room; send(ws, { t: 'hello', code: room.code, token: null }); }
      room.last = Date.now();
      if (room.status === 'play') step(room); else broadcast(room);
      return;
    }
    default: break;
  }
  const room = ws.room; if (!room) return send(ws, { t: 'err', m: 'ยังไม่ได้เข้าห้อง' });
  const A = ADAPTERS[room.gameId];
  const seat = room.seats.findIndex(s => s.ws === ws);
  switch (m.t) {
    case 'addbot': {
      if (seat !== 0 || room.status !== 'lobby' || !A.meta.bots || room.seats.length >= A.meta.max) return;
      const n = room.seats.filter(s => s.bot).length + 1;
      room.seats.push({ token: null, name: 'คอม ' + n, ws: null, bot: true, lastSeen: Date.now() });
      return broadcast(room);
    }
    case 'delbot': {
      if (seat !== 0 || room.status !== 'lobby') return;
      const k = +m.seat; if (!(k > 0 && k < room.seats.length) || !room.seats[k].bot) return;
      room.seats.splice(k, 1); return broadcast(room);
    }
    case 'opt': {
      if (seat !== 0 || room.status !== 'lobby') return;
      const v = checkOpt(A, m.k, m.v); if (v === undefined) return;
      room.opts[m.k] = v; return broadcast(room);
    }
    case 'start': {
      if (seat !== 0 || room.status !== 'lobby' || room.seats.length < A.meta.min || room.seats.length > A.meta.max) return;
      A.start(room); room.status = 'play'; return step(room);
    }
    case 'act': case 'next': case 'skip': {
      if (seat < 0 || room.status !== 'play' || !room.game) return;
      if (A.act(room, seat, m)) return step(room);
      return send(ws, view(room, ws, Date.now()));   // ส่งสถานะจริงกลับ ให้ไคลเอนต์ที่เพี้ยนเรียงใหม่
    }
    case 'again': {
      if (seat !== 0 || room.status !== 'play' || !A.over(room)) return;
      clearTimeout(room.timer); room.status = 'lobby'; room.game = null; return broadcast(room);
    }
    case 'leave': {
      if (room.status === 'lobby' && seat >= 0) {
        if (seat === 0) return closeRoom(room, 'โฮสต์ปิดห้องแล้ว');
        room.seats.splice(seat, 1); ws.room = null; send(ws, { t: 'left' }); return broadcast(room);
      }
      detach(ws); return send(ws, { t: 'left' });
    }
    default: return;
  }
}

wss.on('connection', (ws, req) => {
  const origin = req.headers.origin;
  if (ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) { ws.close(1008, 'origin'); return; }
  const ip = (process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '') || req.socket.remoteAddress || '?';
  const n = (perIp.get(ip) || 0) + 1;
  if (n > MAX_CONN_PER_IP) { ws.close(1013, 'too many'); return; }
  perIp.set(ip, n);
  ws.room = null; ws.alive = true; ws.tokens = 40;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', data => {
    if (ws.tokens < 1) return; ws.tokens--;
    let m; try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    try { onMessage(ws, m); } catch (e) { console.error('handler error', e); }
  });
  ws.on('close', () => { detach(ws); const c = (perIp.get(ip) || 1) - 1; c ? perIp.set(ip, c) : perIp.delete(ip); });
  ws.on('error', () => {});
});
const tick = setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) ws.tokens = Math.min(40, ws.tokens + 20);
  for (const room of [...rooms.values()]) {
    if (room.status === 'lobby') {
      let changed = false;
      for (let i = room.seats.length - 1; i >= 0; i--) {
        const s = room.seats[i];
        if (!s.bot && !s.ws && now - s.lastSeen > LOBBY_GRACE_MS) {
          if (i === 0) { closeRoom(room, 'โฮสต์หลุดการเชื่อมต่อ'); changed = false; break; }
          room.seats.splice(i, 1); changed = true;
        }
      }
      if (changed) broadcast(room);
    }
    if (rooms.has(room.code) && !humansOnline(room) && !room.spec.size && now - room.last > ROOM_IDLE_MS) { clearTimeout(room.timer); rooms.delete(room.code); }
  }
}, 1000);
const ping = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (e) {} } }, 25000);
server.listen(PORT, () => console.log('devil-games listening on :' + (server.address() && server.address().port)));
function shutdown() { clearInterval(tick); clearInterval(ping); wss.close(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); }
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
module.exports = { server, wss, rooms };

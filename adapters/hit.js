'use strict';
// อะแดปเตอร์ห้อง Hit & Stay: ผูกเอนจิน games/hit.js เข้ากับระบบห้องของเซิร์ฟเวอร์
const { createGame } = require('../games/hit.js');
const TURN_MS = +process.env.TURN_MS || 30000;      // เวลาต่อหนึ่งตาของคน
const OFFLINE_MS = +process.env.OFFLINE_MS || 3000; // คนที่หลุดจะเดินอัตโนมัติเร็วขึ้น
const BOT_MS = +process.env.BOT_MS || 900;
const NEXT_MS = +process.env.NEXT_MS || 8000;       // เปิดไพ่ค้างไว้ก่อนเริ่มรอบถัดไป

const meta = { id: 'hit', title: 'Hit & Stay', min: 2, max: 5, bots: true, opts: { level: { enum: [0, 1], def: 0 }, turn: { min: 10, max: 120, def: 30 }, counter: { enum: [0, 1], def: 1 }, auto: { enum: [0, 1], def: 0 }, chips: { min: 5, max: 200, def: 30 }, limitMin: { min: 4, max: 20, def: 8 }, limitMax: { min: 4, max: 20, def: 13 }, ante: { min: 1, max: 10, def: 1 }, anteEvery: { min: 0, max: 20, def: 4 } } };
const turnMs = room => (room.opts.turn && room.opts.turn !== 30 ? room.opts.turn * 1000 : TURN_MS);   // 30 = ค่าเริ่มต้น (ใช้ TURN_MS จาก env)
const humansOnline = room => room.seats.some(s => !s.bot && s.ws);

function start(room) {
  room.game = createGame(room.seats.map(s => s.name), room.seats.map(s => !!s.bot), { level: room.opts.level, chips: room.opts.chips, limitMin: room.opts.limitMin, limitMax: room.opts.limitMax, ante: room.opts.ante, anteEvery: room.opts.anteEvery });
  room.turnKey = ''; room.dl = 0; room.nextAt = 0; room.botAt = 0;
}
function view(room, you, now) {
  const g = room.game.view(you);
  g.total = turnMs(room); g.cfg = { counter: room.opts.counter !== 0, auto: room.opts.auto === 1 };
  g.left = room.dl ? Math.max(0, room.dl - now) : 0;
  g.nextLeft = room.nextAt ? Math.max(0, room.nextAt - now) : 0;
  return g;
}
function act(room, seat, m) {
  if (seat < 0 || !room.game) return false;
  const G = room.game;
  if (m.t === 'next') return seat === 0 && G.next();
  if (m.t !== 'act') return false;
  const a = m.a;
  if (a === 'pick') return G.pick(seat, +m.k);
  if (a === 'hit') return G.hit(seat);
  if (a === 'stay') return G.stay(seat);
  if (a === 'call' || a === 'fold') return G.bet(seat, a);
  if (a === 'raise') return G.bet(seat, 'raise', +m.to);
  return false;
}
// ขับเกม: บอทเดินเอง คนหมดเวลา/หลุดเดินอัตโนมัติ เปิดไพ่แล้วเริ่มรอบใหม่เอง
function tick(room, now) {
  const G = room.game, H = G.H;
  room.dl = 0;
  if (!humansOnline(room) || H.phase === 'over') { room.nextAt = 0; return { wake: null }; }
  if (H.phase === 'round') {
    if (!room.nextAt) room.nextAt = now + NEXT_MS;
    if (now >= room.nextAt) { room.nextAt = 0; if (G.next()) return { changed: true }; return { wake: null }; }
    return { wake: room.nextAt };
  }
  room.nextAt = 0;
  const key = H.round + '|' + H.phase + '|' + H.turn;
  if (room.turnKey !== key) { room.turnKey = key; room.turnStart = now; room.botAt = 0; }
  const w = G.waiting();
  const botW = w.filter(i => room.seats[i].bot);
  if (botW.length && H.phase !== 'pick') {
    if (!room.botAt) room.botAt = now + BOT_MS;
    if (now >= room.botAt) { room.botAt = 0; return G.auto(botW[0]) ? { changed: true } : { wake: now + BOT_MS }; }
    return { wake: room.botAt };
  }
  const humans = w.filter(i => !room.seats[i].bot);
  if (!humans.length) return { wake: null };
  const lim = i => room.turnStart + (room.seats[i].ws ? turnMs(room) : OFFLINE_MS);
  const at = Math.min(...humans.map(lim));
  room.dl = room.seats[humans[0]].ws ? room.turnStart + turnMs(room) : 0;
  if (now >= at - 50) {
    for (const i of G.waiting()) { const s = room.seats[i]; if (!s.bot && now >= lim(i) - 50) G.timeoutMove(i); }
    return { changed: true };
  }
  return { wake: at };
}
const over = room => !!room.game && room.game.H.phase === 'over';
module.exports = { meta, start, view, act, tick, over };

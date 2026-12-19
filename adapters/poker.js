'use strict';
// อะแดปเตอร์ห้อง Poker Memory (2-6 คน, เติมบอทได้) เล่นต่อกันหลายรอบสะสมคะแนน
const crypto = require('crypto');
const { createPoker, best7, cmpScore } = require('../games/poker.js');
const RESULT_MS = +process.env.POKER_RESULT_MS || 30000; // โชว์ผลก่อนแจกรอบถัดไปเอง
const meta = {
  id: 'poker', title: 'Poker Memory', min: 2, max: 6, bots: true,
  opts: { secs: { min: 5, max: 120, def: 30 }, pick: { min: 10, max: 120, def: 30 }, level: { enum: [0, 1], def: 0 }, target: { min: 1, max: 20, def: 5 } },
};
const humansOnline = room => room.seats.some(s => !s.bot && s.ws);

function start(room) { room.game = createPoker(room.seats.length, { secs: room.opts.secs, pick: room.opts.pick, target: room.opts.target }); room.game.deal(Date.now()); room.nextAt = 0; }
function view(room, you, now) {
  const g = room.game.view(you, now);
  g.nextLeft = room.nextAt ? Math.max(0, room.nextAt - now) : 0;
  g.seatBots = room.seats.map(s => !!s.bot);
  return g;
}
function act(room, seat, m) {
  const P = room.game; if (!P || seat < 0) return false;
  const now = Date.now();
  if (m.t === 'next') { if (seat !== 0 || P.S.phase !== 'result' || P.S.matchOver) return false; room.nextAt = 0; P.deal(now); return true; }
  if (m.t !== 'act') return false;
  if (m.a === 'ready') return P.ready(seat, now);
  if (m.a === 'confirm') return P.confirm(seat, +m.i, +m.j);
  return false;
}
// บอท: ง่าย = สุ่ม 2 ใบ, ยาก = ครึ่งหนึ่งเลือกคู่ที่ดีที่สุดพอดี ที่เหลือเลือกคู่ที่ดีรองลงมา
function botPick(P, level) {
  const { mem, com } = P.S;
  if (!level) { const a = crypto.randomInt(16); let b; do b = crypto.randomInt(16); while (b === a); return [a, b]; }
  const all = [];
  for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) all.push({ i, j, h: best7(com.concat([mem[i], mem[j]])) });
  all.sort((x, y) => cmpScore(y.h.score, x.h.score));
  const k = crypto.randomInt(2) ? 0 : crypto.randomInt(Math.min(40, all.length));
  return [all[k].i, all[k].j];
}
function tick(room, now) {
  const P = room.game, S = P.S;
  if (!humansOnline(room)) return { wake: null };
  const isHuman = i => !room.seats[i].bot;
  if (S.phase === 'mem') {
    const waiting = room.seats.map((s, i) => i).filter(i => isHuman(i) && room.seats[i].ws && !S.ready[i]);
    if (now >= S.end || !waiting.length) {
      P.toPick(now);
      room.seats.forEach((s, i) => { if (s.bot) { const p = botPick(P, room.opts.level); P.confirm(i, p[0], p[1]); } });
      return { changed: true };
    }
    return { wake: S.end };
  }
  if (S.phase === 'pick') {
    const waiting = room.seats.map((s, i) => i).filter(i => !S.picks[i] && (room.seats[i].bot || room.seats[i].ws));
    if (now >= S.end || !waiting.length) { P.finish(); room.nextAt = 0; return { changed: true }; }
    return { wake: S.end };
  }
  if (S.phase === 'result') {
    if (S.matchOver) return { wake: null };
    if (!room.nextAt) room.nextAt = now + RESULT_MS;
    if (now >= room.nextAt) { room.nextAt = 0; P.deal(now); return { changed: true }; }
    return { wake: room.nextAt };
  }
  return { wake: null };
}
const over = room => !!room.game && room.game.S.phase === 'result';
module.exports = { meta, start, view, act, tick, over };

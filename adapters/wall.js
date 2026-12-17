'use strict';
// อะแดปเตอร์ห้องเกมกำแพง (2-4 คน, เติมบอทได้)
const { createGame } = require('../games/wall.js');
const SKIP_AFTER_MS = +process.env.SKIP_AFTER_MS || 60000; // ตาค้างนานเท่านี้ โฮสต์ข้ามได้
const BOT_MS = +process.env.WALL_BOT_MS || 800;

const meta = { id: 'wall', title: 'เกมกำแพง', min: 2, max: 4, bots: true, opts: { K: { enum: [2, 3, 4], def: 2 }, level: { enum: [0, 1, 2], def: 1 } } };
const humansOnline = room => room.seats.some(s => !s.bot && s.ws);

function start(room) {
  room.game = createGame(); room.game.init(room.seats.length, room.opts.K);
  room.lastMove = Date.now(); room.botAt = 0;
}
function view(room, you, now) {
  const G = room.game;
  return { game: G.ser(), stuck: !G.S.over && !room.seats[G.curP()].bot && now - room.lastMove >= SKIP_AFTER_MS };
}
function act(room, seat, m) {
  const G = room.game; if (!G || seat < 0 || G.S.over) return false;
  if (m.t === 'act') {
    if (G.curP() !== seat) return false;
    if (G.apply(m.a)) { room.lastMove = Date.now(); return true; }
    return false;
  }
  if (m.t === 'skip') {
    if (seat !== 0 || G.S.phase !== 'pick') return false;
    const cur = room.seats[G.curP()];
    if (!cur || cur === room.seats[0] || cur.bot) return false;
    if (cur.ws && Date.now() - room.lastMove < SKIP_AFTER_MS) return false;
    if (G.skip()) { room.lastMove = Date.now(); return true; }
  }
  return false;
}
function tick(room, now) {
  const G = room.game;
  if (G.S.over || !humansOnline(room)) return { wake: null };
  const cur = room.seats[G.curP()];
  if (cur.bot) {
    if (!room.botAt) room.botAt = now + BOT_MS;
    if (now >= room.botAt) { room.botAt = 0; G.botMove(room.opts.level); room.lastMove = now; return { changed: true }; }
    return { wake: room.botAt };
  }
  room.botAt = 0;
  const stuckAt = room.lastMove + SKIP_AFTER_MS;
  return now < stuckAt ? { wake: stuckAt } : { wake: null };
}
const over = room => !!room.game && room.game.S.over;
module.exports = { meta, start, view, act, tick, over };

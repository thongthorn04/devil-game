'use strict';
// อะแดปเตอร์ห้อง Soul Link (2 คน) เวลาเดินเป็นของเซิร์ฟเวอร์
const { createLink } = require('../games/link.js');
const meta = {
  id: 'link', title: 'Soul Link', min: 2, max: 2, bots: false,
  opts: { size: { min: 5, max: 20, def: 15 }, pairs: { min: 1, max: 26, def: 13 }, place: { min: 10, max: 600, def: 120 }, verify: { min: 30, max: 900, def: 300 }, minPath: { min: 2, max: 30, def: 6 } },
};
function start(room) {
  room.opts.pairs = Math.min(room.opts.pairs, Math.floor(room.opts.size * room.opts.size / 4)); // ต้องมีช่องพอสำหรับทุกคู่
  room.game = createLink(room.opts, Date.now());
}
const view = (room, you, now) => room.game.view(you, now);
function act(room, seat, m) {
  const G = room.game; if (!G || seat < 0 || m.t !== 'act') return false;
  const now = Date.now();
  switch (m.a) {
    case 'place': return G.place(seat, m.r, m.c, now);
    case 'challenge': return G.challenge(seat, now);
    case 'paths': return G.submit(seat, m.paths, m.prov);
    case 'giveup': return G.giveUp(seat);
    default: return false;
  }
}
function tick(room, now) {
  const G = room.game;
  if (G.S.phase === 'over') return { wake: null };
  if (G.timeout(now)) return { changed: true };
  return { wake: G.S.end };
}
const over = room => !!room.game && room.game.S.phase === 'over';
module.exports = { meta, start, view, act, tick, over };

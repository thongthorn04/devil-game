'use strict';
// อะแดปเตอร์ห้องเกมไล่สี (ชื่อชั่วคราว): 2 คน เติมบอทได้ เซิร์ฟเวอร์ถือเหรียญลับของทั้งสองฝั่ง
const { createGame } = require('../games/gradient.js');
const BOT_MS = +process.env.GRAD_BOT_MS || 900;
const REVEAL_MS = +process.env.GRAD_REVEAL_MS || 15000;   // ผลรอบ: ไปต่อเองถ้ามีคนไม่กดต่อ
const END_MS = +process.env.GRAD_END_MS || 30000;          // จบเกมย่อย: เริ่มเกมถัดไปเองเมื่อครบเวลานี้

const meta = { id: 'grad', title: 'ไล่สี', min: 2, max: 2, bots: true, opts: { level: { enum: [0, 1], def: 1 }, tset: { min: 5, max: 600, def: 180 }, tpick: { min: 5, max: 300, def: 120 } } };
const humansOnline = room => room.seats.some(s => !s.bot && s.ws);

function start(room) {
  room.game = createGame(); room.game.init(); room.botAt = 0; room.advKey = ''; room.advAt = 0; room.dlKey = ''; room.dl = 0;
}
// เวลา: วางเหรียญ (ทั้งช่วง) และเลือกแก้ว (ต่อตา) เริ่มนับใหม่เมื่อเปลี่ยนช่วง/ตา
const limitMs = room => 1000 * (room.game.S.phase === 'setup' ? (+room.opts.tset || 180) : (+room.opts.tpick || 120));
function deadline(room, now) {
  const G = room.game, S = G.S, p = G.turnP();
  const key = S.phase === 'setup' ? 'setup|' + S.game : S.phase === 'play' ? 'play|' + S.game + '|' + S.round + '|' + p : '';
  if (!key) { room.dlKey = ''; room.dl = 0; return 0; }
  if (room.dlKey !== key) { room.dlKey = key; room.dl = now + limitMs(room); }
  return room.dl;
}
function view(room, you, now) {
  const G = room.game, dl = deadline(room, now);
  const left = dl ? Math.max(0, dl - now) : null;
  if (you === 0 || you === 1) return Object.assign(G.view(you), { left });
  const v = G.view(0); v.left = left;   // ผู้ชม: ไม่เห็นเหรียญของใคร
  v.you = -1; v.cups = null; v.myPick = null; v.used = Array(7).fill(false);
  return v;
}
function act(room, seat, m) {
  const G = room.game; if (!G || (seat !== 0 && seat !== 1)) return false;
  if (m.t !== 'act') return false;
  if (m.op === 'set') return Array.isArray(m.v) && G.submit(seat, m.v.map(Number));
  if (m.op === 'pick') return G.choose(seat, +m.k);
  if (m.op === 'ack') return G.ackNext(seat);
  return false;
}
function tick(room, now) {
  const G = room.game, S = G.S;
  if (S.phase === 'matchEnd' || !humansOnline(room)) return { wake: null };
  const dl = deadline(room, now);
  if (dl && now >= dl) { room.dl = 0; room.dlKey = ''; G.timeout(); return { changed: true }; }
  const lvl = room.opts.level === 0 ? 0 : 1; let doIt = null;
  for (let i = 0; i < 2 && !doIt; i++) {
    if (!room.seats[i].bot) continue;
    if (S.phase === 'setup' && !S.ready[i]) doIt = () => G.submit(i, G.botSetup(lvl));
    else if (S.phase === 'play' && G.turnP() === i) doIt = () => G.choose(i, G.botPick(i, lvl));
    else if ((S.phase === 'reveal' || S.phase === 'gameEnd') && !S.ack[i]) doIt = () => G.ackNext(i);
  }
  const wakes = dl ? [dl] : [];
  if (doIt) {
    if (!room.botAt) room.botAt = now + BOT_MS;
    if (now >= room.botAt) { room.botAt = 0; doIt(); return { changed: true }; }
    wakes.push(room.botAt);
  } else room.botAt = 0;
  if (S.phase === 'reveal' || S.phase === 'gameEnd') {
    const key = S.game + '|' + S.round + '|' + S.phase;
    if (room.advKey !== key) { room.advKey = key; room.advAt = now + (S.phase === 'reveal' ? REVEAL_MS : END_MS); }
    if (now >= room.advAt) { room.advKey = ''; G.forceAck(); return { changed: true }; }
    wakes.push(room.advAt);
  } else room.advKey = '';
  return { wake: wakes.length ? Math.min(...wakes) : null };
}
const over = room => !!room.game && room.game.S.phase === 'matchEnd';
module.exports = { meta, start, view, act, tick, over };

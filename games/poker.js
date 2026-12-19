'use strict';
// Poker Memory (ออนไลน์): ทุกคนเห็นไพ่ 16 ใบชุดเดียวกัน จำตำแหน่ง แล้วเลือกไพ่คว่ำ 2 ใบ
// ต่อกับไพ่กลาง 5 ใบ ใครได้มือโป๊กเกอร์ดีที่สุดชนะรอบนั้น
// ไพ่ที่คว่ำ "ไม่ถูกส่งให้ไคลเอนต์" ในช่วงเลือก (ดูใน view) จึงโกงด้วยการแอบอ่าน WebSocket ไม่ได้

const crypto = require('crypto');

function newDeck() {
  const d = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s });
  for (let i = d.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); const x = d[i]; d[i] = d[j]; d[j] = x; }
  return d;
}
// คะแนนมือ 5 ใบ: [หมวด, ตัวตัดสิน...]  หมวด 0 ไพ่สูง ... 8 สเตรทฟลัช
function eval5(cs) {
  const rs = cs.map(c => c.r).sort((a, b) => b - a);
  const flush = cs.every(c => c.s === cs[0].s);
  const cnt = {}; rs.forEach(r => { cnt[r] = (cnt[r] || 0) + 1; });
  const groups = Object.keys(cnt).map(k => ({ r: +k, n: cnt[k] })).sort((a, b) => b.n - a.n || b.r - a.r);
  let straight = false, high = rs[0];
  if (groups.length === 5) {
    if (rs[0] - rs[4] === 4) straight = true;
    else if (rs[0] === 14 && rs[1] === 5 && rs[4] === 2) { straight = true; high = 5; }
  }
  const tb = groups.map(g => g.r);
  if (straight && flush) return [8, high];
  if (groups[0].n === 4) return [7].concat(tb);
  if (groups[0].n === 3 && groups[1].n === 2) return [6].concat(tb);
  if (flush) return [5].concat(tb);
  if (straight) return [4, high];
  if (groups[0].n === 3) return [3].concat(tb);
  if (groups[0].n === 2 && groups[1].n === 2) return [2].concat(tb);
  if (groups[0].n === 2) return [1].concat(tb);
  return [0].concat(tb);
}
function cmpScore(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; }
  return 0;
}
function best7(cs) {
  let best = null;
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const five = cs.filter((_, k) => k !== i && k !== j);
    const sc = eval5(five);
    if (!best || cmpScore(sc, best.score) > 0) best = { score: sc, cards: five };
  }
  return best;
}
function bestPossible(mem, com) {
  let best = null;
  for (let i = 0; i < mem.length; i++) for (let j = i + 1; j < mem.length; j++) {
    const h = best7(com.concat([mem[i], mem[j]]));
    if (!best || cmpScore(h.score, best.score) > 0) best = { score: h.score, cards: h.cards, i, j };
  }
  return best;
}

function createPoker(n, opt) {
  opt = opt || {};
  const S = {
    n, phase: 'idle', round: 0, mem: [], com: [], picks: Array(n).fill(null), ready: Array(n).fill(false),
    scores: Array(n).fill(0), res: null, target: Math.max(1, Math.min(20, +opt.target || 5)), matchOver: false, matchWinners: [], memMs: (opt.secs || 30) * 1000, pickMs: (opt.pick || 30) * 1000, end: 0,
  };
  function deal(now) {
    const d = newDeck();
    S.round++; S.mem = d.slice(0, 16); S.com = d.slice(16, 21);
    S.picks = Array(n).fill(null); S.ready = Array(n).fill(false); S.res = null;
    S.phase = 'mem'; S.end = now + S.memMs;
  }
  function toPick(now) { if (S.phase !== 'mem') return false; S.phase = 'pick'; S.end = now + S.pickMs; return true; }
  function ready(seat, now) {
    if (S.phase !== 'mem' || !(seat >= 0 && seat < n)) return false;
    S.ready[seat] = true; return true;
  }
  const validPick = (i, j) => Number.isInteger(i) && Number.isInteger(j) && i !== j && i >= 0 && j >= 0 && i < 16 && j < 16;
  function confirm(seat, i, j) {
    if (S.phase !== 'pick' || !(seat >= 0 && seat < n) || S.picks[seat] || !validPick(i, j)) return false;
    S.picks[seat] = [Math.min(i, j), Math.max(i, j)]; return true;
  }
  function finish() {
    if (S.phase !== 'pick') return false;
    const best = bestPossible(S.mem, S.com);
    const players = [];
    for (let s = 0; s < n; s++) {
      const p = S.picks[s];
      players.push({ seat: s, picks: p, hand: p ? best7(S.com.concat([S.mem[p[0]], S.mem[p[1]]])) : null });
    }
    let top = null;
    for (const p of players) if (p.hand && (!top || cmpScore(p.hand.score, top) > 0)) top = p.hand.score;
    const winners = top ? players.filter(p => p.hand && cmpScore(p.hand.score, top) === 0).map(p => p.seat) : [];
    winners.forEach(w => { S.scores[w]++; });
    const top2 = Math.max.apply(null, S.scores);
    if (top2 >= S.target) { S.matchOver = true; S.matchWinners = S.scores.map((v, i) => v === top2 ? i : -1).filter(i => i >= 0); }
    S.res = { players, best, winners }; S.phase = 'result'; return true;
  }
  // มุมมองรายคน: ไพ่คว่ำเปิดเผยเฉพาะช่วงจำ (ทุกคนเห็นเหมือนกัน) และตอนสรุปผล
  function view(me, now) {
    const v = {
      phase: S.phase, round: S.round, n, scores: S.scores.slice(), left: S.phase === 'mem' || S.phase === 'pick' ? Math.max(0, S.end - now) : 0,
      total: S.phase === 'mem' ? S.memMs : S.phase === 'pick' ? S.pickMs : 0,
      mem: S.phase === 'mem' || S.phase === 'result' ? S.mem : null,
      com: S.phase === 'pick' || S.phase === 'result' ? S.com : null,
      target: S.target, matchOver: S.matchOver, matchWinners: S.matchWinners.slice(), conf: S.picks.map(p => !!p), ready: S.ready.slice(),
      mine: me >= 0 && S.picks[me] ? S.picks[me] : null, res: null,
    };
    if (S.phase === 'result') v.res = S.res;
    return v;
  }
  return { S, deal, toPick, ready, confirm, finish, view };
}

module.exports = { createPoker, eval5, best7, bestPossible, cmpScore, newDeck };

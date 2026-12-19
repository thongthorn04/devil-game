'use strict';
// ตรรกะเกม Hit & Stay (ทำงานฝั่งเซิร์ฟเวอร์เท่านั้น) — ผู้เล่น 2–5 คน คนหรือคอมพิวเตอร์
const VALS = [-1, 1, 2, 3, 4, 5, 6, 7];
const copies = v => (v === -1 ? 7 : 8 - v);
const sum = a => a.reduce((x, y) => x + y, 0);

function createGame(names, bots, opt) {
  opt = opt || {};
  const NS = names.length, LVL = opt.level === 1 ? 1 : 0;
  const ci = (v, lo, hi, d) => { v = Math.floor(+v); return v >= lo && v <= hi ? v : d; };
  const START = ci(opt.chips, 5, 200, 30), ANTE0 = ci(opt.ante, 1, 10, 1), ANTE_EVERY = ci(opt.anteEvery, 0, 20, 4);
  let LMIN = ci(opt.limitMin, 4, 20, 8), LMAX = ci(opt.limitMax, 4, 20, 13);
  if (LMIN > LMAX) { const t = LMIN; LMIN = LMAX; LMAX = t; }
  const rnd = opt.rand || Math.random;
  const H = {
    deck: [], seats: names.map((n, i) => ({ name: n, bot: !!bots[i], c: [], stay: false, bust: false, chips: START, out: false, played: false, folded: false, paid: 0, pickedDone: false })),
    limit: 8, leader: -1, turn: 0, phase: 'pick', pot: 0, round: 0, ante: 1, result: null, over: false, bet: null, winner: -1,
  };
  const tot = s => sum(s.c);
  const alive = s => s.played && !s.folded;                 // เกินเป้าไม่ได้ตกรอบทันที: เจ้าตัวรู้คนเดียว จะบลัฟต่อหรือหมอบก็ได้
  const active = s => s.played && !s.stay && !s.folded;
  const canBet = s => alive(s) && s.chips > 0;
  function newDeck() {
    const d = []; VALS.forEach(v => { for (let k = 0; k < copies(v); k++) d.push(v); });
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }
  function nextIn(from, fn) { for (let k = 1; k <= NS; k++) { const i = (from + k) % NS; if (fn(H.seats[i], i)) return i; } return -1; }

  function newRound() {
    H.seats.forEach(s => { if (s.chips <= 0) s.out = true; });
    H.round++; H.ante = ANTE0 + (ANTE_EVERY ? Math.floor((H.round - 1) / ANTE_EVERY) : 0); H.limit = LMIN + Math.floor(rnd() * (LMAX - LMIN + 1));
    H.deck = newDeck(); H.result = null; H.phase = 'pick'; H.bet = null;
    H.leader = nextIn(H.leader < 0 ? NS - 1 : H.leader, s => !s.out);
    H.seats.forEach(s => {
      s.c = []; s.stay = false; s.bust = false; s.folded = false; s.paid = 0; s.pickedDone = false; s.played = !s.out;
      if (!s.out) { const a = Math.min(H.ante, s.chips); s.chips -= a; H.pot += a; for (let k = 0; k < 3; k++) s.c.push(H.deck.pop()); }
    });
    H.turn = H.leader;
    H.seats.forEach((s, i) => { if (s.bot && s.played) botPick(i); });
  }
  function botPick(i) {
    const s = H.seats[i]; let k = 0;
    if (LVL === 0) k = Math.floor(rnd() * 3); else for (let q = 1; q < 3; q++) if (s.c[q] < s.c[k]) k = q;
    pick(i, k);
  }
  function pick(i, k) {
    const s = H.seats[i];
    if (H.phase !== 'pick' || !s || !s.played || s.pickedDone || !(k >= 0 && k <= 2) || k !== (k | 0)) return false;
    const v = s.c.splice(k, 1)[0]; s.c.push(v); s.pickedDone = true;
    if (H.seats.every(q => !q.played || q.pickedDone)) {
      H.turn = H.leader; startBetting('bet1');
    }
    return true;
  }
  function settle() {
    if (H.phase !== 'play') return;
    if (H.seats.filter(alive).length <= 1) return resolve();
    if (!H.seats.some(active)) return startBetting('bet2');
    if (!active(H.seats[H.turn])) H.turn = nextIn(H.turn, active);
  }
  function startBetting(ph) {
    if (H.seats.filter(alive).length <= 1) return resolve();
    const order = [];
    for (let k = 0; k < NS; k++) { const i = (H.leader + k) % NS; if (canBet(H.seats[i])) order.push(i); }
    H.seats.forEach(s => { s.paid = 0; });
    if (order.length < 2) return afterBetting(ph);
    H.phase = ph; H.bet = { level: 0, raises: 0, minRaise: 1, pend: order }; H.turn = order[0];
  }
  function afterBetting(ph) {
    if (H.seats.filter(alive).length <= 1) return resolve();
    if (ph === 'bet1') { H.phase = 'play'; H.turn = H.leader; if (!active(H.seats[H.turn])) H.turn = nextIn(H.turn, active); settle(); }
    else resolve();
  }
  const owe = i => H.bet.level - H.seats[i].paid;
  const capTo = i => { let m = 0; H.seats.forEach((q, j) => { if (j !== i && canBet(q)) m = Math.max(m, q.paid + q.chips); }); return Math.min(H.seats[i].paid + H.seats[i].chips, m); };
  const minTo = () => H.bet.level + H.bet.minRaise;
  function bet(i, a, amt) {
    if ((H.phase !== 'bet1' && H.phase !== 'bet2') || H.turn !== i) return false;
    const s = H.seats[i], o = owe(i), B = H.bet, ph = H.phase;
    if (a === 'call') { const p = Math.min(o, s.chips); s.chips -= p; s.paid += p; H.pot += p; B.pend = B.pend.filter(x => x !== i); }
    else if (a === 'raise') {
      const to = Math.floor(+amt), cap = capTo(i);
      if (!(to > B.level) || to > cap || s.chips <= o) return false;
      if (to - B.level < B.minRaise && to !== s.paid + s.chips) return false;
      const p2 = to - s.paid; s.chips -= p2; s.paid += p2; H.pot += p2; B.minRaise = Math.max(B.minRaise, to - B.level); B.level = to; B.raises++;
      B.pend = []; for (let k = 1; k < NS; k++) { const j = (i + k) % NS; if (canBet(H.seats[j])) B.pend.push(j); }
    } else if (a === 'fold') { if (o <= 0) return false; s.folded = true; B.pend = B.pend.filter(x => x !== i); }
    else return false;
    if (H.seats.filter(alive).length <= 1) { resolve(); return true; }
    B.pend = B.pend.filter(x => canBet(H.seats[x]));
    if (!B.pend.length) { afterBetting(ph); return true; }
    H.turn = B.pend[0]; return true;
  }
  function resolve() {
    H.phase = 'round';
    const al = H.seats.filter(alive);
    const c = al.length === 1 ? al : al.filter(s => tot(s) <= H.limit);   // เหลือคนเดียว ชนะเลย / ตอนเปิดไพ่ แต้มที่เกินเป้าแพ้
    let best = -99; const w = [];
    c.forEach(s => { if (tot(s) > best) best = tot(s); });
    c.forEach(s => { if (tot(s) === best) w.push(s); });
    // แต้มเท่ากัน: คนที่ถือไพ่จำนวนมากกว่าชนะ ถ้าจำนวนไพ่เท่ากันอีกถึงจะแบ่งกัน
    const maxN = w.length ? Math.max.apply(null, w.map(s => s.c.length)) : 0, byCards = w.some(s => s.c.length < maxN);
    for (let k = w.length - 1; k >= 0; k--) if (w[k].c.length < maxN) w.splice(k, 1);
    const share = w.length ? Math.floor(H.pot / w.length) : 0; let paid = 0;
    w.forEach(s => { s.chips += share; paid += share; });
    H.result = { winners: w.map(s => H.seats.indexOf(s)), share, carry: H.pot - paid, best, byCards, all: H.seats.map(s => (alive(s) ? tot(s) : null)) };
    H.pot -= paid;
    const rich = H.seats.map((s, i) => [s.chips, i]).filter(x => x[0] > 0);
    if (rich.length <= 1) { H.over = true; H.phase = 'over'; H.winner = rich.length ? rich[0][1] : -1; }
  }
  function hit(i) {
    if (H.phase !== 'play' || H.turn !== i || !active(H.seats[i])) return false;
    if (!H.deck.length) return stay(i);
    H.seats[i].c.push(H.deck.pop()); advance(); return true;
  }
  function stay(i) {
    if (H.phase !== 'play' || H.turn !== i || !active(H.seats[i])) return false;
    H.seats[i].stay = true; advance(); return true;
  }
  function advance() { const n = nextIn(H.turn, active); if (n >= 0) H.turn = n; settle(); }
  function next() { if (H.phase !== 'round') return false; newRound(); return true; }

  // ---- computer players (ไม่แอบดูไพ่คว่ำของคนอื่น) ----
  function unseen(i) {
    const c = {}; VALS.forEach(v => { c[v] = copies(v); });
    H.seats[i].c.forEach(v => { c[v]--; });
    H.seats.forEach((o, j) => { if (j !== i) o.c.forEach((v, k) => { if (k >= 2) c[v]--; }); });
    let n = 0, E = 0; VALS.forEach(v => { if (c[v] < 0) c[v] = 0; n += c[v]; E += v * c[v]; });
    return { c, n, E: n ? E / n : 2 };
  }
  function decide(i) {
    const s = H.seats[i], T = tot(s), L = H.limit, { c, n, E } = unseen(i);
    if (T >= L) return 'stay';
    if (LVL === 0) { let h = T < L * 0.7; if (rnd() < 0.15) h = !h; return h ? 'hit' : 'stay'; }
    let bust = 0; VALS.forEach(v => { if (T + v > L) bust += c[v] / n; });
    let B = -99; H.seats.forEach((o, j) => { if (j !== i && alive(o)) { const est = sum(o.c.slice(2)) + 2 * E; if (est > B) B = est; } });
    if (B === -99) return 'stay';
    if (T <= L * 0.45) return 'hit';
    if (T >= B) return bust < 0.12 ? 'hit' : 'stay';
    return bust < 0.5 ? 'hit' : 'stay';
  }
  function decideBet(i) {
    const s = H.seats[i], T = tot(s), L = H.limit, o = owe(i), { E } = unseen(i);
    let B = -99; H.seats.forEach((q, j) => { if (j !== i && alive(q)) { const est = sum(q.c.slice(2)) + 2 * E; if (est > B) B = est; } });
    const cap = capTo(i), can = s.chips > o && cap > H.bet.level;
    if (T > L) {   // แต้มเกินเป้าแล้ว: ส่วนใหญ่หมอบ นานๆ ทีบลัฟ
      if (o === 0) return can && LVL === 1 && rnd() < 0.15 ? { a: 'raise', to: Math.min(cap, H.bet.level + Math.max(H.bet.minRaise, Math.round(H.pot * 0.4))) } : { a: 'call' };
      return rnd() < (LVL === 1 ? 0.15 : 0.3) ? { a: 'call' } : { a: 'fold' };
    }
    const rz = size => ({ a: 'raise', to: Math.min(cap, H.bet.level + Math.max(H.bet.minRaise, size)) });
    if (LVL === 0) { if (can && T >= L * 0.8 && rnd() < 0.3) return rz(1 + Math.floor(rnd() * 2)); if (o >= 3 && T < L * 0.5 && rnd() < 0.5) return { a: 'fold' }; return { a: 'call' }; }
    const m = T - B;
    if (can && m >= 1 && T >= L * 0.7) return rz(Math.round(H.pot * (0.3 + 0.1 * Math.min(4, m))));
    if (can && m < -3 && rnd() < 0.08) return rz(Math.round(H.pot * 0.5));
    if (o === 0) return { a: 'call' };
    if (m >= -2 && o <= Math.max(2, H.pot * 0.6)) return { a: 'call' };
    if (m >= 1) return { a: 'call' };
    return { a: 'fold' };
  }
  // ให้ผู้เล่นคนที่ i (คนหรือคอม) เดินตามค่าเริ่มต้น/บอท
  function auto(i) {
    if (H.phase === 'pick') return pick(i, Math.floor(rnd() * 3));
    if (H.turn !== i) return false;
    if (H.phase === 'play') return decide(i) === 'hit' ? hit(i) : stay(i);
    if (H.phase === 'bet1' || H.phase === 'bet2') { const d = decideBet(i); return bet(i, d.a, d.to) || bet(i, 'call'); }
    return false;
  }
  // ค่าเริ่มต้นเมื่อผู้เล่นคนหมดเวลา/หลุด: ไม่เสี่ยง
  function timeoutMove(i) {
    if (H.phase === 'pick') return pick(i, Math.floor(rnd() * 3));
    if (H.turn !== i) return false;
    if (H.phase === 'play') return stay(i);
    if (H.phase === 'bet1' || H.phase === 'bet2') return owe(i) > 0 ? bet(i, 'fold') : bet(i, 'call');
    return false;
  }
  // ผู้เล่นที่ต้องลงมือตอนนี้ (สำหรับ pick คือทุกคนที่ยังไม่เลือก)
  function waiting() {
    if (H.phase === 'pick') return H.seats.map((s, i) => (s.played && !s.pickedDone ? i : -1)).filter(i => i >= 0);
    if (H.phase === 'play' || H.phase === 'bet1' || H.phase === 'bet2') return [H.turn];
    return [];
  }
  // มุมมองของผู้เล่น i (ไพ่คว่ำของคนอื่นไม่ถูกส่ง)
  function view(me) {
    const reveal = H.phase === 'round' || H.phase === 'over';
    const seats = H.seats.map((s, j) => {
      const mine = j === me, shown = reveal && alive(s);   // คนที่ Fold ไม่ต้องเปิดไพ่
      const cards = s.c.map((v, k) => {
        const open = H.phase !== 'pick' && k >= 2 && s.pickedDone;
        const show = mine || shown || open;
        return { v: show ? v : null, open };
      });
      const vis = sum(s.c.filter((v, k) => H.phase !== 'pick' && k >= 2));
      return { name: s.name, bot: s.bot, chips: s.chips, paid: s.paid, stay: s.stay, bust: shown && tot(s) > H.limit, folded: s.folded, out: s.out, played: s.played, picked: s.pickedDone, cards, vis, total: mine || shown ? tot(s) : null };
    });
    const v = { phase: H.phase, round: H.round, limit: H.limit, pot: H.pot, ante: H.ante, leader: H.leader, turn: H.turn, seats, result: H.result, winner: H.winner, bet: null };
    if (H.bet && (H.phase === 'bet1' || H.phase === 'bet2') && me >= 0) {
      const canR = H.turn === me && H.seats[me].chips > owe(me) && capTo(me) > H.bet.level;
      v.bet = { level: H.bet.level, owe: H.turn === me ? owe(me) : 0, min: canR ? Math.min(minTo(), capTo(me)) : 0, max: canR ? capTo(me) : 0 };
    }
    return v;
  }
  newRound();
  return { H, pick, hit, stay, bet, next, auto, timeoutMove, waiting, view, decide, decideBet };
}
module.exports = { createGame };

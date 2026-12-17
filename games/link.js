'use strict';
// Soul Link (ออนไลน์ 2 คน) ตรรกะฝั่งเซิร์ฟเวอร์ ตามกติกาเดียวกับหน้าเว็บ
// - สลับกันวางจุดตามลำดับ A A B B ... (คนแรกวาง 1 จุด จากนั้นวางตาละ 2 จุด ช่วงท้ายวาง 1)
// - ก่อนวางในตาตัวเอง "ท้าทาย" ได้ ผู้ถูกท้าทายต้องลากเส้นเชื่อมทุกคู่ (ไม่ชน ไม่ตัด ยาวอย่างน้อย minPath ช่อง)
// - เซิร์ฟเวอร์ตรวจเส้นที่ผู้พิสูจน์ส่งมาทั้งชุด ถ้าถูกต้องครบจึงตัดสินให้ผู้พิสูจน์ชนะ

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function createLink(opt, now) {
  opt = opt || {};
  const N = opt.size, pairs = opt.pairs;
  const minPath = Math.max(2, opt.minPath || 6);
  const LETTERS = ALPHA.slice(0, pairs), SEQ = [];
  LETTERS.forEach(l => { SEQ.push(l, l); });
  const TOTAL = SEQ.length;
  const S = {
    N, pairs, minPath, placeMs: opt.place * 1000, verifyMs: opt.verify * 1000, LETTERS, TOTAL,
    pts: [], turn: 0, cur: 0, phase: 'place', turnPlaced: 0, quota: 1, challenger: null, verifier: null,
    paths: {}, prov: null, winner: null, reason: null, log: [], end: 0,
  };
  const cellAt = new Map();               // idx -> letter
  const idx = (r, c) => r * N + c;
  const inb = (r, c) => Number.isInteger(r) && Number.isInteger(c) && r >= 0 && c >= 0 && r < N && c < N;
  const addLog = (k, a) => { S.log.unshift({ k, a: a || {} }); if (S.log.length > 60) S.log.pop(); };

  function startTurn(now) {
    S.phase = 'place'; S.turnPlaced = 0;
    S.quota = S.turn === 0 ? 1 : (2 * S.turn < TOTAL ? 2 : 1);
    S.cur = S.turn % 2; S.end = now + S.placeMs;
  }
  function startChallenge(now) {
    S.challenger = S.cur; S.verifier = 1 - S.cur; S.phase = 'verify';
    S.paths = {}; S.prov = null;
    addLog('lChallenge', { a: S.challenger, b: S.verifier });
    S.end = now + S.verifyMs;
  }
  function endGame(w, k, a) { S.phase = 'over'; S.winner = w; S.reason = { k, a }; S.end = 0; }
  const pending = () => (S.pts.length % 2 === 1 ? SEQ[S.pts.length] : null);

  function place(seat, r, c, now) {
    if (S.phase !== 'place' || seat !== S.cur || !inb(r, c) || cellAt.has(idx(r, c))) return false;
    const L = SEQ[S.pts.length];
    S.pts.push({ L, r, c }); cellAt.set(idx(r, c), L); S.turnPlaced++;
    S._placed = (S._placed || []).concat(L + ' (' + colName(c) + (r + 1) + ')');
    if (S.turnPlaced >= S.quota) {
      addLog('lPlaced', { p: S.cur, ls: S._placed.join(' + ') }); S._placed = [];
      S.turn++;
      if (S.pts.length >= TOTAL) { S.cur = S.turn % 2; addLog('lFull', { p: S.cur, t: TOTAL }); startChallenge(now); }
      else startTurn(now);
    }
    return true;
  }
  function colName(c) { let n = ''; c++; while (c > 0) { const m = (c - 1) % 26; n = String.fromCharCode(65 + m) + n; c = Math.floor((c - 1) / 26); } return n; }
  function challenge(seat, now) {
    if (S.phase !== 'place' || seat !== S.cur || S.turnPlaced !== 0 || !S.pts.length) return false;
    startChallenge(now); return true;
  }

  // ---- ตรวจเส้นของผู้พิสูจน์ ----
  // paths: { A:[idx,...], ... } ; prov: {r,c} | null (จุดที่ผู้พิสูจน์วางคู่ที่ขาด)
  function sanitize(paths, prov) {
    const out = {};
    if (paths && typeof paths === 'object') {
      for (const L of Object.keys(paths)) {
        if (!LETTERS.includes(L) || !Array.isArray(paths[L]) || paths[L].length > N * N) continue;
        const p = [];
        for (const k of paths[L]) { if (!Number.isInteger(k) || k < 0 || k >= N * N) { p.length = 0; break; } p.push([(k / N) | 0, k % N]); }
        if (p.length) out[L] = p;
      }
    }
    let pv = null;
    const pl = pending();
    if (pl && prov && inb(prov.r, prov.c) && !cellAt.has(idx(prov.r, prov.c))) pv = { L: pl, r: prov.r, c: prov.c };
    return { paths: out, prov: pv };
  }
  function pointLetter(r, c, prov) {
    const v = cellAt.get(idx(r, c)); if (v) return v;
    if (prov && prov.r === r && prov.c === c) return prov.L;
    return null;
  }
  function inPlay() {
    const s = new Set(S.pts.map(p => p.L)); const pl = pending(); if (pl) s.add(pl);
    return LETTERS.filter(l => s.has(l));
  }
  function complete(L, paths, prov) {
    const p = paths[L]; if (!p || p.length < minPath) return false;
    for (let i = 0; i < p.length; i++) {
      if (!inb(p[i][0], p[i][1])) return false;
      if (i && Math.abs(p[i][0] - p[i - 1][0]) + Math.abs(p[i][1] - p[i - 1][1]) !== 1) return false;
    }
    const a = p[0], b = p[p.length - 1];
    if (a[0] === b[0] && a[1] === b[1]) return false;
    if (pointLetter(a[0], a[1], prov) !== L || pointLetter(b[0], b[1], prov) !== L) return false;
    return true;
  }
  // ทั้งชุดต้องไม่ซ้ำช่องกัน และช่องกลางเส้นห้ามเป็นตัวอักษร
  function allValid(paths, prov) {
    const ls = inPlay(); if (!ls.length) return false;
    if (pending() && !prov) return false;
    const used = new Set();
    for (const L of ls) {
      if (!complete(L, paths, prov)) return false;
      const p = paths[L];
      for (let i = 0; i < p.length; i++) {
        const k = idx(p[i][0], p[i][1]);
        if (used.has(k)) return false;
        used.add(k);
        if (i > 0 && i < p.length - 1 && pointLetter(p[i][0], p[i][1], prov)) return false;
      }
    }
    return true;
  }
  function submit(seat, paths, prov) {
    if (S.phase !== 'verify' || seat !== S.verifier) return false;
    const c = sanitize(paths, prov);
    S.paths = c.paths; S.prov = c.prov;
    if (allValid(S.paths, S.prov)) { addLog('lLinked', { p: S.verifier }); endGame(S.verifier, 'rHolds', { c: S.challenger }); }
    return true;
  }
  function giveUp(seat) {
    if (S.phase !== 'verify' || seat !== S.verifier) return false;
    addLog('lGaveUp', { p: S.verifier }); endGame(S.challenger, 'rGaveUp', { v: S.verifier }); return true;
  }
  function timeout(now) {
    if (!S.end || now < S.end || (S.phase !== 'place' && S.phase !== 'verify')) return false;
    if (S.phase === 'place') { addLog('lTime', { p: S.cur }); endGame(1 - S.cur, 'rTimeP', { p: S.cur }); }
    else { addLog('lTime', { p: S.verifier }); endGame(S.challenger, 'rTimeV', { v: S.verifier }); }
    return true;
  }
  function view(me, now) {
    const flat = {};
    for (const L of Object.keys(S.paths)) flat[L] = S.paths[L].map(p => idx(p[0], p[1]));
    return {
      N, pairs, minPath, place: S.placeMs / 1000, verify: S.verifyMs / 1000, total: TOTAL,
      pts: S.pts, turn: S.turn, cur: S.cur, phase: S.phase, turnPlaced: S.turnPlaced, quota: S.quota,
      challenger: S.challenger, verifier: S.verifier, paths: flat, prov: S.prov,
      winner: S.winner, reason: S.reason, log: S.log.slice(0, 40),
      left: S.end ? Math.max(0, S.end - now) : 0, totalMs: S.phase === 'verify' ? S.verifyMs : S.placeMs,
    };
  }
  startTurn(now || Date.now());
  return { S, place, challenge, submit, giveUp, timeout, view, allValid, sanitize };
}

module.exports = { createLink };

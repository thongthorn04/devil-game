// ตรรกะเกมไล่สี (ชื่อชั่วคราว) ใช้ร่วมกันทั้งเซิร์ฟเวอร์ (Node) และหน้าเว็บ — 2 ผู้เล่น
(function (root) {
  const SHADE = [0, 1, 2, 3, 2, 1, 0];   // สีของแก้วตามตำแหน่ง ซ้าย→ขวา (0 เข้มสุดอยู่ริมนอก, 3 อ่อนสุดอยู่ตรงกลาง)
  const NC = 7, CAP = 30, WINS = 2;
  const POS = [[0, 6], [1, 5], [2, 4], [3]];   // ตำแหน่งของแต่ละสี

  // ตรวจชุดเหรียญที่ใส่ในแก้ว 7 ใบ คืนข้อความผิดพลาด หรือ null ถ้าถูกต้อง
  function check(v) {
    if (!Array.isArray(v) || v.length !== NC) return 'count';
    const n = Array(10).fill(0);
    for (const x of v) { if (!Number.isInteger(x) || x < 0 || x > 9) return 'range'; if (++n[x] > 2) return 'dup'; }
    for (let i = 1; i < NC; i++) if (v[i] < v[i - 1]) return 'order';
    if (v.reduce((a, c) => a + c, 0) > CAP) return 'sum';
    return null;
  }

  function createGame(rand) {
    rand = rand || Math.random;
    const S = {
      phase: 'setup', game: 1, wins: [0, 0], cups: [null, null], ready: [false, false], used: [Array(NC).fill(false), Array(NC).fill(false)],
      pick: [null, null], leader: 0, nextLeader: 0, round: 0, score: [0, 0], hist: [], ack: [false, false], gameResult: -1,
    };
    const other = p => 1 - p;

    function resetGame() {
      S.cups = [null, null]; S.ready = [false, false]; S.used = [Array(NC).fill(false), Array(NC).fill(false)];
      S.pick = [null, null]; S.round = 0; S.score = [0, 0]; S.hist = []; S.ack = [false, false]; S.gameResult = -1; S.phase = 'setup';
    }
    function init() { S.game = 1; S.wins = [0, 0]; resetGame(); }

    // ---- ใส่เหรียญ ----
    function submit(p, vals) {
      if (S.phase !== 'setup' || (p !== 0 && p !== 1) || S.ready[p] || check(vals)) return false;
      S.cups[p] = vals.slice(); S.ready[p] = true;
      if (S.ready[0] && S.ready[1]) { S.phase = 'play'; S.leader = rand() < 0.5 ? 0 : 1; S.nextLeader = S.leader; }
      return true;
    }
    // ---- เล่น ----
    const turnP = () => {
      if (S.phase !== 'play') return -1;
      return S.pick[S.leader] == null ? S.leader : S.pick[other(S.leader)] == null ? other(S.leader) : -1;
    };
    function choose(p, i) {
      if (S.phase !== 'play' || turnP() !== p || !Number.isInteger(i) || i < 0 || i >= NC || S.used[p][i]) return false;
      S.pick[p] = i;
      if (S.pick[0] != null && S.pick[1] != null) {
        const v = [S.cups[0][S.pick[0]], S.cups[1][S.pick[1]]], w = v[0] > v[1] ? 0 : v[1] > v[0] ? 1 : -1;
        S.used[0][S.pick[0]] = true; S.used[1][S.pick[1]] = true;
        if (w >= 0) S.score[w]++;
        S.hist.push({ lead: S.leader, sh: [SHADE[S.pick[0]], SHADE[S.pick[1]]], v, w });
        S.nextLeader = w >= 0 ? w : S.leader;   // ผู้ชนะรอบนี้เลือกก่อน เสมอ = คนเดิม
        S.phase = 'reveal'; S.ack = [false, false];
      }
      return true;
    }
    // ยืนยันว่าดูผลแล้ว: ครบทั้งสองฝั่งจึงไปต่อ (บอท/หมดเวลาเรียกแทนได้)
    function ackNext(p) {
      if (!(S.phase === 'reveal' || S.phase === 'gameEnd') || (p !== 0 && p !== 1)) return false;
      S.ack[p] = true;
      if (S.ack[0] && S.ack[1]) advance();
      return true;
    }
    function advance() {
      if (S.phase === 'gameEnd') { S.game++; resetGame(); return; }
      S.round++; S.leader = S.nextLeader; S.pick = [null, null]; S.ack = [false, false];
      if (S.round < NC) { S.phase = 'play'; return; }
      const w = S.score[0] > S.score[1] ? 0 : S.score[1] > S.score[0] ? 1 : -1;
      S.gameResult = w;
      if (w >= 0) S.wins[w]++;
      S.phase = w >= 0 && S.wins[w] >= WINS ? 'matchEnd' : 'gameEnd';
    }
    function forceAck() { if (S.phase === 'reveal' || S.phase === 'gameEnd') { S.ack = [true, true]; advance(); return true; } return false; }

    // ---- ข้อมูลที่ผู้เล่นแต่ละฝั่งมองเห็น (ซ่อนเหรียญของอีกฝั่ง) ----
    function view(you) {
      const op = other(you), left = [0, 0, 0, 0];
      for (let i = 0; i < NC; i++) if (!S.used[op][i]) left[SHADE[i]]++;
      const reveal = S.phase === 'reveal';
      return {
        phase: S.phase, game: S.game, wins: S.wins.slice(), round: S.round, score: S.score.slice(), leader: S.leader, nextLeader: S.nextLeader,
        you, turn: turnP(), ready: S.ready.slice(), ack: S.ack.slice(), gameResult: S.gameResult,
        cups: S.cups[you] ? S.cups[you].slice() : null, used: S.used[you].slice(), myPick: S.pick[you],
        opLeft: left,
        opPick: S.phase === 'play' && S.pick[op] != null ? SHADE[S.pick[op]] : null,
        hist: S.hist.map(h => ({ lead: h.lead, sh: h.sh.slice(), v: h.v.slice(), w: h.w })), reveal,
      };
    }

    // ---- บอท (ใช้เฉพาะข้อมูลที่ฝั่งบอทมองเห็นจริง) ----
    function randSeq() {   // สุ่มชุดเหรียญที่ถูกกติกา (เรียงจากน้อยไปมาก ผลรวมไม่เกิน 30)
      for (;;) {
        const pool = []; for (let n = 0; n < 10; n++) pool.push(n, n);
        for (let i = pool.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [pool[i], pool[j]] = [pool[j], pool[i]]; }
        const v = pool.slice(0, NC).sort((a, c) => a - c);
        if (!check(v)) return v;
      }
    }
    function botSetup(lvl) {
      let v = randSeq();
      if (lvl >= 1) { for (let t = 0; t < 80; t++) { const c = randSeq(), s = c.reduce((a, d) => a + d, 0); if (s >= 26) { v = c; break; } } }
      return v;
    }
    // สุ่มชุดของคู่แข่งที่ไม่ขัดกับผลที่เปิดไปแล้ว
    function sampleOpp(p) {
      const op = other(p), known = [[], [], [], []];
      S.hist.forEach(h => known[h.sh[op]].push(h.v[op]));
      for (let t = 0; t < 400; t++) {
        const seq = randSeq(); let okk = true;
        for (let s = 0; s < 4 && okk; s++) {
          const have = POS[s].map(i => seq[i]);
          for (const x of known[s]) { const k = have.indexOf(x); if (k < 0) { okk = false; break; } have.splice(k, 1); }
        }
        if (okk) return seq;
      }
      return null;
    }
    function botPick(p, lvl) {
      const mine = []; for (let i = 0; i < NC; i++) if (!S.used[p][i]) mine.push(i);
      const rnd = () => mine[(rand() * mine.length) | 0];
      if (lvl < 1 || turnP() !== p) return rnd();
      const op = other(p);
      if (S.leader === p) return rnd();   // เลือกก่อน: สุ่ม ให้อ่านทางยาก
      const sh = SHADE[S.pick[op]], known = [];
      S.hist.forEach(h => { if (h.sh[op] === sh) known.push(h.v[op]); });
      const N = 120, pw = mine.map(() => 0); let n = 0;
      for (let t = 0; t < N; t++) {
        const seq = sampleOpp(p); if (!seq) continue;
        const rest = POS[sh].map(i => seq[i]); for (const x of known) rest.splice(rest.indexOf(x), 1);
        if (!rest.length) continue;
        const y = rest[(rand() * rest.length) | 0]; n++;
        mine.forEach((c, k) => { const x = S.cups[p][c]; pw[k] += x > y ? 1 : x === y ? 0.5 : 0; });
      }
      if (!n) return rnd();
      const prob = pw.map(x => x / n), order = mine.map((c, k) => k).sort((a, b) => S.cups[p][mine[a]] - S.cups[p][mine[b]]);
      for (const k of order) if (prob[k] >= 0.68) return mine[k];   // ชนะแน่พอ → ใช้แก้วที่อ่อนที่สุดที่ชนะได้
      return mine[order[0]];                                          // ไม่มีทางชนะ → สละแก้วที่อ่อนที่สุด
    }

    // หมดเวลา: ฝั่งที่ยังไม่ส่งเหรียญได้ชุดสุ่ม / ฝั่งที่ถึงตาเลือกได้แก้วสุ่ม (คืน true ถ้ามีอะไรเปลี่ยน)
    function timeout() {
      if (S.phase === 'setup') { let c = false; for (const p of [0, 1]) if (!S.ready[p]) c = submit(p, botSetup(0)) || c; return c; }
      const p = turnP(); if (p < 0) return false;
      const m = []; for (let i = 0; i < NC; i++) if (!S.used[p][i]) m.push(i);
      return choose(p, m[(rand() * m.length) | 0]);
    }

    return { S, check, init, submit, choose, ackNext, forceAck, turnP, view, botSetup, botPick, timeout, SHADE, POS };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createGame, check, SHADE };
  else root.GradientEngine = { createGame, check, SHADE };
})(typeof window !== 'undefined' ? window : globalThis);

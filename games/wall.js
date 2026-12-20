// ตรรกะเกมกำแพง ใช้ร่วมกันทั้งเซิร์ฟเวอร์ (Node) และหน้าเว็บ
(function (root) {
  const D = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const key = (a, b) => (a < b ? a + '-' + b : b + '-' + a);

  function createGame() {
    const S = {
      N: 7, P: 2, K: 2, pieces: [], walls: new Map(), order: [], turn: 0,
      phase: 'place', sel: null, from: null, dir: null, over: false,
      hammer: [], breaking: false, tn: 0,
    };
    const nb = (i, d) => {
      const N = S.N, x = (i % N) + D[d][0], y = ((i / N) | 0) + D[d][1];
      return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x;
    };
    const at = i => S.pieces.findIndex(p => p.i === i);
    const sides = i => [0, 1, 2, 3].filter(d => { const j = nb(i, d); return j >= 0 && !S.walls.has(key(i, j)); });
    const curP = () => (S.phase === 'place' ? S.order[S.pieces.length] : S.turn);

    function steps(k) {
      const i = S.pieces[k].i, s = new Set();
      const free = j => j >= 0 && at(j) < 0;
      const go = (c, d) => { const j = nb(c, d); return j >= 0 && !S.walls.has(key(c, j)) ? j : -1; };
      if (S.pieces[k].sq) {
        // สี่เหลี่ยม: ขึ้น/ลง/ซ้าย/ขวา 1-2 ช่อง (ห้ามทะลุกำแพง ห้ามผ่านหมาก)
        for (let d = 0; d < 4; d++) {
          const c = go(i, d); if (!free(c)) continue;
          s.add(c);
          const j = go(c, d); if (free(j)) s.add(j);
        }
      } else {
        // วงกลม: เดินตรง 1 ช่อง แล้วเลี้ยว 1 ช่องหรือไม่ก็ได้ (ไม่บังคับเลี้ยว)
        for (let d = 0; d < 4; d++) {
          const c = go(i, d); if (!free(c)) continue;
          s.add(c);
          for (const t of [(d + 1) % 4, (d + 3) % 4]) { const j = go(c, t); if (free(j)) s.add(j); }
        }
      }
      return [...s].filter(j => sides(j).length);
    }
    function reach(k) {
      const m = steps(k); if (m.length) return m;
      const { i, p } = S.pieces[k];
      return S.pieces.some((q, n) => q.p === p && steps(n).length) || !sides(i).length ? [] : [i];
    }
    const open1 = (c, d) => { const j = nb(c, d); return j >= 0 && at(j) < 0 && !S.walls.has(key(c, j)) ? j : -1; };
    const turns = (j, d) => [(d + 1) % 4, (d + 3) % 4].map(t => open1(j, t)).filter(c => c >= 0 && sides(c).length);
    function targets() {
      if (S.sel == null) return [];
      const i = S.pieces[S.sel].i;
      if (S.phase === 'move2') return sides(i).length ? [i, ...turns(i, S.dir)] : turns(i, S.dir);
      const all = reach(S.sel);
      if (S.pieces[S.sel].sq || all[0] === i) return all;
      const out = [];
      for (let d = 0; d < 4; d++) { const j = open1(i, d); if (j >= 0 && (sides(j).length || turns(j, d).length)) out.push(j); }
      return out;
    }
    function regions() {
      const seen = new Set(), out = [];
      for (let i = 0; i < S.N * S.N; i++) {
        if (seen.has(i)) continue;
        const cells = [i], own = new Set(); let n = 0; seen.add(i);
        for (let h = 0; h < cells.length; h++) {
          const c = cells[h], k = at(c);
          if (k >= 0) { own.add(S.pieces[k].p); n++; }
          for (const d of sides(c)) { const j = nb(c, d); if (!seen.has(j)) { seen.add(j); cells.push(j); } }
        }
        out.push({ cells, own: [...own], n });
      }
      return out;
    }
    const movable = p => S.pieces.some((q, k) => q.p === p && reach(k).length);
    function next() {
      S.sel = null; S.breaking = false; S.tn++;
      if (regions().every(r => r.n < 2)) { S.over = true; return; }
      do S.turn = (S.turn + 1) % S.P; while (!movable(S.turn));
      S.phase = 'pick';
    }
    const breakable = () => [...S.walls.keys()].filter(k => {
      const [x, y] = k.split('-').map(Number), a = at(x), c = at(y);
      return (a < 0) !== (c < 0) && S.pieces[a < 0 ? c : a].p === S.turn;
    });

    function init(p, k) {
      S.P = p; S.N = 5 + p; S.K = k; S.from = null; S.dir = null; S.pieces = []; S.walls = new Map(); S.order = [];
      for (let r = 0; r < k; r++) for (let q = 0; q < p; q++) S.order.push(r % 2 ? p - 1 - q : q);
      S.turn = 0; S.phase = 'place'; S.sel = null; S.over = false; S.hammer = Array(p).fill(true); S.breaking = false; S.tn = 0;
    }

    // ---- การกระทำ (คืน true ถ้าสถานะเปลี่ยน) ----
    function tap(i) {
      if (S.over || S.breaking || !Number.isInteger(i) || i < 0 || i >= S.N * S.N) return false;
      const k = at(i);
      if (S.phase === 'place') {
        if (k >= 0) return false;
        S.pieces.push({ i, p: S.order[S.pieces.length], sq: ((S.pieces.length / S.P) | 0) % 2 });
        if (S.pieces.length === S.order.length) { S.turn = S.P - 1; next(); }
        return true;
      }
      if (S.phase === 'move2') {
        if (targets().includes(i)) { S.pieces[S.sel].i = i; S.phase = 'wall'; return true; } // แตะช่องเดิม = หยุดที่นี่ (ไม่เลี้ยว)
        return false;
      }
      if (S.phase === 'wall') return false;
      if (k >= 0 && S.pieces[k].p === S.turn && !(S.phase === 'move' && k === S.sel && sides(i).length)) {
        if (reach(k).length) { S.sel = k; S.from = S.pieces[k].i; S.phase = 'move'; return true; }
        return false;
      }
      if (S.phase === 'move' && targets().includes(i)) {
        S.pieces[S.sel].i = i; S.phase = 'wall';
        if (!S.pieces[S.sel].sq && i !== S.from) { S.dir = [0, 1, 2, 3].find(d => nb(S.from, d) === i); if (turns(i, S.dir).length) S.phase = 'move2'; }
        return true;
      }
      return false;
    }
    function wall(d) {
      if (S.over || S.phase !== 'wall' || !Number.isInteger(d)) return false;
      const i = S.pieces[S.sel].i;
      if (!sides(i).includes(d)) return false;
      S.walls.set(key(i, nb(i, d)), { i, d, p: S.turn });
      next(); return true;
    }
    function breaking(on) {
      if (S.over || !(S.phase === 'pick' || S.phase === 'move')) return false;
      if (on && !(S.hammer[S.turn] && breakable().length)) return false;
      if (!!on === S.breaking) return false;
      S.breaking = !!on; S.sel = null; S.phase = 'pick'; return true;
    }
    function smash(k) {
      if (S.over || !S.breaking || !S.hammer[S.turn] || !breakable().includes(k)) return false;
      S.walls.delete(k); S.hammer[S.turn] = false; S.breaking = false; S.sel = null; S.phase = 'pick'; return true;
    }
    function undo() {
      if (S.over || !(S.phase === 'wall' || S.phase === 'move2')) return false;
      S.pieces[S.sel].i = S.from; S.phase = 'move'; return true;
    }
    function skip() {
      if (S.over || S.phase !== 'pick') return false;
      let n = 0; do S.turn = (S.turn + 1) % S.P; while (!movable(S.turn) && n++ < 9);
      S.sel = null; S.breaking = false; S.tn++; return true;
    }
    // หมดเวลา: สุ่มหมาก 1 ตัวของผู้เล่นที่ถึงตา แล้วสร้างกำแพง 1 อันจากตำแหน่งปัจจุบัน (ไม่เดิน) — เรียกจากเซิร์ฟเวอร์/หน้าเว็บ ไม่ผ่าน apply
    function timeout() {
      if (S.over || S.phase === 'place') return false;
      S.breaking = false;
      const c = []; S.pieces.forEach((q, k) => { if (q.p === S.turn && sides(q.i).length) c.push(k); });
      if (!c.length) { next(); return true; }
      const k = c[(Math.random() * c.length) | 0], q = S.pieces[k], ds = sides(q.i), d = ds[(Math.random() * ds.length) | 0];
      S.walls.set(key(q.i, nb(q.i, d)), { i: q.i, d, p: S.turn });
      next(); return true;
    }
    function apply(a) {
      if (!a || typeof a !== 'object') return false;
      switch (a.op) {
        case 'tap': return tap(a.i);
        case 'wall': return wall(a.d);
        case 'smash': return smash(a.k);
        case 'breaking': return breaking(!!a.on);
        case 'undo': return undo();
        case 'skip': return skip();
        default: return false;
      }
    }

    // ---- ผลลัพธ์ ----
    function result() {
      const rs = regions(), sc = [];
      for (let p = 0; p < S.P; p++) {
        const m = rs.filter(r => r.own[0] === p).map(r => r.cells.length);
        sc.push({ p, t: m.reduce((a, c) => a + c, 0), m: Math.max(0, ...m) });
      }
      sc.sort((a, c) => c.t - a.t || c.m - a.m);
      const win = sc.filter(s => s.t === sc[0].t && s.m === sc[0].m).map(s => s.p);
      return { sc, win };
    }

    // ---- บอท ----
    function rate(p) {
      const rs = regions(), end = rs.every(r => r.n < 2); let v = 0;
      const dist = mine => {
        const m = Array(S.N * S.N).fill(99), f = S.pieces.filter(q => (q.p === p) === mine).map(q => q.i);
        for (const i of f) m[i] = 0;
        for (let h = 0; h < f.length; h++) for (const d of sides(f[h])) { const j = nb(f[h], d); if (m[j] > m[f[h]] + 1) { m[j] = m[f[h]] + 1; f.push(j); } }
        return m;
      };
      const me = dist(true), them = dist(false);
      for (const r of rs) {
        if (r.n === 1) v += (r.own[0] === p ? 1 : -1) * r.cells.length;
        else if (r.own.length) for (const i of r.cells) v += 0.6 * Math.sign(them[i] - me[i]);
      }
      for (const q of S.pieces) v += (q.p === p ? 0.3 : -0.3) * sides(q.i).length;
      return end ? v * 100 : v;
    }
    function each(p, fn) {
      for (let k = 0; k < S.pieces.length; k++) {
        const q = S.pieces[k]; if (q.p !== p) continue;
        const home = q.i;
        for (const to of reach(k)) {
          q.i = to;
          for (const d of sides(to)) {
            const w = key(to, nb(to, d)); S.walls.set(w, { i: to, d, p });
            const stop = fn(k, to, d); S.walls.delete(w);
            if (stop) { q.i = home; return; }
          }
        }
        q.i = home;
      }
    }
    function think(p, lvl) {
      if (lvl === undefined) lvl = 2;
      const list = [], add = s => each(p, (k, to, d) => { list.push({ k, to, d, s, v: rate(p) - (s ? 4 : 0) + Math.random() * 0.3 }); });
      add(null);
      if (S.hammer[p]) for (const s of breakable()) { const w = S.walls.get(s); S.walls.delete(s); add(s); S.walls.set(s, w); }
      if (lvl === 0) return list[(Math.random() * list.length) | 0];
      if (lvl === 1) { for (const m of list) m.v += Math.random() * 6; return list.reduce((a, c) => (c.v > a.v ? c : a)); }
      list.sort((a, c) => c.v - a.v);
      let top = null, high = -1e9;
      for (const m of list.slice(0, 80)) {
        const q = S.pieces[m.k], home = q.i, old = m.s && S.walls.get(m.s), w = key(m.to, nb(m.to, m.d));
        if (m.s) S.walls.delete(m.s);
        q.i = m.to; S.walls.set(w, { i: m.to, d: m.d, p });
        let low = rate(p);
        if (regions().some(r => r.n > 1)) {
          low = 1e9;
          for (let n = 1; n < S.P && low === 1e9; n++) each((p + n) % S.P, () => { low = Math.min(low, rate(p)); return low - (m.s ? 4 : 0) <= high; });
          if (low === 1e9) low = rate(p);
        }
        S.walls.delete(w); q.i = home; if (m.s) S.walls.set(m.s, old);
        const v = low - (m.s ? 4 : 0) + m.v * 0.01;
        if (v > high) { high = v; top = m; }
      }
      return top;
    }
    function botMove(lvl) {
      if (S.over) return;
      if (lvl === undefined) lvl = 2;
      if (S.phase === 'place') {
        const p = S.order[S.pieces.length], sq = ((S.pieces.length / S.P) | 0) % 2, c = (S.N - 1) / 2; let top = { v: -1e9 };
        for (let i = 0; i < S.N * S.N; i++) {
          if (at(i) >= 0) continue;
          S.pieces.push({ i, p, sq });
          const v = lvl === 0 ? Math.random() : rate(p) - 0.4 * (Math.abs((i % S.N) - c) + Math.abs(((i / S.N) | 0) - c)) + Math.random() * (lvl === 1 ? 5 : 1);
          S.pieces.pop(); if (v > top.v) top = { v, i };
        }
        S.pieces.push({ i: top.i, p, sq });
        if (S.pieces.length === S.order.length) { S.turn = S.P - 1; next(); }
        return;
      }
      const p = S.turn, m = think(p, lvl);
      if (m.s) { S.walls.delete(m.s); S.hammer[p] = false; }
      S.pieces[m.k].i = m.to; S.walls.set(key(m.to, nb(m.to, m.d)), { i: m.to, d: m.d, p });
      next();
    }

    // ---- ส่งออก/โหลดสถานะ ----
    const ser = () => ({
      N: S.N, P: S.P, K: S.K, pieces: S.pieces, walls: [...S.walls.entries()], order: S.order, turn: S.turn,
      phase: S.phase, sel: S.sel ?? null, from: S.from ?? null, dir: S.dir ?? null, over: S.over,
      hammer: S.hammer, breaking: S.breaking, tn: S.tn,
    });
    function load(g) {
      g = JSON.parse(JSON.stringify(g));
      S.N = g.N; S.P = g.P; S.K = g.K; S.pieces = g.pieces; S.walls = new Map(g.walls); S.order = g.order;
      S.turn = g.turn; S.phase = g.phase; S.sel = g.sel; S.from = g.from; S.dir = g.dir; S.over = g.over;
      S.hammer = g.hammer; S.breaking = !!g.breaking; S.tn = g.tn | 0;
    }
    return { S, key, nb, at, sides, curP, reach, targets, regions, movable, breakable, init, tap, wall, breaking, smash, undo, skip, apply, timeout, result, think, botMove, ser, load };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createGame, key };
  else root.createGame = createGame;
})(typeof window !== 'undefined' ? window : globalThis);

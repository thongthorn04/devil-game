'use strict';
// ทดสอบจริงผ่าน WebSocket: สร้างห้อง/เข้าห้อง/เล่นจบ ครบทั้ง 4 เกม (รัน: npm test)
process.env.PORT = '0'; process.env.TURN_MS = '1500'; process.env.OFFLINE_MS = '100'; process.env.BOT_MS = '10';
process.env.NEXT_MS = '60'; process.env.WALL_BOT_MS = '10'; process.env.POKER_RESULT_MS = '400'; process.env.LOBBY_GRACE_MS = '60000'; process.env.GRAD_BOT_MS = '10'; process.env.GRAD_REVEAL_MS = '300'; process.env.GRAD_END_MS = '300';
const WebSocket = require('ws');
const { server, rooms } = require('../server.js');
const sleep = t => new Promise(r => setTimeout(r, t));
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
let PORT;
function client() {
  const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/ws'); const c = { ws, last: null, token: null, code: null, errs: [], left: false };
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'room') c.last = m; else if (m.t === 'hello') { c.token = m.token; c.code = m.code; } else if (m.t === 'err') c.errs.push(m.m); else if (m.t === 'left') c.left = true; });
  c.open = new Promise(r => ws.on('open', r)); c.send = m => ws.send(JSON.stringify(m)); return c;
}
async function room(n, game, opts) {
  const cs = Array.from({ length: n }, client); await Promise.all(cs.map(c => c.open));
  cs[0].send({ t: 'create', game, name: 'P0', opts }); await sleep(80);
  for (let i = 1; i < n; i++) cs[i].send({ t: 'join', code: cs[0].code, name: 'P' + i });
  await sleep(100); return cs;
}
const until = async (f, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(15); } return false; };

async function testHit() {
  console.log('--- Hit & Stay');
  const [a, b, cc] = await room(3, 'hit');
  a.send({ t: 'addbot' }); a.send({ t: 'addbot' }); await sleep(100);
  ok(a.last.game === 'hit' && a.last.seats.length === 5, 'hit: 5 seats (3 humans + 2 bots)');
  const d = client(); await d.open; d.send({ t: 'join', code: a.code, name: 'D' }); await sleep(100);
  ok(d.last.you === -1, 'hit: sixth connection becomes spectator');
  b.send({ t: 'start' }); await sleep(50); ok(b.last.status === 'lobby', 'hit: non-host cannot start');
  a.send({ t: 'start' }); await sleep(150);
  ok(a.last.status === 'play' && a.last.g.phase === 'pick', 'hit: started in pick phase');
  const leak = cl => cl.last.g.seats.some((s, j) => j !== cl.last.you && s.cards.some(c => c.v != null && !c.open));
  ok(!leak(a) && !leak(b) && !leak(d), 'hit: no hidden card values sent to others/spectator');
  a.send({ t: 'act', a: 'hit' }); a.send({ t: 'act', a: 'raise', to: 999 }); d.send({ t: 'act', a: 'pick', k: 0 }); a.ws.send('garbage'); await sleep(50);
  ok(a.last.g.phase === 'pick', 'hit: illegal actions ignored');
  a.send({ t: 'act', a: 'pick', k: 1 }); b.send({ t: 'act', a: 'pick', k: 0 }); cc.send({ t: 'act', a: 'pick', k: 2 }); await sleep(300);
  ok(['bet1', 'play', 'round'].includes(a.last.g.phase), 'hit: proceeds after picks (' + a.last.g.phase + ')');
  ok(!a.last.g.seats.some((x, j) => j !== a.last.you && x.bust), 'hit: no bust info leaked');
  let over = false, conserved = true;
  const play = cl => { const g = cl.last && cl.last.g; if (!g) return; const me = cl.last.you;
    if (g.phase === 'pick' && !g.seats[me].picked && g.seats[me].played) cl.send({ t: 'act', a: 'pick', k: 0 });
    else if (g.turn === me && g.phase === 'play') cl.send({ t: 'act', a: g.seats[me].total != null && g.seats[me].total < g.limit - 3 ? 'hit' : 'stay' });
    else if (g.turn === me && (g.phase === 'bet1' || g.phase === 'bet2')) cl.send({ t: 'act', a: 'call' }); };
  for (let i = 0; i < 9000 && !over; i++) { await sleep(10); play(a); play(b); play(cc);
    const gg = a.last.g; if (gg) { const t = gg.seats.reduce((x, s) => x + s.chips, 0) + gg.pot; if (t !== 150) conserved = false; if (gg.phase === 'over') over = true; } }
  ok(over, 'hit: reaches game over'); ok(conserved, 'hit: chips conserved (150)');
  ok(typeof a.last.g.left === 'number', 'hit: view carries remaining-ms (not server epoch)');
  b.ws.close(); await sleep(100);
  const b2 = client(); await b2.open; b2.send({ t: 'join', code: a.code, token: b.token, name: 'B' }); await sleep(100);
  ok(b2.last && b2.last.you === 1, 'hit: reconnect by token keeps seat');
  a.send({ t: 'again' }); await sleep(100); ok(a.last.status === 'lobby', 'hit: host returns room to lobby');
  [a, b2, cc, d].forEach(c => c.ws.close());
}

async function testWall() {
  console.log('--- Wall');
  const [a, b] = await room(2, 'wall', { K: 2, level: 0 });
  ok(a.last.game === 'wall' && a.last.opts.K === 2, 'wall: room created with options');
  a.send({ t: 'start' }); await sleep(100);
  let G = a.last.game && a.last.g.game;
  ok(a.last.status === 'play' && G.phase === 'place' && G.N === 7, 'wall: started (7x7 place phase)');
  // ตาของ P0 ก่อน: P1 วางไม่ได้
  b.send({ t: 'act', a: { op: 'tap', i: 0 } }); await sleep(60);
  ok(b.last.g.game.pieces.length === 0, 'wall: out-of-turn tap rejected');
  a.send({ t: 'act', a: { op: 'tap', i: 0 } }); await sleep(60);
  ok(a.last.g.game.pieces.length === 1 && a.last.g.game.pieces[0].p === 0, 'wall: P0 placed piece');
  a.send({ t: 'act', a: { op: 'tap', i: 0 } }); a.send({ t: 'act', a: { op: 'tap', i: 999 } }); a.send({ t: 'act', a: { op: 'nonsense' } }); await sleep(60);
  ok(a.last.g.game.pieces.length === 1, 'wall: bad inputs ignored');
  [a, b].forEach(c => c.ws.close()); await sleep(50);
  // บอทเดินเอง
  const [h] = await room(1, 'wall', { K: 2, level: 0 });
  h.send({ t: 'addbot' }); await sleep(60); h.send({ t: 'start' }); await sleep(80);
  // เราเป็นฝั่ง 0: วางหมากครบ 4 ตัว แล้วดูว่าบอทวางเอง
  for (let n = 0; n < 40 && h.last.g.game.phase === 'place'; n++) {
    const g = h.last.g.game; const cur = g.order[g.pieces.length];
    if (cur === 0) { const used = new Set(g.pieces.map(p => p.i)); let i = 0; while (used.has(i)) i++; h.send({ t: 'act', a: { op: 'tap', i } }); }
    await sleep(40);
  }
  ok(h.last.g.game.phase !== 'place' && h.last.g.game.pieces.length === 4, 'wall: bot placed its pieces itself');
  h.ws.close();
  // หมดเวลาต่อตา: สุ่มสร้างกำแพง 1 อัน หมากไม่ขยับ
  const [x, y] = await room(2, 'wall', { K: 2, level: 0, time: 10 });
  ok(x.last.opts.time === 10, 'wall: time option accepted');
  x.send({ t: 'start' }); await sleep(100);
  for (let n = 0; n < 8; n++) { const g = x.last.g.game; const c = (x.last.g.game.order[g.pieces.length]) === 0 ? x : y; const used = new Set(g.pieces.map(q => q.i)); let i = 0; while (used.has(i)) i++; c.send({ t: 'act', a: { op: 'tap', i } }); await sleep(60); }
  const g0 = x.last.g.game;
  ok(g0.phase === 'pick' && x.last.g.left > 8000 && x.last.g.left <= 10000, 'wall: turn clock running after placement');
  const pos0 = g0.pieces.map(q => q.i).join(), turn0 = g0.turn;
  await sleep(10600);
  const g1 = x.last.g.game;
  ok(g1.walls.length === 1 && g1.pieces.map(q => q.i).join() === pos0 && g1.turn !== turn0, 'wall: timeout builds one wall, pieces stay, turn passes');
  [x, y].forEach(c => c.ws.close());
}

async function testGrad() {
  console.log('--- Gradient');
  const [a, b] = await room(2, 'grad', { level: 1 });
  ok(a.last.game === 'grad' && a.last.max === 2 && a.last.bots, 'grad: room created (2 seats, bots allowed)');
  a.send({ t: 'start' }); await sleep(80);
  ok(a.last.status === 'play' && a.last.g.phase === 'setup', 'grad: started in setup phase');
  a.send({ t: 'act', op: 'set', v: [9, 9, 9, 9, 9, 9, 9] }); await sleep(40);
  ok(!a.last.g.ready[0], 'grad: invalid cups rejected');
  a.send({ t: 'act', op: 'set', v: [0, 0, 1, 1, 2, 2, 3] }); await sleep(40);
  b.send({ t: 'act', op: 'set', v: [1, 1, 2, 2, 3, 3, 4] }); await sleep(60);
  const ga = a.last.g, gb = b.last.g;
  ok(ga.phase === 'play' && ga.cups.join() === '0,0,1,1,2,2,3' && gb.cups.join() === '1,1,2,2,3,3,4', 'grad: each side sees only its own coins');
  ok(!JSON.stringify(ga).includes('1,1,2,2,3,3,4') && !JSON.stringify(gb).includes('0,0,1,1,2,2,3'), 'grad: opponent coins never sent');
  const L = ga.leader === 0 ? a : b, F = L === a ? b : a;
  F.send({ t: 'act', op: 'pick', k: 0 }); await sleep(40);
  ok(F.last.g.myPick == null, 'grad: follower cannot pick first');
  L.send({ t: 'act', op: 'pick', k: 3 }); await sleep(60);
  ok(F.last.g.opPick === 3 && F.last.g.turn === F.last.you, 'grad: follower sees the picked colour and is up');
  F.send({ t: 'act', op: 'pick', k: 6 }); await sleep(60);
  ok(a.last.g.phase === 'reveal' && a.last.g.hist.length === 1 && a.last.g.hist[0].v.length === 2, 'grad: reveal shows both coins');
  a.send({ t: 'act', op: 'ack' }); await sleep(40); ok(a.last.g.phase === 'reveal', 'grad: waits for both acks');
  b.send({ t: 'act', op: 'ack' }); await sleep(60); ok(a.last.g.phase === 'play' && a.last.g.round === 1, 'grad: next round after both acks');
  [a, b].forEach(c => c.ws.close()); await sleep(50);
  // หมดเวลา: วางเหรียญสุ่มให้ และเลือกแก้วสุ่มให้
  const [x, y] = await room(2, 'grad', { level: 1, tset: 5, tpick: 5 });
  ok(x.last.opts.tset === 5 && x.last.opts.tpick === 5, 'grad: time options accepted');
  x.send({ t: 'start' }); await sleep(80);
  ok(x.last.g.left > 3000 && x.last.g.left <= 5000, 'grad: setup clock running (' + x.last.g.left + ' ms)');
  x.send({ t: 'act', op: 'set', v: [0, 0, 1, 1, 2, 2, 3] }); await sleep(5600);
  ok(x.last.g.phase === 'play' && y.last.g.cups && y.last.g.cups.length === 7, 'grad: setup timeout filled the idle side');
  ok(x.last.g.left > 3000 && x.last.g.left <= 5000, 'grad: pick clock running');
  await sleep(5600);
  ok(x.last.g.myPick != null || x.last.g.opPick != null || x.last.g.hist.length > 0, 'grad: pick timeout chose a cup');
  [x, y].forEach(c => c.ws.close()); await sleep(50);
  // เล่นกับบอทจนจบแมตช์ (คนกดต่อเอง)
  const [h] = await room(1, 'grad', { level: 1 });
  h.send({ t: 'addbot' }); await sleep(60); h.send({ t: 'start' }); await sleep(60);
  let did = 0;
  for (let n = 0; n < 900 && h.last.g.phase !== 'matchEnd'; n++) {
    const g = h.last.g;
    if (g.phase === 'setup' && !g.ready[0]) h.send({ t: 'act', op: 'set', v: [0, 0, 1, 1, 2, 3, 4] });
    else if (g.phase === 'play' && g.turn === 0) { const k = g.used.findIndex(u => !u); h.send({ t: 'act', op: 'pick', k }); }
    else if ((g.phase === 'reveal' || g.phase === 'gameEnd') && !g.ack[0]) h.send({ t: 'act', op: 'ack' });
    did++; await sleep(15);
  }
  ok(h.last.g.phase === 'matchEnd' && h.last.over, 'grad: human vs bot plays the whole match (' + h.last.g.game + ' games)');
  h.send({ t: 'again' }); await sleep(60); ok(h.last.status === 'lobby', 'grad: host returns to lobby after match');
  h.ws.close();
}

async function testLink() {
  console.log('--- Soul Link');
  const [a, b] = await room(2, 'link', { size: 5, pairs: 2, place: 30, verify: 60 });
  const d = client(); await d.open; d.send({ t: 'join', code: a.code, name: 'D' }); await sleep(80);
  ok(d.last.you === -1, 'link: third connection is spectator (max 2 seats)');
  a.send({ t: 'addbot' }); await sleep(40); ok(a.last.seats.length === 2, 'link: no bots allowed');
  a.send({ t: 'start' }); await sleep(100);
  let g = a.last.g;
  ok(g.phase === 'place' && g.cur === 0 && g.quota === 1 && g.N === 5, 'link: started, P0 places 1 point first');
  b.send({ t: 'act', a: 'place', r: 0, c: 0 }); await sleep(40); ok(a.last.g.pts.length === 0, 'link: out-of-turn place rejected');
  a.send({ t: 'act', a: 'place', r: 0, c: 0 }); await sleep(60);
  ok(a.last.g.pts.length === 1 && a.last.g.cur === 1 && a.last.g.quota === 2, 'link: P0 placed A, turn passes to P1 (2 points)');
  b.send({ t: 'act', a: 'challenge' }); await sleep(40);
  ok(b.last.g.phase === 'verify', 'link: P1 may challenge at the start of own turn'); 
  // (ท้าทายสำเร็จตามกติกา: ผู้ถูกท้าทายต้องพิสูจน์) -> เริ่มเกมใหม่เพื่อทดสอบเต็มรอบ
  a.send({ t: 'act', a: 'giveup' }); await sleep(60);
  ok(a.last.g.phase === 'over' && a.last.g.winner === 1 && a.last.g.reason.k === 'rGaveUp', 'link: verifier giving up loses');
  a.send({ t: 'again' }); await sleep(60); a.send({ t: 'start' }); await sleep(80);
  const pl = (c, r, cc2) => c.send({ t: 'act', a: 'place', r, c: cc2 });
  pl(a, 0, 0); await sleep(30); pl(b, 1, 0); await sleep(30); pl(b, 4, 0); await sleep(30);   // P1 วาง A คู่ + B ตัวแรก
  pl(a, 4, 4); await sleep(60);                                                               // P0 วาง B คู่ (ครบ 4 จุด)
  g = a.last.g;
  ok(g.pts.length === 4 && g.phase === 'verify' && g.challenger === 1 && g.verifier === 0, 'link: all points down -> forced challenge, P0 verifies');
  const I = (r, c) => r * 5 + c;
  const A1 = [I(0, 0), I(0, 1), I(0, 2), I(1, 2), I(1, 1), I(1, 0)];
  const B1 = [I(4, 0), I(3, 0), I(3, 1), I(3, 2), I(3, 3), I(3, 4), I(4, 4)];
  b.send({ t: 'act', a: 'paths', paths: { A: A1, B: B1 } }); await sleep(40);
  ok(a.last.g.phase === 'verify', 'link: only verifier can submit paths');
  a.send({ t: 'act', a: 'paths', paths: { A: A1, B: [I(4, 0), I(3, 0), I(3, 1), I(3, 2), I(2, 2), I(1, 2), I(1, 3), I(4, 4)] } }); await sleep(40);
  ok(a.last.g.phase === 'verify', 'link: overlapping/non-contiguous paths do not win');
  a.send({ t: 'act', a: 'paths', paths: { A: A1.slice(0, 5), B: B1 } }); await sleep(40);
  ok(a.last.g.phase === 'verify' && b.last.g.paths.A.length === 5, 'link: partial paths stored and visible to opponent');
  a.send({ t: 'act', a: 'paths', paths: { A: [I(0, 0), I(0, 1), I(1, 1), I(1, 0)], B: B1 } }); await sleep(40);
  ok(a.last.g.phase === 'verify', 'link: path shorter than 6 cells does not count');
  a.send({ t: 'act', a: 'paths', paths: { A: A1, B: B1 } }); await sleep(60);
  ok(a.last.g.phase === 'over' && a.last.g.winner === 0 && a.last.g.reason.k === 'rHolds', 'link: valid full linking -> verifier wins');
  ok(b.last.g.paths.B.length === 7, 'link: opponent sees final paths');
  // เวลาหมด
  a.send({ t: 'again' }); await sleep(60);
  [a, b, d].forEach(c => c.ws.close());
  const [x, y] = await room(2, 'link', { size: 5, pairs: 2, place: 10, verify: 30 });
  x.send({ t: 'start' }); await sleep(80); ok(x.last.g.left > 8000 && x.last.g.left <= 10000, 'link: view carries remaining ms of place clock (' + x.last.g.left + ')');
  [x, y].forEach(c => c.ws.close());
}

async function testPoker() {
  console.log('--- Poker Memory');
  const [a, b, c3] = await room(3, 'poker', { secs: 5, pick: 10, level: 1 });
  a.send({ t: 'addbot' }); await sleep(50);
  a.send({ t: 'start' }); await sleep(120);
  let g = a.last.g;
  ok(g.phase === 'mem' && g.mem && g.mem.length === 16 && g.com === null, 'poker: memorize phase shows 16 cards, community hidden');
  ok(JSON.stringify(a.last.g.mem) === JSON.stringify(b.last.g.mem), 'poker: everyone sees the same 16 cards');
  [a, b, c3].forEach(c => c.send({ t: 'act', a: 'ready' })); await sleep(150);
  g = a.last.g;
  ok(g.phase === 'pick' && g.mem === null && g.com && g.com.length === 5, 'poker: pick phase hides the 16 cards, shows 5 community');
  ok(g.conf[3] === true, 'poker: bot confirmed its picks at once');
  const raw = JSON.stringify(b.last); ok(!/"mem":\[/.test(raw), 'poker: no memorized-card data leaks during pick phase');
  a.send({ t: 'act', a: 'confirm', i: 1, j: 1 }); a.send({ t: 'act', a: 'confirm', i: -1, j: 99 }); await sleep(40);
  ok(!a.last.g.conf[0], 'poker: invalid picks rejected');
  a.send({ t: 'act', a: 'confirm', i: 3, j: 9 }); b.send({ t: 'act', a: 'confirm', i: 0, j: 5 }); await sleep(60);
  ok(a.last.g.conf[0] && b.last.g.conf[1] && !a.last.g.res, 'poker: confirmations shown, picks still secret');
  ok(b.last.g.mine === null || Array.isArray(b.last.g.mine), 'poker: own pick only');
  c3.send({ t: 'act', a: 'confirm', i: 2, j: 7 }); await sleep(120);
  g = a.last.g;
  ok(g.phase === 'result' && g.res && g.res.players.length === 4 && g.res.winners.length >= 1, 'poker: result with all hands and winners');
  ok(g.mem && g.mem.length === 16 && g.res.best.score.length > 0, 'poker: cards revealed + best possible hand at result');
  ok(g.scores.reduce((x, y) => x + y, 0) >= 1, 'poker: scores accumulate');
  const r1 = g.round; ok(await until(() => a.last.g.round === r1 + 1 && a.last.g.phase === 'mem', 3000), 'poker: next round dealt automatically');
  a.send({ t: 'act', a: 'ready' });
  // ผู้เล่นที่ไม่ยืนยันใน pick หมดเวลา: ไม่ค้าง
  [a, b, c3].forEach(c => c.send({ t: 'act', a: 'ready' }));
  ok(await until(() => a.last.g.phase === 'pick', 2000), 'poker: all ready -> pick');
  a.send({ t: 'act', a: 'confirm', i: 0, j: 1 });
  ok(await until(() => a.last.g.phase === 'result', 13000), 'poker: pick timeout ends the round even if players idle');
  ok(a.last.g.res.players.some(p => p.picks === null), 'poker: idle players have no hand');
  b.send({ t: 'next' }); await sleep(60); ok(a.last.g.phase === 'result', 'poker: only host can deal next');
  a.send({ t: 'again' }); await sleep(80); ok(a.last.status === 'lobby', 'poker: host ends match -> lobby');
  [a, b, c3].forEach(c => c.ws.close());
  // target score: first to reach it wins the match, no more rounds
  const [h, j] = await room(2, 'poker', { secs: 5, pick: 10, target: 1 });
  h.send({ t: 'start' }); await sleep(100);
  ok(h.last.g.target === 1 && h.last.g.matchOver === false, 'poker: target exposed, match not over before a result');
  [h, j].forEach(c => c.send({ t: 'act', a: 'ready' })); await sleep(120);
  h.send({ t: 'act', a: 'confirm', i: 0, j: 1 }); j.send({ t: 'act', a: 'confirm', i: 2, j: 3 }); await sleep(150);
  ok(h.last.g.phase === 'result' && h.last.g.matchOver === true && h.last.g.matchWinners.length >= 1, 'poker: reaching the target ends the match');
  const rr = h.last.g.round; h.send({ t: 'next' }); await sleep(100);
  ok(h.last.g.round === rr && h.last.g.phase === 'result', 'poker: no next round after match over');
  ok(!(await until(() => h.last.g.round !== rr, 1500)), 'poker: no auto-deal after match over');
  let bad = false; try { const [q] = await room(2, 'poker', { target: 99 }); bad = !!(q && q.last && q.last.opts && q.last.opts.target === 99); } catch (e) {}
  ok(!bad, 'poker: out-of-range target rejected');
  [h, j].forEach(c => c.ws.close());
}

async function testHitOpts() {
  console.log('--- Hit & Stay options');
  const [a, b] = await room(2, 'hit', { chips: 50, limitMin: 10, limitMax: 10, ante: 2, anteEvery: 0 });
  a.send({ t: 'start' }); await sleep(120);
  const g = a.last.g;
  ok(g.limit === 10 && g.ante === 2, 'hit opts: fixed limit and ante applied');
  ok(g.seats[0].chips === 48 && g.seats[1].chips === 48, 'hit opts: starting chips applied (50 minus ante 2)');
  [a, b].forEach(c => c.ws.close());
  const [c1, c2] = await room(2, 'hit', { counter: 0, auto: 1, turn: 20 });
  c1.send({ t: 'start' }); await sleep(120);
  ok(c1.last.g.cfg.counter === false && c1.last.g.cfg.auto === true && c1.last.g.total === 20000, 'hit opts: counter off, auto-mark on, 20s turn exposed in view');
  [c1, c2].forEach(c => c.ws.close());
}

(async () => {
  await new Promise(r => server.listening ? r() : server.on('listening', r));
  PORT = server.address().port;
  const bad = client(); await bad.open; bad.send({ t: 'create', game: 'nope' }); bad.send({ t: 'join', code: 'ZZZZ' }); bad.send({ t: 'act', a: 'x' }); await sleep(100);
  ok(bad.errs.length === 3, 'bad requests produce errors (' + bad.errs.length + ')'); bad.ws.close();
  const xs = client(); await xs.open; xs.send({ t: 'create', game: 'hit', name: '<img src=x onerror=1>&"\'' }); await sleep(80);
  ok(!/[<>&"']/.test(xs.last.seats[0].name), 'names are sanitized (' + xs.last.seats[0].name + ')');
  xs.send({ t: 'opt', k: 'level', v: 7 }); await sleep(30); ok(xs.last.opts.level === 0, 'invalid option ignored');
  xs.send({ t: 'opt', k: 'level', v: 1 }); await sleep(30); ok(xs.last.opts.level === 1, 'host can change option');
  xs.ws.close();
  await testHit(); await testWall(); await testLink(); await testPoker(); await testHitOpts(); await testGrad();
  await sleep(300);
  console.log('rooms left: ' + rooms.size);
  console.log(fail ? 'FAILED ' + fail : 'ALL PASSED'); process.exit(fail ? 1 : 0);
})();

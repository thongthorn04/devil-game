'use strict';
const { createGame, check } = require('../games/gradient.js');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
ok(check([0, 0, 1, 1, 2, 2, 3]) === null, 'gradient: valid set accepted');
ok(check([0, 0, 1, 1, 2, 2]) === 'count' && check([1, 0, 2, 3, 4, 5, 6]) === 'order' && check([0, 0, 0, 1, 1, 2, 2]) === 'dup' && check([3, 4, 5, 6, 7, 8, 9]) === 'sum' && check([0, 1, 2, 3, 4, 5, 10]) === 'range', 'gradient: invalid sets rejected (count/order/dup/sum/range)');
ok(check([2, 3, 4, 4, 5, 6, 6]) === null && check([3, 3, 4, 4, 5, 6, 6]) === 'sum', 'gradient: sum cap is 30 inclusive');
const G = createGame(); G.init();
ok(!G.submit(0, [5, 5, 5]) && G.S.phase === 'setup', 'gradient: bad submit ignored');
ok(G.submit(0, [0, 0, 1, 1, 2, 2, 3]) && !G.submit(0, [0, 0, 1, 1, 2, 2, 3]), 'gradient: submit once');
ok(G.S.phase === 'setup' && G.view(1).cups === null && G.view(0).ready[0], 'gradient: waits for the other side; hidden cups');
G.submit(1, [1, 1, 2, 2, 3, 3, 4]); ok(G.S.phase === 'play', 'gradient: both ready -> play');
const L = G.S.leader, F = 1 - L;
ok(!G.choose(F, 0), 'gradient: follower cannot pick first');
G.choose(L, 3); const vF = G.view(F);
const oppStr = (L === 0 ? [0, 0, 1, 1, 2, 2, 3] : [1, 1, 2, 2, 3, 3, 4]).join(',');
ok(vF.opPick === 3 && vF.opLeft.join() === '2,2,2,1' && !JSON.stringify(vF).includes(oppStr), 'gradient: follower sees only the colour');
ok(!G.choose(L, 0) && G.choose(F, 6) && G.S.phase === 'reveal', 'gradient: both picked -> reveal');
const h = G.S.hist[0]; ok(h.v[L] === G.S.cups[L][3] && h.v[F] === G.S.cups[F][6], 'gradient: result compares picked coins');
ok(G.view(F).opLeft.join() === '2,2,2,0', 'gradient: used colour removed from opponent summary');
G.ackNext(0); ok(G.S.phase === 'reveal', 'gradient: needs both acks'); G.ackNext(1);
ok(G.S.phase === 'play' && G.S.round === 1 && G.S.leader === G.S.nextLeader, 'gradient: next round, winner leads');
// หมดเวลา
{ const g = createGame(); g.init(); g.submit(0, [0, 0, 1, 1, 2, 2, 3]); g.timeout();
  ok(g.S.phase === 'play' && g.S.ready[1] && !require('../games/gradient.js').check(g.S.cups[1]), 'gradient: setup timeout fills a valid random set for the side not ready');
  const t = g.turnP(); g.timeout(); ok(g.S.pick[t] != null && g.turnP() !== t, 'gradient: pick timeout chooses a random cup');
  g.timeout(); ok(g.S.phase === 'reveal', 'gradient: both picks done -> reveal'); ok(!g.timeout(), 'gradient: no timeout action during reveal'); }
// เล่นด้วยบอททั้งคู่จนจบแมตช์
let matches = 0, draws = 0, maxGames = 0;
for (let n = 0; n < 40; n++) {
  const g = createGame(); g.init(); let guard = 0;
  while (g.S.phase !== 'matchEnd' && guard++ < 400) {
    const s = g.S;
    if (s.phase === 'setup') { for (const p of [0, 1]) if (!s.ready[p]) g.submit(p, g.botSetup(n % 2)); }
    else if (s.phase === 'play') { const p = g.turnP(); if (!g.choose(p, g.botPick(p, p))) throw new Error('bad bot pick'); }
    else g.forceAck();
  }
  if (g.S.phase === 'matchEnd') matches++;
  maxGames = Math.max(maxGames, g.S.game);
}
ok(matches === 40, 'gradient: bot vs bot always finishes the match (max games ' + maxGames + ')');
// บอทยากควรชนะบอทง่ายบ่อยกว่า
let hard = 0, N = 60;
for (let n = 0; n < N; n++) {
  const g = createGame(); g.init(); let guard = 0;
  while (g.S.phase !== 'matchEnd' && guard++ < 400) {
    const s = g.S;
    if (s.phase === 'setup') { for (const p of [0, 1]) if (!s.ready[p]) g.submit(p, g.botSetup(p === 1 ? 1 : 0)); }
    else if (s.phase === 'play') { const p = g.turnP(); g.choose(p, g.botPick(p, p === 1 ? 1 : 0)); }
    else g.forceAck();
  }
  if (g.S.wins[1] > g.S.wins[0]) hard++;
}
console.log('hard bot match wins vs easy:', hard + '/' + N);
ok(hard / N > 0.55, 'gradient: hard bot beats easy bot more often than not');
process.exit(bad ? 1 : 0);

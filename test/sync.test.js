'use strict';
// ตรวจว่าเอนจินที่ฝังใน public/index.html (โหมดเล่นกับคอม/ออฟไลน์) ตรงกับ games/*.js ที่เซิร์ฟเวอร์ใช้จริง
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
const wall = fs.readFileSync(path.join(__dirname, '..', 'games', 'wall.js'), 'utf8').trim();
ok(html.includes(wall), 'wall engine embedded in index.html is identical to games/wall.js');
const grad = fs.readFileSync(path.join(__dirname, '..', 'games', 'gradient.js'), 'utf8').trim();
ok(html.includes(grad), 'gradient engine embedded in index.html is identical to games/gradient.js');
let hit = fs.readFileSync(path.join(__dirname, '..', 'games', 'hit.js'), 'utf8').replace("'use strict';\n", '').replace('module.exports = { createGame };', 'return { createGame };').trim();
const norm = s => s.replace(/\s+/g, ' ');
ok(norm(html).includes(norm(hit)), 'hit engine embedded in index.html is identical to games/hit.js');
process.exit(bad ? 1 : 0);

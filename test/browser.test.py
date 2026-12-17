"""ทดสอบบนเบราว์เซอร์จริง (Chrome + Playwright) หลายหน้าต่างเล่นกันผ่านเซิร์ฟเวอร์จริง ครบ 4 เกม
รัน: python3 test/browser.test.py   (ต้องมี playwright และ Chrome; ตั้ง CHROME=/path ถ้าไม่ใช่ /usr/bin/google-chrome)"""
import os, subprocess, sys, time, re
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('SHOTS', '/tmp/shots'); os.makedirs(SHOTS, exist_ok=True)
env = dict(os.environ, PORT='3917', TURN_MS='20000', BOT_MS='200', NEXT_MS='1500', WALL_BOT_MS='200', POKER_RESULT_MS='60000')
srv = subprocess.Popen(['node', 'server.js'], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
time.sleep(0.8)
BASE = 'http://127.0.0.1:3917/'
fails = []; errors = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)

def newpage(ctx, name):
    pg = ctx.new_page(); pg.set_default_timeout(8000)
    pg.on('pageerror', lambda e: errors.append(name + ': ' + str(e)))
    pg.on('console', lambda m: errors.append(name + ' console: ' + m.text) if m.type == 'error' and 'favicon' not in m.text and 'fonts' not in m.text and 'ERR_' not in m.text else None)
    return pg

def create_room(pg, name, game_title):
    pg.goto(BASE); pg.click('#netBtn')
    pg.fill('#netCard input[type=text]', name)
    pg.click('#netCard .ng:has-text("%s")' % game_title)
    pg.click('#netCard button.primary:has-text("สร้างห้อง")')
    pg.wait_for_selector('#netCard .ncode b')
    return pg.inner_text('#netCard .ncode b').strip()

def join_room(pg, code, name):
    pg.goto(BASE + '?r=' + code)
    pg.wait_for_selector('#netCard input.codein')
    ok(pg.input_value('#netCard input.codein') == code, 'invite link prefills room code ' + code)
    pg.fill('#netCard input[type=text] >> nth=0', name)
    pg.click('#netCard button.primary:has-text("เข้าห้อง")')
    pg.wait_for_selector('#netCard .ncode b')

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    # ---------- CSP: หน้าจริงต้องทำงานได้ภายใต้ Content-Security-Policy ที่เซิร์ฟเวอร์ส่งมา ----------
    cc = b.new_context(); cp = cc.new_page(); csp = []
    cp.on('console', lambda m: csp.append(m.text) if 'Content Security Policy' in m.text else None)
    cp.on('pageerror', lambda e: csp.append(str(e)))
    resp = cp.goto(BASE); cp.click('#netBtn'); cp.wait_for_selector('#netCard .ng'); cp.keyboard.press('Escape'); cp.click('#tabPoker'); cp.click('#tabWall')
    ok('script-src' in (resp.headers.get('content-security-policy') or ''), 'server sends a Content-Security-Policy header')
    ok(not csp, 'page runs under the CSP with no violations ' + str(csp[:2])); cc.close()
    # ---------- Hit & Stay ----------
    c1 = b.new_context(bypass_csp=True, viewport={'width': 1000, 'height': 1000}); c2 = b.new_context(bypass_csp=True, viewport={'width': 1000, 'height': 1000})
    a = newpage(c1, 'hitA'); bb = newpage(c2, 'hitB')
    code = create_room(a, 'แอน', 'Hit & Stay'); ok(re.fullmatch('[A-Z2-9]{4}', code) is not None, 'hit: room code ' + code)
    join_room(bb, code, 'บอล')
    a.wait_for_function("document.querySelectorAll('#netCard .nseat').length===2")
    a.click('#netCard button:has-text("+ เพิ่มบอท")'); a.click('#netCard button.primary:has-text("เริ่มเกม")')
    a.wait_for_selector('#hsMount .pickme'); bb.wait_for_selector('#hsMount .pickme')
    ok(a.evaluate("document.body.classList.contains('net-on')") and a.evaluate("document.getElementById('tabLink').disabled"), 'hit: other tabs locked while in room')
    ok(a.is_visible('#netBar') and 'ห้อง ' + code in a.inner_text('#netBar'), 'hit: room bar shows code')
    a.screenshot(path=SHOTS + '/hit_pick.png')
    a.click('#hsMount .pickme >> nth=0'); bb.click('#hsMount .pickme >> nth=1')
    a.wait_for_function("document.querySelector('#hsMount .banner') && /เดิมพัน/.test(document.querySelector('#hsMount .banner').textContent)")
    # คนอื่นไม่เห็นไพ่คว่ำของเรา: ฝั่ง B ไม่ควรมีตัวเลขในไพ่คว่ำของ A (นับ .pc.back ที่มี ? ในที่นั่งอื่น)
    other = bb.evaluate("[...document.querySelectorAll('#hsMount .seat:not(.me) .pc.back')].every(e=>e.textContent==='?')")
    ok(other, 'hit: other players hidden cards show "?" in the browser')
    for i in range(60):
        for pg in (a, bb):
            btn = pg.query_selector('#hsMount .controls button.primary')
            if btn and btn.is_enabled() and not btn.is_hidden():
                try: btn.click(timeout=300)
                except Exception: pass
        time.sleep(0.15)
        if 'ชนะ' in a.inner_text('#hsMount .controls .msg') or 'รอบ' in a.inner_text('#hsMount .center .mute'): break
    a.screenshot(path=SHOTS + '/hit_table.png')
    ok(a.query_selector('#hsMount .timer') is not None, 'hit: timer bar rendered online')
    # ออกจากห้อง
    a.click('#netBar button.danger:has-text("ออก")'); a.wait_for_function("!document.body.classList.contains('net-on')")
    ok(a.evaluate("!document.getElementById('tabLink').disabled"), 'hit: leaving room restores tabs + offline mode')
    ok(a.is_visible('#hsMount .seat') , 'hit: offline game table back after leaving')
    c1.close(); c2.close()

    # ---------- เกมกำแพง ----------
    c1 = b.new_context(bypass_csp=True, viewport={'width': 1000, 'height': 1000}); c2 = b.new_context(bypass_csp=True, viewport={'width': 1000, 'height': 1000})
    a = newpage(c1, 'wallA'); bb = newpage(c2, 'wallB')
    code = create_room(a, 'แอน', 'เกมกำแพง'); join_room(bb, code, 'บอล')
    a.wait_for_function("document.querySelectorAll('#netCard .nseat').length===2")
    a.click('#netCard button.primary:has-text("เริ่มเกม")')
    a.wait_for_selector('#viewWall:not([hidden]) #wB rect'); bb.wait_for_selector('#viewWall:not([hidden]) #wB rect')
    ok('คุณคือฝั่งแดง' in a.inner_text('#wMsg') and 'คุณคือฝั่งน้ำเงิน' in bb.inner_text('#wMsg'), 'wall: each player told their colour')
    ok('รอ' in bb.inner_text('#wMsg'), 'wall: non-turn player sees waiting message')
    ok(not a.is_visible('#viewWall .wrow'), 'wall: local settings hidden online')
    # วางหมากตาม (ฝั่ง 0,1,1,0 ...) โดยคลิกช่องที่ตรงกับ index
    def tap(pg, i):
        pg.evaluate("(i)=>{const N=WallGame.G.S.N;const r=document.querySelectorAll('#wB rect')[0];}", i)
        box = pg.evaluate("(i)=>{const S=WallGame.G.S;const svg=document.getElementById('wB');const rc=svg.getBoundingClientRect();const vb=svg.viewBox.baseVal;const sc=rc.width/vb.width;const x=((i%S.N)*50+25-vb.x)*sc+rc.left;const y=(Math.floor(i/S.N)*50+25-vb.y)*sc+rc.top;return [x,y];}", i)
        pg.mouse.click(box[0], box[1])
    order = [(a, 0), (bb, 48), (bb, 6), (a, 42)]
    for pg, i in order: tap(pg, i); time.sleep(0.25)
    a.wait_for_function("WallGame.G.S.pieces.length===4")
    ok(bb.evaluate("WallGame.G.S.pieces.length") == 4, 'wall: both browsers see 4 pieces placed (synced)')
    a.screenshot(path=SHOTS + '/wall.png')
    a.click('#netBar button.danger:has-text("ออก")'); a.wait_for_function("!document.body.classList.contains('net-on')")
    ok(a.evaluate("WallGame.G.S.pieces.length") == 0, 'wall: offline board reset after leaving room')
    c1.close(); c2.close()

    # ---------- Soul Link ----------
    c1 = b.new_context(bypass_csp=True, viewport={'width': 900, 'height': 1100}); c2 = b.new_context(bypass_csp=True, viewport={'width': 900, 'height': 1100})
    a = newpage(c1, 'linkA'); bb = newpage(c2, 'linkB')
    code = create_room(a, 'แอน', 'Soul Link'); join_room(bb, code, 'บอล')
    a.wait_for_function("document.querySelectorAll('#netCard .nseat').length===2")
    for n, v in enumerate(['5', '2', '60', '120']):   # size, pairs, place, verify (ห้องวาดใหม่ทุกครั้ง จึงค้นหาใหม่ทุกรอบ)
        a.fill('#netCard input[type=number] >> nth=%d' % n, v); a.press('#netCard input[type=number] >> nth=%d' % n, 'Tab'); time.sleep(0.15)
    time.sleep(0.3)
    ok(bb.evaluate("NET.room.opts.size") == 5 and bb.evaluate("NET.room.opts.pairs") == 2, 'link: host options reach the other player')
    ok(not bb.query_selector('#netCard input[type=number]').is_enabled(), 'link: non-host cannot edit options')
    a.click('#netCard button.primary:has-text("เริ่มเกม")')
    a.wait_for_selector('#viewLink:not([hidden]) svg#board circle'  , state='attached') if False else None
    a.wait_for_function("SoulLink.G && SoulLink.G.size===5 && SoulLink.G.phase==='place'"); bb.wait_for_function("SoulLink.G && SoulLink.G.size===5")
    ok(a.evaluate("document.getElementById('slSet').offsetParent===null"), 'link: local settings hidden online')
    ok('ผู้เล่นคนที่ 1' not in a.inner_text('#pl0n') and 'แอน' in a.inner_text('#pl0n') and 'บอล' in a.inner_text('#pl1n'), 'link: real player names shown')
    place = lambda pg, r, c: pg.evaluate("([r,c])=>SoulLink.placeAt(r,c)", [r, c])
    place(bb, 0, 0); time.sleep(0.2); ok(a.evaluate("SoulLink.G.pts.length") == 0, 'link: out-of-turn click does nothing')
    place(a, 0, 0); time.sleep(0.25); place(bb, 1, 0); time.sleep(0.25); place(bb, 4, 0); time.sleep(0.25); place(a, 4, 4); time.sleep(0.4)
    a.wait_for_function("SoulLink.G.phase==='verify'"); bb.wait_for_function("SoulLink.G.phase==='verify'")
    ok(a.evaluate("SoulLink.G.verifier") == 0 and bb.evaluate("SoulLink.G.challenger") == 1, 'link: verify phase roles synced')
    ok(a.evaluate("!document.getElementById('giveupBtn').disabled") and bb.evaluate("document.getElementById('giveupBtn').disabled"), 'link: only verifier can give up')
    def draw(pg, cells):
        pg.evaluate("([r,c])=>SoulLink.startDraw(r,c)", cells[0])
        for r, c in cells[1:]: pg.evaluate("([r,c])=>SoulLink.dragTo(r,c)", [r, c])
        pg.evaluate("SoulLink.checkWin()")
    draw(a, [(0,0),(0,1),(0,2),(1,2),(1,1),(1,0)]); time.sleep(0.5)
    ok(bb.evaluate("Object.keys(SoulLink.G.paths).length") == 1 and bb.evaluate("SoulLink.G.paths.A.length") == 6, 'link: opponent watches the path being drawn')
    draw(a, [(4,0),(3,0),(3,1),(3,2),(3,3),(3,4),(4,4)]); time.sleep(0.6)
    a.wait_for_function("SoulLink.G.phase==='over'"); bb.wait_for_function("SoulLink.G.phase==='over'")
    ok(a.is_visible('#overlay.show') and bb.is_visible('#overlay.show'), 'link: both players see the result overlay')
    ok('แอน' in a.inner_text('#ovTitle') or 'แอน' in a.inner_text('#ovText'), 'link: winner is the verifier (' + a.inner_text('#ovTitle') + ')')
    a.screenshot(path=SHOTS + '/link_over.png')
    ok(a.inner_text('#ovBtn').strip() in ('กลับห้องรอ / เล่นใหม่', 'Back to lobby') and bb.inner_text('#ovBtn').strip() in ('ปิด', 'Close'), 'link: overlay buttons differ for host / guest')
    a.click('#ovBtn'); a.wait_for_selector('#netCard .ncode b')   # host กลับห้องรอ -> เปิดแผงห้อง
    ok(a.evaluate("NET.room.status") == 'lobby', 'link: host returns room to lobby')
    c1.close(); c2.close()

    # ---------- Poker Memory ----------
    cs = [b.new_context(bypass_csp=True, viewport={'width': 1100, 'height': 1100}) for _ in range(3)]
    pa, pb, pc = newpage(cs[0], 'pkA'), newpage(cs[1], 'pkB'), newpage(cs[2], 'pkC')
    code = create_room(pa, 'แอน', 'Poker Memory'); join_room(pb, code, 'บอล'); join_room(pc, code, 'คิม')
    pa.wait_for_function("document.querySelectorAll('#netCard .nseat').length===3")
    for n, v in enumerate(['8', '15']):
        pa.fill('#netCard input[type=number] >> nth=%d' % n, v); pa.press('#netCard input[type=number] >> nth=%d' % n, 'Tab'); time.sleep(0.15)
    pa.click('#netCard button:has-text("+ เพิ่มบอท")'); time.sleep(0.2)
    pa.click('#netCard button.primary:has-text("เริ่มเกม")')
    for pg in (pa, pb, pc): pg.wait_for_function("PK_STATE()") if False else pg.wait_for_selector('#viewPoker:not([hidden]) #pkGrid .card:not(.down)')
    ok(pa.evaluate("document.querySelectorAll('#pkGrid .card:not(.down)').length") == 16, 'poker: 16 face-up cards during memorize')
    same = [pg.inner_text('#pkGrid') for pg in (pa, pb, pc)]
    ok(same[0] == same[1] == same[2], 'poker: all players see identical cards')
    ok(pa.is_visible('#pkNet') and 'รอบที่ 1' in pa.inner_text('#pkNet'), 'poker: round/score strip visible')
    pa.screenshot(path=SHOTS + '/poker_mem.png')
    for pg in (pa, pb, pc): pg.click('#pkReady')
    for pg in (pa, pb, pc): pg.wait_for_selector('#pkGrid .card.down')
    ok(pa.evaluate("document.querySelectorAll('#pkGrid .card:not(.down)').length") == 0 and '"mem":[' not in pa.evaluate("JSON.stringify(NET.room.g)").replace('"mem":null', ''), 'poker: cards turned face down and not present in client data')
    def pickcards(pg, i, j):
        pg.click('#pkGrid .card.down >> nth=%d' % i); pg.click('#pkGrid .card.down >> nth=%d' % j); pg.click('#pkConfirm')
    pickcards(pa, 0, 5); pickcards(pb, 3, 9)
    pc.wait_for_function("document.getElementById('pkNet').textContent.includes('เลือกแล้ว')")
    ok('เลือกแล้ว' in pc.inner_text('#pkNet') and not pc.is_visible('#pkResult'), 'poker: others confirmations shown, results still hidden')
    ok(pa.evaluate("document.getElementById('pkConfirm').disabled") and 'รอ' in pa.inner_text('#pkConfirm'), 'poker: confirmed player waits (button locked)')
    pickcards(pc, 7, 12)
    for pg in (pa, pb, pc): pg.wait_for_selector('#pkResult:not([hidden]) .pkres')
    ok(pa.evaluate("document.querySelectorAll('#pkResult .pkres .r').length") == 4, 'poker: result lists all 4 players (3 humans + bot)')
    ok(pa.is_visible('#pkDeal') and not pb.is_visible('#pkDeal'), 'poker: only host can deal next round')
    pa.screenshot(path=SHOTS + '/poker_result.png')
    pa.click('#pkDeal'); pb.wait_for_function("document.getElementById('pkNet').textContent.includes('รอบที่ 2')")
    ok(True, 'poker: next round dealt')
    # รีเฟรชหน้าแล้วกลับเข้าห้องเดิมที่นั่งเดิม
    pb.reload(); pb.wait_for_function("NET.room && NET.room.you===1", timeout=8000)
    ok(pb.evaluate("NET.room.you") == 1, 'poker: refresh reconnects to the same seat')
    for c in cs: c.close()
    # ---------- ออฟไลน์: เปิดเป็นไฟล์ตรงๆ (ไม่มีเซิร์ฟเวอร์) ต้องเล่นกับคอมได้ครบทุกเกม ----------
    fc = b.new_context(bypass_csp=True, viewport={'width': 1000, 'height': 1000}); fp = newpage(fc, 'file')
    fp.goto('file://' + ROOT + '/public/index.html')
    fp.click('#tabHit'); fp.wait_for_selector('#hsMount .pickme'); fp.click('#hsMount .pickme >> nth=0'); fp.wait_for_selector('#hsMount .controls')
    ok(fp.evaluate("HitStay.G().H.seats.length") == 5, 'offline(file): Hit & Stay vs 4 computers works')
    fp.click('#tabWall'); ok(fp.evaluate("document.querySelectorAll('#wB rect').length") > 40, 'offline(file): wall game board draws')
    fp.click('#tabPoker'); fp.click('#pkDeal'); fp.wait_for_selector('#pkGrid .card:not(.down)')
    ok(fp.evaluate("document.querySelectorAll('#pkGrid .card').length") == 16, 'offline(file): Poker Memory deals 16 cards')
    fp.click('#tabLink'); ok(fp.evaluate("SoulLink.G.phase") == 'place', 'offline(file): Soul Link ready vs computer')
    fp.click('#netBtn'); fp.click('#netCard button.primary:has-text("สร้างห้อง")')
    fp.wait_for_selector('#netCard .nerr'); ok('เซิร์ฟเวอร์' in fp.inner_text('#netCard .nerr'), 'offline(file): online button explains a server address is needed')
    fc.close()
    b.close()

srv.terminate()
print('page errors:', errors if errors else 'none')
ok(not errors, 'no browser errors')
print('FAILED %d' % len(fails) if fails else 'ALL PASSED'); sys.exit(1 if fails else 0)

from playwright.sync_api import sync_playwright
import json
src=open('tools/mock-room.js').read()
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width':1000,'height':640})
    ctx.add_init_script(src)
    errs=[]
    pages=[]
    for nm in ['Host','Guest']:
        pg=ctx.new_page(); pg.on('pageerror', lambda e, nm=nm: errs.append(nm+': '+str(e)))
        pg.goto('http://localhost:8765/index.html?lowfx=1&autoplay=1'); pages.append(pg)
    A,B=pages
    for pg,nm,cls in [(A,'Host','guard'),(B,'Guest','medic')]:
        pg.wait_for_selector('#title.show', timeout=60000)
        pg.wait_for_function("() => !document.getElementById('bOnline').disabled && document.getElementById('onlineNote').textContent.includes('Up to 4')", timeout=60000)
        pg.click('#bOnline'); pg.fill('#codeIn','TEST'); pg.fill('#nameIn2',nm); pg.click('#bJoin')
        pg.wait_for_selector('#lobby.show', timeout=20000)
        pg.click(f'#classPick2 .cls[data-c={cls}]')
    B.check('#readyIn')
    A.wait_for_timeout(2500)
    print('A lobby:', A.inner_text('#lobbyList').replace('\n',' | '))
    print('B lobby:', B.inner_text('#lobbyList').replace('\n',' | '))
    print('A host visible:', A.is_visible('#bStart'), 'B host visible:', B.is_visible('#bStart'))
    A.screenshot(path='/tmp/mpA_lobby.png')
    starter = A if A.is_visible('#bStart') else B
    starter.click('#bStart')
    for pg in pages: pg.wait_for_function("() => window.__game && window.__game.t > 36", timeout=200000, polling=200)
    q="() => { const g=window.__game; return {me:g.me, members:g.members.map(m=>m.name+(m.bot?'(bot)':'')), t:+g.t.toFixed(1), boss:Math.round(g.bossHp()), pos:g.st.map(s=>[+s.x.toFixed(1),+s.z.toFixed(1),Math.round(s.hp)]), lb:Math.round(g.lbGauge()), diff:g.diffId, healed:g.st.map(s=>Math.round(s.healed)), hurt:g.hurtLog, psize: JSON.stringify({...g._pack(g.me), b: g.s.ownsBots ? g.members.map((m,i)=>m.bot?[i,g._pack(i)]:null).filter(Boolean):undefined}).length} }"
    print('A', json.dumps(A.evaluate(q))); print('B', json.dumps(B.evaluate(q)))
    A.evaluate('()=>{window.__game.st[0].hp=40}'); A.wait_for_timeout(5000)
    print('heal check: host hp', A.evaluate('()=>Math.round(window.__game.st[0].hp)'), 'guest healed', B.evaluate('()=>Math.round(window.__game.st[1].healed)'))
    A.screenshot(path='/tmp/mpA.png'); B.screenshot(path='/tmp/mpB.png')
    print(errs[:10])
    b.close()

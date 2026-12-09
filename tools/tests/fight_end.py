import sys, json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width':1280,'height':760})
    pg.goto(sys.argv[1]); pg.wait_for_timeout(int(sys.argv[2])*1000)
    print(pg.evaluate("() => { const g=window.__game; return {t:g.t, over:g.over, hp:g.bossHp(), max:g.maxBossHp, st:g.st.map(s=>[s.hp,s.down,Math.round(s.dm),s.hits,s.deaths,s.lastHitBy]), enrage:g.enrageAt, adds:[...g.adds.values()].map(a=>[a.dead,a.arrived])} }"))
    pg.screenshot(path=sys.argv[3])
    b.close()

from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8765/index.html?lowfx=1'); pg.wait_for_selector('#title.show', timeout=60000); pg.wait_for_timeout(800)
    pg.screenshot(path='/tmp/m_title.png')
    pg.goto('http://localhost:8765/index.html?auto=call&autocall=1&autoplay=1&seed=demo&lowfx=1')
    pg.wait_for_function("() => window.__game && window.__game.t >= 23.2", timeout=200000, polling=200)
    pg.screenshot(path='/tmp/m_fight.png'); print(errs)
    b.close()

import sys
from playwright.sync_api import sync_playwright
url=sys.argv[1]; times=[float(x) for x in sys.argv[2].split(',')]; prefix=sys.argv[3]
w,h=(int(sys.argv[4]),int(sys.argv[5])) if len(sys.argv)>5 else (1280,760)
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    mob = len(sys.argv) > 6 and sys.argv[6] == 'touch'
    pg = b.new_page(viewport={'width':w,'height':h}, has_touch=mob, is_mobile=mob, device_scale_factor=2 if mob else 1)
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(url)
    for i,tt in enumerate(times):
        pg.wait_for_function(f"() => window.__game && window.__game.t >= {tt}", timeout=400000, polling=100)
        pg.screenshot(path=f'{prefix}{i}.png'); print('shot', i, pg.evaluate("()=>window.__game.t"))
    print(errs)
    b.close()

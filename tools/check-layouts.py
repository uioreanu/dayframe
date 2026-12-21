"""Browser smoke checks. Install Playwright and use an installed Chrome browser."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(root / 'docs')))
Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    for width, height in [(320, 740), (360, 800), (390, 844), (412, 915), (800, 360), (960, 620), (1280, 800)]:
        page = browser.new_page(viewport={'width': width, 'height': height})
        page.set_default_timeout(5000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith('http://127.0.0.1:') else route.abort())
        page.goto(f'http://127.0.0.1:{server.server_port}/index.html')
        page.locator('#clock').wait_for()
        for layout in ['full', 'numbers']:
            if layout == 'numbers':
                page.locator('#toggle-layout').click()
            assert page.locator('body').get_attribute('data-layout') == layout
            size = page.evaluate('({width:innerWidth, scroll:document.documentElement.scrollWidth})')
            if size['scroll'] > width + 1:
                print(page.evaluate('Array.from(document.querySelectorAll("body *")).filter(e=>e.getBoundingClientRect().right>innerWidth+1 && getComputedStyle(e).position!=="absolute").map(e=>({tag:e.tagName,id:e.id,cls:e.className,right:e.getBoundingClientRect().right})).slice(0,20)'))
            assert size['scroll'] <= width + 1, (width, height, layout, size)
            assert page.locator('#transit-card').is_visible()
            assert page.locator('#s3-boarding').count() == 0
            page.locator('#configure').click()
            if page.locator('details.route-settings').get_attribute('open') is None:
                page.get_by_text('Boarding stops and access times', exact=True).click()
            page.locator('#[route removed]-boarding').fill('[private stop removed]')
            page.locator('#cancel').click()
            page.locator('#open-privacy').click()
            assert page.locator('#privacy-overlay').is_visible()
            page.keyboard.press('Escape')
            assert page.locator('#privacy-overlay').is_hidden()
            if width == 390:
                page.screenshot(path=str(root / f'docs/screenshots/phone-{layout}.png'), full_page=True)
        assert not errors, errors
        print(f'{width}x{height}: both views, settings and privacy passed')
        page.close()
    store = root / 'docs/store-assets'
    store.mkdir(exist_ok=True)
    for label, width, height in [('phone', 432, 768), ('tablet', 1280, 800)]:
        page = browser.new_page(viewport={'width': width, 'height': height})
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith('http://127.0.0.1:') else route.abort())
        page.goto(f'http://127.0.0.1:{server.server_port}/index.html')
        for layout in ['full', 'numbers']:
            if layout == 'numbers':
                page.locator('#toggle-layout').click()
            page.screenshot(path=str(store / f'{label}-{layout}.png'))
        page.close()
    icon = '<svg width="512" height="512" viewBox="0 0 48 48"><path fill="#173C35" d="M0 0h48v48H0z"/><path fill="#EDB47D" d="M8 25a16 16 0 0 1 32 0z"/><path stroke="#EBF3AB" stroke-width="2" d="M8 29h32M12 35h24M19 41h10"/></svg>'
    page = browser.new_page(viewport={'width': 512, 'height': 512})
    page.set_content('<style>body{margin:0}</style>' + icon)
    page.screenshot(path=str(store / 'icon-512.png'))
    page.set_viewport_size({'width': 1024, 'height': 500})
    page.set_content('<style>body{margin:0;background:#173c35;color:#fffdf6;font-family:Arial;display:flex;align-items:center;height:500px;gap:40px;padding:0 70px;box-sizing:border-box}svg{width:200px;height:200px;flex-shrink:0}h1{font-size:76px;margin:0 0 20px;letter-spacing:-3px}p{font-size:26px;margin:0;line-height:1.5}</style>' + icon + '<div><h1>Dayframe</h1><p>Your weather. Your journeys.<br>Your day at a glance.</p></div>')
    page.screenshot(path=str(store / 'feature-1024x500.png'))
    page.close()
    browser.close()
server.shutdown()

"""Run against a LOCAL R0 build: python check-browser.py [dist-r0-qa].
No external requests leave the browser, including the Telegram SDK.
Requires Playwright and a locally installed Chromium executable."""
import sys
import os
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright

root=Path(sys.argv[1] if len(sys.argv)>1 else 'dist-r0-qa').resolve()
assert (root/'index.html').is_file(),root
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}/'
try:
    with sync_playwright() as p:
        executable=os.getenv('CHROMIUM_PATH')
        opts={'args':['--no-sandbox']}
        if executable:
            opts['executable_path']=executable
        browser=p.chromium.launch(**opts)
        for query in ['', '?qa=1','?qa=0&r1=1','?r1=1']:
            page=browser.new_page(locale='ru-RU',reduced_motion='reduce')
            external=[]; errors=[]; missing=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('response',lambda r:missing.append(r.url) if r.status>=400 else None)
            def route(r):
                if not r.request.url.startswith(base):
                    external.append(r.request.url)
                    r.abort()
                else:
                    r.continue_()
            page.route('**/*',route)
            page.goto(base+query)
            assert page.locator('#export').is_visible()
            assert page.locator('#album,#sheet,#share').count()==0
            page.locator('#sound').click()
            page.locator('#flip').click()
            page.wait_for_function('window.__coinflipQA?.report().completed === 1')
            assert page.locator('h1').inner_text() in ['Орёл','Решка']
            page.locator('#lang').click()
            page.locator('#stage').click()
            page.wait_for_function('window.__coinflipQA?.report().completed === 2')
            assert page.locator('h1').inner_text() in ['Heads','Tails']
            assert page.evaluate('window.__coinflipQA.state().ads')=='qa-disabled'
            assert all(u.startswith('https://telegram.org/js/telegram-web-app.js?') for u in external),external
            assert not errors and not missing,(errors,missing)
            print(query or '(no query)',page.evaluate('window.__coinflipQA.report()'),'blocked external:',external)
            page.close()
        browser.close()
finally:
    server.shutdown()
    server.server_close()

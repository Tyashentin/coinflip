"""Private R1 QA in local Chromium. All non-local requests are intercepted.
Uses a fake Telegram SDK, not a live account, and no advertising or cloud writes.
Run: CHROMIUM_PATH=/usr/bin/chromium python check-r1-browser.py dist-r1-qa
"""
import os
import sys
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright

root = Path(sys.argv[1] if len(sys.argv) > 1 else "dist-r1-qa").resolve()
assert (root / "index.html").is_file(), root
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}/"
sdk_url = "https://telegram.org/js/telegram-web-app.js?"
mock = """(id) => {
  window.Telegram = {WebApp:{platform:'ios',initData:'mock',
    initDataUnsafe:id===null?{}:{user:{id,language_code:'ru'}},
    ready(){},expand(){},isVersionAtLeast(){return false;}}};
  window.dispatchEvent(new Event('focus'));
}"""
def flip(page):
    n = page.evaluate("__coinflipQA.report().completed")
    page.locator("#flip").click()
    page.wait_for_function("n => __coinflipQA.report().completed === n && !__coinflipQA.state().busy", arg=n + 1)
    assert page.locator("h1").inner_text() in ("Орёл", "Решка", "Орёл · Да", "Решка · Нет")
def skin(page):
    return page.locator("#coin").get_attribute("data-skin")
def album_count(page, n):
    assert page.locator("#album").inner_text().endswith(f"{n}/3")
def stored(page, identity):
    return page.evaluate("id => JSON.parse(localStorage.getItem('coinflip.r1.qa.v1.'+id))", identity)
def setup(browser, fail_art=False):
    page = browser.new_page(locale="ru-RU", reduced_motion="reduce")
    # Avoid a flaky second random unlock while keeping toss RNG unchanged.
    page.add_init_script("""(() => {
        const original=crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues=(values)=>{
            if(values instanceof Uint32Array){values.fill(0x90000000);return values;}
            return original(values);
        };
    })()""")
    external, local, errors = [], [], []
    page.on("pageerror", lambda err: errors.append(str(err)))
    def route(r):
        url = r.request.url
        if url.startswith(sdk_url):
            external.append(url)
            r.fulfill(status=200, content_type="application/javascript", body="// intentionally empty: SDK simulated later")
        elif not url.startswith(base):
            external.append(url)
            r.abort()
        else:
            local.append(url)
            if fail_art and url.endswith("/skins/1.webp"):
                r.abort()
            else:
                r.continue_()
    page.route("**/*", route)
    page.goto(base)
    page.locator("#sound").click()
    assert page.locator("#share").count() == 0
    assert page.evaluate("__coinflipQA.state().ads") == "qa-disabled"
    return page, external, local, errors
def clean(page, external, errors):
    assert not errors, errors
    assert external and all(x.startswith(sdk_url) for x in external), external
    assert page.evaluate("__coinflipQA.state().ads") == "qa-disabled"
    page.close()

try:
    with sync_playwright() as p:
        opts = {"args": ["--no-sandbox"]}
        if os.getenv("CHROMIUM_PATH"):
            opts["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**opts)
        print("Chromium", browser.version)
        page, external, local, errors = setup(browser)
        album_count(page, 1)
        assert skin(page) == "gold"
        for _ in range(3):
            flip(page)
        album_count(page, 2)
        assert not any(x.endswith("/skins/1.webp") for x in local), local
        page.locator("#album").click()
        page.locator("#choices button").filter(has_text="Выбрать").click()
        chosen = skin(page)
        assert chosen in ("goose", "cat")
        page.wait_for_function("performance.getEntriesByType('resource').some(x=>x.name.endsWith('/skins/1.webp'))")
        guest = stored(page, "local")
        page.reload()
        page.locator("#sound").click()
        assert skin(page) == chosen
        album_count(page, 2)
        page.evaluate(mock, 123)
        album_count(page, 1)
        assert skin(page) == "gold"
        flip(page)
        flip(page)
        # Identity change in the very same JS task as launch: no timing race.
        page.evaluate("""() => {
            __coinflipQA.flip();
            Telegram.WebApp.initDataUnsafe.user.id=456;
            window.dispatchEvent(new Event('focus'));
        }""")
        page.wait_for_function("__coinflipQA.report().completed === 3 && !__coinflipQA.state().busy")
        assert stored(page, "123")["used"] == 3
        assert len(stored(page, "123")["unlocked"]) == 2
        assert stored(page, "456") is None and stored(page, "local") == guest
        album_count(page, 1)
        page.evaluate(mock, 123)
        album_count(page, 2)
        page.evaluate(mock, None)
        album_count(page, 1)
        for _ in range(3):
            flip(page)
        album_count(page, 2)
        assert stored(page, "local") == guest and stored(page, "456") is None
        assert "Аккаунт не определён" in page.locator("#rules").text_content()
        page.evaluate(mock, 456)
        album_count(page, 1)
        clean(page, external, errors)
        print("PASS: lazy artwork, first unlock, selection, reload, guest isolation, late SDK, switch mid-toss, unknown identity")
        page, external, local, errors = setup(browser, fail_art=True)
        for _ in range(3):
            flip(page)
        page.locator("#album").click()
        page.wait_for_function("document.querySelector('#rules').textContent.includes('Оформление недоступно')")
        assert page.locator("#choices button:disabled").count() == 2
        assert skin(page) == "gold"
        album_count(page, 2)
        page.locator("#close").click()
        flip(page)
        album_count(page, 2)
        assert skin(page) == "gold"
        clean(page, external, errors)
        print("PASS: art failure retains unlocked ID and gold flipping; only mocked SDK requests")
        browser.close()
finally:
    server.shutdown()
    server.server_close()

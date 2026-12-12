"""Check navigation in a built Flutter mock app with local Chrome and Python Playwright."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("web_build", type=Path)
    root = parser.parse_args().web_build.resolve()
    if not all((root / name).is_file() for name in ("index.html", "flutter_bootstrap.js", "main.dart.js")):
        parser.error("Pass the build/web directory from a Flutter web release build.")

    with ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticFiles, directory=str(root))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(channel="chrome")
                page = browser.new_page(viewport={"width": 390, "height": 844})
                page.goto(f"http://127.0.0.1:{server.server_port}", wait_until="domcontentloaded")
                page.locator("flt-semantics-placeholder").dispatch_event("click", timeout=45000)
                steps = [("카카오 로그인", "home"), ("옷장", "closet"), ("캘린더", "calendar"),
                         ("스타일믹스", "mix"), ("소셜피드", "feed"), ("홈", "home")]
                for label, route in steps:
                    page.get_by_role("button", name=re.compile(label)).first.click(timeout=20000)
                    expect(page).to_have_url(re.compile(f"/{route}$"), timeout=15000)
                    print(f"PASS /{route}", flush=True)
                browser.close()
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Runs the browser tests (tests/index.html) in headless Chrome and prints the result.

Usage:  python3 tests/run.py
Exit code 0 when every test passes. Set CHROME=/path/to/chrome if the browser is not found.
"""
import functools
import html
import http.server
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def find_chrome():
    candidates = [
        os.environ.get("CHROME"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
    ]
    return next((c for c in candidates if c and os.path.exists(c)), None)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    chrome = find_chrome()
    if not chrome:
        print("Chrome не найден. Укажите путь: CHROME=/path/to/chrome python3 tests/run.py")
        return 2

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = "http://127.0.0.1:%d/tests/index.html" % server.server_address[1]
    profile = tempfile.mkdtemp(prefix="akvarium-tests-")
    try:
        dom = subprocess.run(
            [chrome, "--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + profile,
             "--window-size=1200,800", "--virtual-time-budget=15000", "--dump-dom", url],
            capture_output=True, text=True, timeout=120,
        ).stdout
    except subprocess.TimeoutExpired:
        print("Браузер не ответил за 2 минуты — тесты зависли.")
        return 1
    finally:
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)

    found = re.search(r'<pre id="test-results"([^>]*)>(.*?)</pre>', dom, re.S)
    if not found:
        print("Страница тестов не загрузилась.")
        return 1
    status = re.search(r'data-status="(\w+)"', found.group(1))
    print(html.unescape(found.group(2)))
    if not status or status.group(1) != "pass":
        if status and status.group(1) == "running":
            print("\nТесты не успели завершиться.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""
Headless-Chrome driver for visual QA (works even when no browser window is visible).

Actions run in order; repeat them as needed:
    --nav URL          navigate (waits for load)
    --js CODE          evaluate JS in the page (await allowed; result printed as JSON)
    --wait MS          sleep
    --shot FILE.png    screenshot of the viewport (add --full before it for the full page)
    --size WxH         viewport size (default 1440x900; set before --nav)
    --allow-dir DIR    let a sandboxed (Flatpak) Chrome read DIR, e.g. to test file:// builds
    --cdp "METHOD {json}"  call a Chrome DevTools Protocol method and print the result, e.g.
                       --cdp Page.getInstallabilityErrors   or   --cdp 'Network.setCacheDisabled {"cacheDisabled": true}'

Examples:
    python3 tools/shot.py --nav "http://localhost:8000/" --wait 800 --shot /tmp/home.png
    python3 tools/shot.py --size 390x844 --nav "http://localhost:8000/#/play/flags?region=europe" \
        --js "document.querySelector('.choice').click()" --wait 600 --shot /tmp/flags.png

Console errors and uncaught exceptions from the page are printed as "[console.error] ..." lines.
Requires: Google Chrome/Chromium (native or Flatpak com.google.Chrome) and the `websocket-client` package.
"""
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket  # websocket-client


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def chrome_cmd(profile_dir, allow_dirs=()):
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        path = shutil.which(name)
        if path:
            return [path]
    if shutil.which("flatpak"):
        extra = [f"--filesystem={os.path.abspath(d)}:ro" for d in allow_dirs]
        return ["flatpak", "run", f"--filesystem={profile_dir}", *extra, "com.google.Chrome"]
    sys.exit("No Chrome/Chromium found")


class CDP:
    def __init__(self, ws_url):
        self.ws = websocket.create_connection(ws_url, timeout=60, suppress_origin=True)
        self.next_id = 0
        self.events = []

    def call(self, method, **params):
        self.next_id += 1
        mid = self.next_id
        self.ws.send(json.dumps({"id": mid, "method": method, "params": params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})
            self.handle_event(msg)

    def handle_event(self, msg):
        m = msg.get("method")
        p = msg.get("params", {})
        if m == "Runtime.consoleAPICalled" and p.get("type") in ("error", "warning", "assert"):
            text = " ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", []))
            print(f"[console.{p['type']}] {text}")
        elif m == "Runtime.exceptionThrown":
            d = p.get("exceptionDetails", {})
            desc = d.get("exception", {}).get("description") or d.get("text")
            print(f"[console.error] Uncaught: {desc}")
        elif m == "Log.entryAdded" and p.get("entry", {}).get("level") == "error":
            e = p["entry"]
            print(f"[console.error] {e.get('text')} {e.get('url', '')}")
        self.events.append(msg)

    def drain(self, seconds):
        end = time.time() + seconds
        self.ws.settimeout(0.1)
        while time.time() < end:
            try:
                self.handle_event(json.loads(self.ws.recv()))
            except websocket.WebSocketTimeoutException:
                pass
        self.ws.settimeout(60)

    def wait_load(self, timeout=20):
        end = time.time() + timeout
        self.ws.settimeout(0.2)
        while time.time() < end:
            try:
                msg = json.loads(self.ws.recv())
                self.handle_event(msg)
                if msg.get("method") == "Page.loadEventFired":
                    break
            except websocket.WebSocketTimeoutException:
                pass
        self.ws.settimeout(60)


def main(argv):
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__)
        return 0
    width, height = 1440, 900
    full = False
    allow = []
    rest = []
    it = iter(argv)
    for a in it:
        if a == "--allow-dir":
            allow.append(next(it))
        else:
            rest.append(a)
    argv = rest
    profile = tempfile.mkdtemp(prefix="orbis-chrome-")
    port = free_port()
    cmd = chrome_cmd(profile, allow) + [
        "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
        f"--remote-debugging-port={port}", f"--user-data-dir={profile}", f"--window-size={width},{height}", "about:blank",
    ]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        ws_url = None
        for _ in range(100):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=1) as r:
                    pages = [t for t in json.load(r) if t.get("type") == "page"]
                    if pages:
                        ws_url = pages[0]["webSocketDebuggerUrl"]
                        break
            except Exception:
                time.sleep(0.15)
        if not ws_url:
            print("Chrome did not start", file=sys.stderr)
            return 1
        cdp = CDP(ws_url)
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        cdp.call("Log.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", width=width, height=height, deviceScaleFactor=1, mobile=width < 600)
        i = 0
        while i < len(argv):
            a = argv[i]
            v = argv[i + 1] if i + 1 < len(argv) else None
            if a == "--size":
                width, height = (int(x) for x in v.lower().split("x"))
                cdp.call("Emulation.setDeviceMetricsOverride", width=width, height=height, deviceScaleFactor=1, mobile=width < 600)
                i += 2
            elif a == "--nav":
                cdp.call("Page.navigate", url=v)
                cdp.wait_load()
                cdp.drain(0.6)
                i += 2
            elif a == "--js":
                res = cdp.call("Runtime.evaluate", expression=v, awaitPromise=True, returnByValue=True, userGesture=True)
                if "exceptionDetails" in res:
                    print("[js error]", res["exceptionDetails"].get("exception", {}).get("description") or res["exceptionDetails"].get("text"))
                else:
                    val = res.get("result", {}).get("value")
                    if val is not None:
                        print(json.dumps(val, ensure_ascii=False)[:4000])
                cdp.drain(0.1)
                i += 2
            elif a == "--cdp":
                method, _, params = v.partition(" ")
                try:
                    res = cdp.call(method, **(json.loads(params) if params.strip() else {}))
                    print(json.dumps(res, ensure_ascii=False)[:4000])
                except RuntimeError as e:
                    print("[cdp error]", e)
                cdp.drain(0.1)
                i += 2
            elif a == "--wait":
                cdp.drain(int(v) / 1000)
                i += 2
            elif a == "--full":
                full = True
                i += 1
            elif a == "--shot":
                params = {"format": "png"}
                if full:
                    metrics = cdp.call("Page.getLayoutMetrics")
                    cs = metrics.get("cssContentSize") or metrics.get("contentSize")
                    params["clip"] = {"x": 0, "y": 0, "width": width, "height": max(height, int(cs["height"])), "scale": 1}
                    params["captureBeyondViewport"] = True
                shot = cdp.call("Page.captureScreenshot", **params)
                import base64
                os.makedirs(os.path.dirname(os.path.abspath(v)), exist_ok=True)
                with open(v, "wb") as f:
                    f.write(base64.b64decode(shot["data"]))
                print(f"saved {v}")
                full = False
                i += 2
            else:
                print(f"unknown arg {a}", file=sys.stderr)
                return 2
        try:
            cdp.call("Browser.close")
        except Exception:
            pass
        return 0
    finally:
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.terminate()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

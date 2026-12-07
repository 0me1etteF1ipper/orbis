#!/usr/bin/env python3
"""
Package Orbis as a download-and-run app for Windows and Linux (macOS works too). No install, no server.

    python3 -I tools/bundle.py            # → dist/Orbis/  and  dist/Orbis.zip

The zip contains:
    Orbis/Start Orbis.cmd     Windows: double-click → opens Orbis in its own app window (Edge or Chrome)
    Orbis/start-orbis.sh      Linux/macOS: run it → app window (Chrome, Chromium, Edge or Brave; Flatpak too)
    Orbis/START HERE.txt      instructions for players
    Orbis/app/index.html      the app itself (also works by double-clicking it in any browser)

Why a bundle: browsers refuse ES-module imports and fetch() on file:// pages. So this script
  1. bundles every module under js/ into one classic script (app/js/orbis.bundle.js) with a tiny
     CommonJS-style loader (dynamic import() calls are routed through it too),
  2. embeds data/*.json as window.__ORBIS_DATA__ in app/data/orbis-data.js,
  3. copies css/, assets/ and vendor/ (d3 + topojson-client, so it works offline), and rewrites
     index.html to load everything with deferred classic scripts,
  4. adds the launchers + START HERE and zips it (launchers keep their executable bit).
Only the Google Fonts come from the internet (offline the app falls back to system fonts).
GitHub Actions (.github/workflows/release.yml) runs this on every push to main and publishes dist/Orbis.zip
as the "latest" release.
"""
import json
import os
import re
import shutil
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
OUT = os.path.join(DIST, 'Orbis')
APP = os.path.join(OUT, 'app')

IMPORT_RE = re.compile(r"^[ \t]*import\s+(?P<clause>[\w*{}\s,$]+?)\s+from\s+(?P<q>['\"])(?P<spec>[^'\"]+)(?P=q)\s*;?[ \t]*$", re.M)
SIDE_IMPORT_RE = re.compile(r"^[ \t]*import\s+(?P<q>['\"])(?P<spec>[^'\"]+)(?P=q)\s*;?[ \t]*$", re.M)
EXPORT_DECL_RE = re.compile(r"^(?P<ind>[ \t]*)export\s+(?P<kw>(?:async\s+)?function\s*\*?|const|let|var|class)\s+(?P<name>[\w$]+)", re.M)
EXPORT_DEFAULT_RE = re.compile(r"^(?P<ind>[ \t]*)export\s+default\s+", re.M)
EXPORT_LIST_RE = re.compile(r"^[ \t]*export\s*\{(?P<names>[^}]*)\}\s*;?[ \t]*$", re.M)
DYN_IMPORT_RE = re.compile(r"(?<![\w$.])import\(")


# ---------------------------------------------------------------------------------------------- bundler

def resolve(from_path, spec):
    parts = from_path.split('/')[:-1]
    for seg in spec.split('/'):
        if seg == '..':
            parts.pop()
        elif seg not in ('.', ''):
            parts.append(seg)
    return '/'.join(parts)


def transform(path, src):
    deps = []

    def imp(m):
        spec = resolve(path, m.group('spec'))
        deps.append(spec)
        clause = ' '.join(m.group('clause').split())
        req = f"require({json.dumps(spec)})"
        out = []
        default = None
        rest = clause
        if not clause.startswith('{') and not clause.startswith('*'):
            default, _, rest = clause.partition(',')
            default, rest = default.strip(), rest.strip()
        if default:
            out.append(f"const {default} = {req}.default;")
        if rest.startswith('* as '):
            out.append(f"const {rest[5:].strip()} = {req};")
        elif rest.startswith('{'):
            names = [n.strip() for n in rest.strip('{} ').split(',') if n.strip()]
            mapped = [f"{a.strip()}: {b.strip()}" if ' as ' in n else n for n in names for a, _, b in [n.partition(' as ')]]
            out.append(f"const {{ {', '.join(mapped)} }} = {req};")
        return ' '.join(out)

    src = IMPORT_RE.sub(imp, src)
    src = SIDE_IMPORT_RE.sub(lambda m: (deps.append(resolve(path, m.group('spec'))), f"require({json.dumps(resolve(path, m.group('spec')))});")[1], src)

    exports = {}

    def decl(m):
        exports[m.group('name')] = m.group('name')
        return f"{m.group('ind')}{m.group('kw')} {m.group('name')}"

    src = EXPORT_DECL_RE.sub(decl, src)

    def lst(m):
        for n in m.group('names').split(','):
            n = n.strip()
            if not n:
                continue
            local, _, public = n.partition(' as ')
            exports[(public or local).strip()] = local.strip()
        return ''

    src = EXPORT_LIST_RE.sub(lst, src)
    if EXPORT_DEFAULT_RE.search(src):
        src = EXPORT_DEFAULT_RE.sub(lambda m: f"{m.group('ind')}const __default = ", src, count=1)
        exports['default'] = '__default'
    src = DYN_IMPORT_RE.sub(f"__import({json.dumps(path)}, ", src)
    leftovers = [l for l in src.splitlines() if re.match(r"^\s*(import|export)\b", l)]
    if leftovers:
        raise SystemExit(f"{path}: unhandled module syntax: {leftovers[:3]}")
    getters = ', '.join(f"{json.dumps(k)}: {{ enumerable: true, get: () => {v} }}" for k, v in exports.items())
    body = f"Object.defineProperties(exports, {{ {getters} }});\n{src}" if exports else src
    return body, deps


def bundle():
    modules = {}
    for dirpath, dirnames, files in os.walk(os.path.join(ROOT, 'js')):
        dirnames.sort()  # same module order on every machine, so builds are reproducible
        for f in sorted(files):
            if f.endswith('.js') and not f.endswith('.bundle.js'):
                full = os.path.join(dirpath, f)
                rel = os.path.relpath(full, ROOT).replace(os.sep, '/')
                modules[rel] = open(full, encoding='utf-8').read()
    out = [
        '/* Orbis bundle: generated by tools/bundle.py. Do not edit; edit js/ and re-run the bundler. */',
        '(function () {',
        "'use strict';",
        'const __defs = {}; const __cache = {};',
        'function require(p) { if (__cache[p]) return __cache[p]; const exports = (__cache[p] = {}); if (!__defs[p]) throw new Error("Orbis bundle: missing module " + p); __defs[p](exports, require); return exports; }',
        'function __resolve(from, spec) { const parts = from.split("/"); parts.pop(); for (const s of spec.split("/")) { if (s === "..") parts.pop(); else if (s !== "." && s) parts.push(s); } return parts.join("/"); }',
        'function __import(from, spec) { return Promise.resolve().then(() => require(__resolve(from, spec))); }',
    ]
    graph = {}
    for path, src in modules.items():
        body, deps = transform(path, src)
        graph[path] = deps
        missing = [d for d in deps if d not in modules]
        if missing:
            raise SystemExit(f"{path} imports missing modules: {missing}")
        out.append(f"__defs[{json.dumps(path)}] = function (exports, require) {{\n{body}\n}};")
    out.append("require('js/main.js');")
    out.append('})();')
    state = {}

    def visit(n, stack):
        state[n] = 1
        for d in graph[n]:
            if state.get(d) == 1:
                print('warning: import cycle', ' → '.join(stack + [d]))
            elif not state.get(d):
                visit(d, stack + [d])
        state[n] = 2

    for n in graph:
        if not state.get(n):
            visit(n, [n])
    return '\n'.join(out), len(modules)


# ---------------------------------------------------------------------------------------------- launchers

WINDOWS_CMD = r'''@echo off
rem Orbis - opens the geography trainer in its own app window (Microsoft Edge or Google Chrome).
rem If nothing happens, open the "app" folder and double-click index.html instead.
setlocal
set "APP=%~dp0app\index.html"
if not exist "%APP%" (
  echo Orbis could not find app\index.html next to this file.
  echo Please unzip the whole Orbis folder first, then run this file again.
  pause
  exit /b 1
)
set "URL=file:///%APP:\=/%"
for %%B in ("%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" "%LocalAppData%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe" "%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe" "%LocalAppData%\BraveSoftware\Brave-Browser\Application\brave.exe") do (
  if exist %%B (
    start "" %%B --app="%URL%" --window-size=1360,860
    exit /b 0
  )
)
rem No Edge or Chrome found: open Orbis in the default browser instead.
start "" "%APP%"
'''

LINUX_SH = r'''#!/bin/sh
# Orbis: opens the geography trainer in its own window, like an app.
#
#   ./start-orbis.sh              start Orbis
#   ./start-orbis.sh --install    add Orbis to your app menu (run it again if you move this folder)
#   ./start-orbis.sh --uninstall  remove Orbis from your app menu
#
# Works on Ubuntu, Debian, Mint, Fedora, Arch and other Linux systems, and on macOS. The app window comes from
# Chrome, Chromium, Edge, Brave or Vivaldi (normal, Snap or Flatpak); without one of those, Orbis opens in your
# default browser (e.g. Firefox). ORBIS_DRY_RUN=1 prints the command instead of running it.

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
APP="$DIR/app/index.html"
ENTRY="${XDG_DATA_HOME:-$HOME/.local/share}/applications/orbis.desktop"
if [ ! -f "$APP" ]; then
  echo "Orbis could not find app/index.html next to this script. Unzip the whole Orbis folder first." >&2
  exit 1
fi

case "$1" in
  -h|--help)
    sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
    exit 0 ;;
  --install)
    if [ "$(uname)" = "Darwin" ]; then
      echo "The app menu entry is for Linux. On macOS, start Orbis with ./start-orbis.sh"
      exit 0
    fi
    if printf '%s' "$DIR" | grep -q '["`$\%]'; then
      echo "Orbis can't make a menu entry for a folder path that contains \" \` \$ \\ or %. Move the Orbis folder (for example to ~/Orbis) and try again." >&2
      exit 1
    fi
    mkdir -p "$(dirname -- "$ENTRY")" || exit 1
    cat > "$ENTRY" <<EOF || exit 1
[Desktop Entry]
Type=Application
Name=Orbis
GenericName=Geography Trainer
Comment=Learn the world, one country at a time
Exec=sh "$DIR/start-orbis.sh"
Path=$DIR
Icon=$DIR/app/assets/favicon.svg
Terminal=false
Categories=Education;Geography;
Keywords=geography;quiz;map;flags;capitals;countries;
StartupNotify=true
EOF
    echo "Done! Orbis is in your app menu now: search for \"Orbis\" (from there you can also pin it to your dock)."
    echo "If you move the Orbis folder, run  ./start-orbis.sh --install  again."
    exit 0 ;;
  --uninstall)
    rm -f "$ENTRY"
    echo "Removed Orbis from your app menu. To remove Orbis completely, also delete this folder: $DIR"
    exit 0 ;;
  "") ;;
  *)
    echo "Unknown option: $1 (try ./start-orbis.sh --help)" >&2
    exit 2 ;;
esac

URL="file://$(printf '%s' "$APP" | sed -e 's/%/%25/g' -e 's/ /%20/g' -e 's/#/%23/g' -e 's/?/%3F/g')"
SIZE="--window-size=1360,860"

# Snap browsers (Ubuntu's Chromium and Firefox) can only open files inside your home folder, and not in hidden
# folders such as ~/.local, so say so when Orbis lives somewhere else.
case "$DIR/" in
  "$HOME"/.*) IN_HOME= ;;
  "$HOME"/*) IN_HOME=1 ;;
  *) IN_HOME= ;;
esac
snap_note() {
  if [ -z "$IN_HOME" ]; then
    echo "Note: $1 is a Snap app, and Snap apps can only open files inside your home folder (not in hidden folders)." >&2
    echo "If Orbis stays blank, move the Orbis folder to ~/Orbis and start it again." >&2
  fi
}

run() {
  if [ -n "$ORBIS_DRY_RUN" ]; then echo "$@"; exit 0; fi
  if [ -t 1 ] && [ "$(uname)" != "Darwin" ] && [ ! -f "$ENTRY" ]; then
    echo "Starting Orbis... Tip: run  ./start-orbis.sh --install  to add it to your app menu."
  fi
  nohup "$@" >/dev/null 2>&1 &
  exit 0
}

if [ "$(uname)" = "Darwin" ]; then
  for a in "Google Chrome" "Microsoft Edge" "Brave Browser" "Chromium"; do
    if open -Ra "$a" >/dev/null 2>&1; then run open -na "$a" --args --app="$URL" $SIZE; fi
  done
  run open "$APP"
fi

for b in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge microsoft-edge-stable brave-browser brave vivaldi vivaldi-stable; do
  p=$(command -v "$b" 2>/dev/null) || continue
  case "$p" in /snap/*) snap_note "$b" ;; esac
  run "$p" --app="$URL" $SIZE
done

# Flatpak browsers are sandboxed: give them read access to this folder and their own Orbis profile.
if command -v flatpak >/dev/null 2>&1; then
  for id in com.google.Chrome org.chromium.Chromium com.microsoft.Edge com.brave.Browser com.vivaldi.Vivaldi; do
    if flatpak info "$id" >/dev/null 2>&1; then
      PROFILE="$HOME/.var/app/$id/data/orbis-app-profile"
      if [ -z "$ORBIS_DRY_RUN" ]; then mkdir -p "$PROFILE"; fi
      run flatpak run --filesystem="$DIR:ro" "$id" --app="$URL" $SIZE --user-data-dir="$PROFILE" --no-first-run --no-default-browser-check
    fi
  done
fi

# No Chromium-type browser: use the default browser (Firefox on Ubuntu, a Snap there too).
if command -v xdg-open >/dev/null 2>&1; then
  if [ -d /snap/firefox ]; then snap_note "Firefox"; fi
  run xdg-open "$APP"
fi
echo "Open this file in your web browser: $APP"
'''

START_HERE = """ORBIS: learn the world, one country at a time
==================================================

Orbis opens in its own window, like an app. Nothing to install, it works offline (only the fonts need
internet), and your progress is saved on this computer.

WINDOWS
  1. Unzip first: right-click Orbis.zip > "Extract All..." > Extract. (Don't run it from inside the zip.)
  2. Open the extracted Orbis folder and double-click  "Start Orbis"  (Start Orbis.cmd).
     If Windows says "Windows protected your PC", click "More info" > "Run anyway".
     It only opens Orbis in Microsoft Edge or Google Chrome.
  3. Optional: right-click "Start Orbis" > "Send to" > "Desktop (create shortcut)".

LINUX (Ubuntu, Debian, Mint, Fedora, Arch...)
  Open a terminal in this folder (right-click inside it > "Open in Terminal"), then:
      ./start-orbis.sh              start Orbis
      ./start-orbis.sh --install    add Orbis to your app menu, so you can start it (and pin it) like any app
      ./start-orbis.sh --uninstall  remove it from the app menu again
  If it says "Permission denied", type  sh start-orbis.sh  instead.
  Ubuntu: keep this folder inside your home folder (for example ~/Orbis). Ubuntu's browsers are
  Snaps, and Snaps can't open files anywhere else.

MACOS
  In Terminal, in this folder:  ./start-orbis.sh   (or just open app/index.html)

ANY COMPUTER
  Double-click  app/index.html  to play in your normal web browser.

WHAT TO PLAY
  * Name the Countries: type every country you know; the map fills in as you go.
  * Find on the Map, Name the Highlighted, Flags, Capitals, Silhouettes.
  * Borders Blitz, Neighbours and Grow the Map: build the map through borders.
  * Mystery Country: hot/cold guessing.
  * Daily Challenge and Smart Review (it brings back what you missed at the right time).
  * Atlas: explore every country's flag, capital, neighbours and facts.
  * Community: 50+ fan-favourite lists, and quizzes you make yourself.

TIPS
  * Pick a region with the chips above the quiz cards (World, Africa, Europe...).
  * Typing is forgiving: spaces and accents don't matter, and UK, USA, DRC, S Korea... all work.
  * "UK" waits a moment in case you're typing "Ukraine": press Enter or space to confirm.
  * Esc pauses a quiz. "Give up" shows you the answers on a review map.
  * Settings (slider icon, top right): light/dark theme and sound.
"""


# ---------------------------------------------------------------------------------------------- build

def build_app():
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(os.path.join(APP, 'js'))
    os.makedirs(os.path.join(APP, 'data'))
    for d in ('css', 'assets', 'vendor'):
        shutil.copytree(os.path.join(ROOT, d), os.path.join(APP, d))
    code, n = bundle()
    open(os.path.join(APP, 'js', 'orbis.bundle.js'), 'w', encoding='utf-8').write(code)
    countries = json.load(open(os.path.join(ROOT, 'data', 'countries.json'), encoding='utf-8'))
    topo = json.load(open(os.path.join(ROOT, 'data', 'world.topo.json'), encoding='utf-8'))
    with open(os.path.join(APP, 'data', 'orbis-data.js'), 'w', encoding='utf-8') as f:
        f.write('/* Orbis data (generated by tools/bundle.py from data/*.json) */\nwindow.__ORBIS_DATA__ = ')
        json.dump({'countries': countries, 'topo': topo}, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')
    html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    for lib in ('vendor/d3.min.js', 'vendor/topojson-client.min.js'):
        tag = f'<script src="{lib}"></script>'
        assert tag in html, f'index.html: {tag} not found'
        html = html.replace(tag, f'<script defer src="{lib}"></script>')
    old = '<script type="module" src="js/main.js"></script>'
    assert old in html, 'index.html entry script not found'
    html = html.replace(old, '<script defer src="data/orbis-data.js"></script>\n  <script defer src="js/orbis.bundle.js"></script>')
    open(os.path.join(APP, 'index.html'), 'w', encoding='utf-8').write(html)
    with open(os.path.join(OUT, 'Start Orbis.cmd'), 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(WINDOWS_CMD)
    with open(os.path.join(OUT, 'start-orbis.sh'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(LINUX_SH)
    os.chmod(os.path.join(OUT, 'start-orbis.sh'), 0o755)
    with open(os.path.join(OUT, 'START HERE.txt'), 'w', encoding='utf-8', newline='\r\n') as f:
        f.write(START_HERE)
    print(f'app: {n} modules bundled → {os.path.relpath(OUT, ROOT)}')


def zip_app(zip_path):
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for dirpath, dirnames, files in os.walk(OUT):
            dirnames.sort()
            for f in sorted(files):
                full = os.path.join(dirpath, f)
                arc = 'Orbis/' + os.path.relpath(full, OUT).replace(os.sep, '/')
                info = zipfile.ZipInfo.from_file(full, arc)
                info.create_system = 3  # Unix, so the executable bit below is honoured on Linux/macOS
                mode = 0o755 if f.endswith('.sh') else 0o644
                info.external_attr = (0o100000 | mode) << 16
                info.compress_type = zipfile.ZIP_DEFLATED
                with open(full, 'rb') as fh:
                    z.writestr(info, fh.read())
    return os.path.getsize(zip_path)


def main():
    build_app()
    size = zip_app(os.path.join(DIST, 'Orbis.zip'))
    print(f'dist/Orbis.zip  {size / 1e6:.1f} MB  (unzip → Start Orbis.cmd on Windows, start-orbis.sh on Linux)')


if __name__ == '__main__':
    sys.exit(main())

<div align="center">

<img src="assets/favicon.svg" width="88" alt="Orbis logo">

# Orbis

**Learn the world, one country at a time.**

A free geography trainer with map, flag, capital and border quizzes.<br>
It remembers what you miss and brings it back at the right time.

**[▶ Play in your browser](https://0me1ettef1ipper.github.io/orbis/)** &nbsp;·&nbsp;
**[⬇ Download for Linux & Windows](https://github.com/0me1etteF1ipper/orbis/releases/latest/download/Orbis.zip)** &nbsp;·&nbsp;
**[How to install](#install-the-app)**

[![Build the Orbis app](https://github.com/0me1etteF1ipper/orbis/actions/workflows/release.yml/badge.svg)](https://github.com/0me1etteF1ipper/orbis/actions/workflows/release.yml)

<br>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/home-light.webp">
  <img src="docs/screenshots/home-dark.webp" width="100%" alt="The Orbis home screen: a world map, your streak, the daily challenge, smart review, the atlas and community quizzes">
</picture>

</div>

## Install the app

Orbis comes as a 1 MB zip. There's nothing to install and no account. It works offline (only the fonts need the
internet) and keeps your progress on your computer.

### Linux (Ubuntu, Debian, Mint, Fedora, Arch…)

Paste this into a terminal:

```bash
cd ~
wget -O Orbis.zip https://github.com/0me1etteF1ipper/orbis/releases/latest/download/Orbis.zip
unzip -o Orbis.zip && rm Orbis.zip      # unpacks to ~/Orbis
~/Orbis/start-orbis.sh --install        # adds Orbis to your app menu
~/Orbis/start-orbis.sh                  # starts Orbis
```

- From now on, start Orbis from your app menu like any other app, and pin it to your dock if you like.
- No `unzip`? Install it with `sudo apt install unzip` (Ubuntu, Debian, Mint) or `sudo dnf install unzip` (Fedora).
- Orbis opens in its own window with Chrome, Chromium, Edge, Brave or Vivaldi (normal, Snap or Flatpak), and
  otherwise in your default browser (Firefox works). Want the app window on Ubuntu? `sudo snap install chromium`.
- On Ubuntu, keep the folder inside your home folder (like `~/Orbis`): Ubuntu's browsers are Snaps, and Snaps
  can't open files anywhere else.
- **Update:** run the same commands again. Your progress is kept.<br>
  **Uninstall:** `~/Orbis/start-orbis.sh --uninstall && rm -rf ~/Orbis`

### Windows

1. **[Download Orbis.zip](https://github.com/0me1etteF1ipper/orbis/releases/latest/download/Orbis.zip)**.
2. Right-click it → **Extract All…** → **Extract**.
3. Open the extracted **Orbis** folder and double-click **Start Orbis**. If Windows says *"Windows protected your
   PC"*, click **More info → Run anyway** (it only opens Orbis in Edge or Chrome).
4. Optional: right-click **Start Orbis** → **Send to → Desktop (create shortcut)**.

<details>
<summary>Or install it from PowerShell</summary>

```powershell
cd ~
Invoke-WebRequest https://github.com/0me1etteF1ipper/orbis/releases/latest/download/Orbis.zip -OutFile Orbis.zip
Expand-Archive Orbis.zip -DestinationPath . -Force; Remove-Item Orbis.zip
& ".\Orbis\Start Orbis.cmd"
```

</details>

### macOS

Unzip it, then run `./start-orbis.sh` from the Orbis folder in Terminal (or open `app/index.html`).

The zip is rebuilt automatically on every push to `main`, after a smoke test on Ubuntu, so the download link
always gives you the newest version.

## What's inside

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/name-the-countries.webp" alt="Name the Countries: most of Europe filled in green, with a checklist by subregion"><br>
      <b>Name the Countries</b><br>
      Type every country you know and watch the map fill in, region by region.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/grow-the-map.webp" alt="Grow the Map: a chain of European countries grown out from Finland"><br>
      <b>Grow the Map</b><br>
      Start from one country, then grow the map by naming its neighbours, landmass by landmass.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/flags.webp" alt="Flags quiz: a wrong answer explained, with both flags and a fact about Sudan"><br>
      <b>Flags, Capitals and Silhouettes</b><br>
      Every answer comes with feedback and one fact worth remembering.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/find-on-the-map.webp" alt="Find on the Map: after clicking Brazil, a hint says Venezuela is to the north-west"><br>
      <b>Find on the Map</b><br>
      We name it, you click it. A miss tells you how far off you were, and in which direction.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/mystery-country.webp" alt="Mystery Country: guessed countries coloured from yellow to red by distance"><br>
      <b>Mystery Country</b><br>
      Hot or cold: every guess glows redder the closer it is to the hidden country.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/borders-blitz.webp" alt="Borders Blitz: most of Africa covered after eight guesses"><br>
      <b>Borders Blitz</b><br>
      Each country you name also fills in its neighbours. Cover the map in as few guesses as you can.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/atlas.webp" alt="The Atlas: Germany selected, its neighbours highlighted, with its capital, population and area"><br>
      <b>Atlas</b><br>
      Study mode: flag, capital, neighbours, languages and rankings for all 197 countries.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/community.webp" alt="Community: fan-favourite lists such as landlocked countries and island nations"><br>
      <b>Community</b><br>
      50+ fan-favourite lists (landlocked, islands, the EU, first two letters…) and quizzes you make and share.
    </td>
  </tr>
</table>

Also inside: **Name the Highlighted**, **Neighbours** (name everything that borders a country), a **Daily
Challenge** that's the same for everyone, and **Smart Review**, which brings back what you missed at the right
time. Every quiz works for the whole world or a single continent (197 countries: the 193 UN members plus Vatican
City, Palestine, Kosovo and Taiwan).

### Made for learning

- **Forgiving typing.** Spaces, accents, capitals and "and/the/of" don't matter ("newzealand", "Bosnia
  Herzegovina"). Abbreviations work (UK, USA, DRC, UAE, S Korea, Czech Rep), small typos are accepted with a
  gentle correction, and "UK" waits a moment in case you meant Ukraine.
- **Feedback, not just a score.** Misses explain themselves: the right answer, where it is, and one fact.
- **Progress without the grind.** Personal bests for every quiz and region, a day streak, achievements and a
  year of activity. No XP and no stars. A better progression system is on the way.
- **Dark and light themes**, keyboard-first controls (Enter, 1–4, Esc), and sound you can switch off.

## Run from source

```bash
git clone https://github.com/0me1etteF1ipper/orbis.git
cd orbis
python3 tools/serve.py          # then open http://localhost:8000
```

No install and no build step: plain JavaScript modules, with d3 and topojson bundled in `vendor/`.

## Collaborate

Two of us push to `main`, and every push goes live on the site above. [CONTRIBUTING.md](CONTRIBUTING.md) has the
four-step routine (pull, change, commit, pull + push) and the golden rules.

## The agent team

The repo ships with a multi-agent setup for Claude Code (`.claude/agents/`). `CLAUDE.md` is the shared spec every
agent reads: architecture, core APIs, conventions and file ownership.

| Agent | Model | Role |
|---|---|---|
| `geo-builder` | Opus (high effort) | implements features to the spec in `CLAUDE.md` |
| `code-reviewer` | Opus (high effort) | read-only bug hunting: contract violations, leaks, edge cases |
| `ui-designer` | Sonnet (high effort) | visual polish, layout, motion, copy |
| `qa-tester` | Sonnet (medium effort) | plays the app in headless Chrome and reports reproducible bugs |
| `data-curator` | Haiku (medium effort) | checks country names, aliases and capitals, then rebuilds `data/` |

Workflows (`.claude/workflows/`): **`/ship-feature`** (build → review → fix → QA → polish for one feature) and
**`/review-app`** (a code, UX, data and runtime audit in parallel, merged into one prioritised report).

## Tools

- `tools/serve.py [port]`: a dev server with caching disabled.
- `tools/shot.py`: headless Chrome for screenshots and scripted UI checks (`--nav`, `--js`, `--wait`, `--shot`).
- `tools/build_data.py`: rebuilds `data/` from the open sources (`--fetch DIR`, `--build DIR .`, `--flags .`).
- `tools/bundle.py`: builds the download-and-run app (`dist/Orbis.zip`) with its Windows and Linux launchers.

## Data & licences

Map shapes: Natural Earth 1:50m (public domain) via world-atlas (ISC). Country facts: mledoze/countries (ODbL).
Population: World Bank (CC BY 4.0). Capital coordinates: Natural Earth populated places. Flags: flag-icons (MIT).
Map libraries: d3 and topojson-client (ISC).

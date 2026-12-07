# Orbis: learn the world, one country at a time

**Play online: https://0me1ettef1ipper.github.io/orbis/** · **[Download the app](https://github.com/0me1etteF1ipper/orbis/releases/latest/download/Orbis.zip)**

A gamified geography trainer inspired by JetPunk's map quizzes. It adds spaced repetition, instant feedback,
review maps and an Atlas study mode, so you learn from every miss.

## Run it

```bash
cd "Geography game"
python3 tools/serve.py          # then open http://localhost:8000
```

There is no install and no build step. The map libraries are bundled in `vendor/`, so it works offline (only the
fonts load from the internet). Your progress is saved in your browser (localStorage).

## Download the app (Windows & Linux)

**[Download Orbis.zip](https://github.com/0me1etteF1ipper/orbis/releases/latest/download/Orbis.zip)**: unzip it, then

- **Windows:** double-click `Start Orbis.cmd` (if SmartScreen warns, click *More info → Run anyway*).
- **Linux:** right-click `start-orbis.sh` → *Run as a Program* (or `./start-orbis.sh` in a terminal). Works on macOS too.

Orbis opens in its own app window (via Edge/Chrome's app mode), works offline, and keeps your progress on that
computer. No install, no server. You can also just double-click `app/index.html`. The zip is rebuilt automatically
on every push to `main` (`.github/workflows/release.yml` runs `python3 -I tools/bundle.py`).

## What's inside

| Mode | How it works |
|---|---|
| **Name the Countries** | Type every country you can. The map fills in, grouped by continent. Typing is forgiving: spaces, accents and "and" don't matter, abbreviations work (UK, USA, DRC, S Korea…), typos get a gentle correction, and "UK" waits a moment in case you meant Ukraine. |
| **Find on the Map** | We name it, you click it. Misses tell you how far and in which direction. |
| **Name the Highlighted** | A country lights up. Name it by typing or from 4 choices. |
| **Flags · Capitals · Silhouettes** | Visual and recall drills with a learning fact after every answer. |
| **Borders Blitz** | Each country you name also fills its neighbours. Cover the map before time runs out. |
| **Mystery Country** | Hot/cold deduction. Every guess glows redder the closer it is. |
| **Daily Challenge** | 10 mixed questions, the same all day. |
| **Smart Review** | Spaced repetition over everything you've missed or are due to revise. |
| **Atlas** | Study mode: every country's flag, capital, neighbours, languages and ranks. |
| **Progress** | Streak, a year of activity, achievements and personal bests. |

Progress: personal bests for every quiz and region, a day streak, achievements, an activity heatmap and an
in-a-row counter. (XP, levels and stars were removed on purpose; a new progression system is planned.) Dark and
light themes are included.

Regions: World (197 countries: 193 UN members, plus Vatican City, Palestine, Kosovo and Taiwan), Africa, Asia,
Europe, North America, South America and Oceania (shown on a Pacific-centred map).

## Collaborate

Two of us push to `main`, and every push goes live on the site above. Read [CONTRIBUTING.md](CONTRIBUTING.md)
for the 4-step routine (pull, change, commit, pull + push) and the golden rules.

## The agent team

This project ships with a multi-agent setup for Claude Code (`.claude/agents/`):

| Agent | Model | Role |
|---|---|---|
| `geo-builder` | Opus (high effort) | implements features to the spec in `CLAUDE.md` |
| `code-reviewer` | Opus (high effort) | read-only bug hunting: contract violations, leaks, edge cases |
| `ui-designer` | Sonnet (high effort) | visual polish, layout, motion, copy |
| `qa-tester` | Sonnet (medium effort) | plays the app in headless Chrome and reports reproducible bugs |
| `data-curator` | Haiku (medium effort) | checks country names, aliases and capitals, then rebuilds `data/` |

Reusable workflows (`.claude/workflows/`):

- **`/ship-feature`**: build → review → fix → QA → polish for one feature. Example: *"Run /ship-feature with
  feature: 'a Pin-the-country borderless map quiz with sudden death', files: ['js/quizzes/pin.js', 'css/modes/pin.css']"*
  (a new mode also needs a registry entry in `js/quiz/registry.js` and a `<link>` for its CSS in `index.html`).
- **`/review-app`**: a code, UX, data and runtime audit in parallel, merged into one prioritised report.

`CLAUDE.md` is the shared spec every agent reads: architecture, core APIs, conventions and file ownership.

## Tools

- `tools/serve.py [port]`: a dev server with caching disabled.
- `tools/shot.py`: headless Chrome for screenshots and scripted UI checks (`--nav`, `--js`, `--wait`, `--shot`).
- `tools/build_data.py`: rebuilds `data/` from the open sources (`--fetch DIR`, `--build DIR .`, `--flags .`).
- `tools/bundle.py`: builds the download-and-run app (`dist/Orbis.zip`) with Windows and Linux launchers.

## Data & licences

Map shapes: Natural Earth 1:50m (public domain) via world-atlas (ISC). Country facts: mledoze/countries (ODbL).
Population: World Bank (CC BY 4.0). Capital coordinates: Natural Earth populated places. Flags: flag-icons (MIT).

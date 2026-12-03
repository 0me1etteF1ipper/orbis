# Orbis: gamified geography trainer

A JetPunk-style geography quiz app, rebuilt to be more interactive, more gamified, and designed for **learning**
(spaced repetition, instant feedback, review maps, an Atlas study mode). Vanilla JS ES modules, **no build step,
no Node**, no frameworks. d3 v7 + topojson-client are loaded as globals from a CDN in `index.html`.

## Run & verify

```bash
python3 tools/serve.py 8000          # dev server with caching disabled → http://localhost:8000
python3 tools/shot.py --nav "http://localhost:8000/#/play/flags?region=europe" --wait 800 --shot /tmp/x.png
```

- `tools/shot.py` drives **headless Chrome** (no visible window needed): `--nav URL`, `--js CODE` (prints the
  JSON result), `--wait MS`, `--size WxH`, `--full`, `--shot FILE`. It prints page console errors as
  `[console.error] …`. **Every feature must load with zero console errors.** Look at your screenshots with Read.
- Write screenshots and other scratch files to `/tmp/` or your scratchpad, never inside the project.
- Dev server for agents: start one on a free port if needed: `python3 tools/serve.py 8770 &` (kill it when done).
- No test runner exists. Verify behaviour by driving the UI with `--js` (dispatch `input`/`keydown` events, click
  buttons) and asserting on the DOM.
- Data rebuild (only the data-curator agent): `python3 -I tools/build_data.py --build <raw_dir> .`.
  `--fetch <new_empty_dir>` downloads the raw sources.
- Shareable build: `python3 -I tools/bundle.py` → `dist/Orbis/` (runs by double-clicking index.html, no server),
  `dist/Orbis.zip` and `dist/Orbis-source.zip`. Test it with
  `tools/shot.py --allow-dir <dir> --nav file://<dir>/Orbis/index.html`. The bundler understands
  `import {a, b as c} from`, `import * as x from`, default imports, `export function|const|let|class`,
  `export default`, `export { a, b as c }` and dynamic `import()`. Don't use `export * from` or destructuring exports.

## Git & collaboration

- Repo: `github.com/0me1etteF1ipper/orbis`. Two humans push directly to `main`, and every push auto-deploys to
  GitHub Pages (https://0me1ettef1ipper.github.io/orbis/). See CONTRIBUTING.md.
- Agents never push, force-push or rewrite history unless the user asks. Before committing, `git pull --rebase`.
  Keep commits small and descriptive. `dist/` is build output and is never committed.

## Layout & file ownership

```
index.html               all <link>/<script> tags (pre-wired for every feature, so do not add more)
css/base.css             design tokens (dark + light), reset, top bar           [core]
css/components.css       buttons, cards, chips, segmented, modal, toast, hues   [core]
css/map.css              WorldMap styles + country state classes                [core]
css/quiz.css             HUD, stage, answer input, .choices, .prompt-card, results [core]
css/home.css             home dashboard                                          [core]
css/modes/<engine>.css   one file per quiz engine                                [feature owner]
css/views/<view>.css     atlas.css, progress.css                                 [feature owner]
js/main.js               boot + routes + global celebrations                     [core]
js/core/                 dom, icons, data, match, store, achievements, fx, sound, rng, router [core]
js/map/worldmap.js       WorldMap component                                      [core]
js/quiz/                 registry (quiz catalogue), session (HUD/scoring), results [core]
js/quizzes/<engine>.js   typeall (reference), prompt, findmap, mystery, borders  [feature owner]
js/views/                home, play, shell, settings [core]; atlas, progress     [feature owner]
data/                    countries.json, world.topo.json (generated, do not hand-edit) [data-curator]
assets/flags/<iso2>.svg  197 flag SVGs (flag-icons, MIT)
tools/                   build_data.py [data-curator], serve.py, shot.py
```

**Parallel-work rule:** only edit files you own for the task. If you need a change in a `[core]` file, do NOT
make it. Instead, list it under `CORE CHANGE REQUESTS` in your final report (exact file, function, and diff idea).
Small helpers belong inside your own module.

## Conventions

- ES modules, 2-space indent, single quotes, semicolons, no TypeScript, no npm packages, no new CDN libraries.
- Build DOM with `h('div.card#id', { onclick, dataset, style }, ...children)` from `js/core/dom.js`. Icons:
  `icon('flag', { size: 18 })` from `js/core/icons.js` (see `ICON_NAMES`; add none, reuse what exists).
- Styling: **only CSS custom properties from `css/base.css`** (`--surface`, `--text`, `--accent`, `--good`,
  `--bad`, `--gold`, `--m-correct` …) so dark and light themes both work. Reuse `.btn .btn-primary|secondary|ghost|gold`,
  `.card`, `.chip`, `.badge`, `.segmented`, `.choices/.choice`, `.prompt-card`, `.reveal-card`, `.answer-field`,
  `.answer-input`, `.answer-feedback`, `.flag-xs|sm|md|lg`, `.hud-icon` + `.hue-*`, `.empty-state`, `.legend`.
  Prefix feature classes with the feature name (`.prompt-…`, `.atlas-…`) to avoid collisions.
- **Never depend on `requestAnimationFrame` for essential rendering or game logic.** Automation windows throttle
  rAF. Use it only for pure animation; use `setTimeout` or synchronous code for anything that must happen.
  `WorldMap` needs no layout and can be constructed synchronously.
- Every engine/view returns `{ destroy() }` that clears **all** timers, window listeners and `WorldMap`s.
- Never pass `null` to `el.replaceChildren(...)` or `el.append(...)` (the DOM renders it as the text "null").
  Filter first, or build through `h()` which skips nulls.
- Unfinished modes: registry entries with `status: 'soon'` show "Coming soon" and their route is guarded;
  `FEATURES.atlas` in `js/quiz/registry.js` gates the Atlas. When an engine ships, remove its `status` (and flip
  `FEATURES.atlas` to `true` when the Atlas ships).
- Keyboard-first: Enter submits, `1`–`4` pick choices, Esc pauses (the session handles Esc), focus stays in the input.
- Accessibility: real `<button>`s, `aria-label` on icon-only buttons, `aria-live` for feedback text.
- Copy tone: short, encouraging, learning-oriented. Never mock the player.

## Data model (`js/core/data.js`)

`await loadData()` runs once at boot. Afterwards use **`geo`** synchronously:

- `geo.countries` (197; 193 UN + Vatican, Palestine, Kosovo, Taiwan), `geo.byId` (Map), `geo.territories`
  (GeoJSON features, ids `T:<name>`, `properties.of` = sovereign), `geo.countryMatcher`, `geo.capitalMatcher`.
- Country: `id` (cca3, **Kosovo is `UNK`**), `iso2`, `name`, `official`, `aliases[]`, `capital`,
  `capitals[]` (accepted answers), `capitalNote`, `continent`, `subregion`, `region` (key), `area`, `population`,
  `landlocked`, `borders[ids]`, `neighbors[objects]`, `languages[]`, `currencies[{code,name,symbol}]`, `demonym`,
  `un`, `feature` (GeoJSON or **null for Tuvalu**), `center` [lon,lat] (main landmass), `capitalPos` [lon,lat],
  `samples` (border points), `popRank`, `areaRank`.
- **Coordinates are `[lon, lat]` everywhere in JS** (d3 order).
- Helpers: `countriesIn(regionKey)`, `REGIONS` (`world, africa, asia, europe, north-america, south-america,
  oceania`), `regionOf(key)`, `REGION_VIEWS`, `mapOptionsForRegion(key)` (Oceania is Pacific-centred),
  `flagUrl(c)`, `mainPolygon(c)`, `haversine(a,b)`, `bearing(a,b)`, `compass(deg)`, `compassLong(deg)`,
  `countryDistance(idA,idB)` (km between borders, 0 for neighbours), `pointToCountry(lonlat,id)`, `countryAt(lonlat)`,
  `fmtArea`, `fmtPopulation`, `fmtKm`.
- Matching (`js/core/match.js`): `norm()`, `matcher.match(text, poolSet|null) → id|null`,
  `matcher.isAmbiguous(text, id, poolSet)` (e.g. "Niger" while "Nigeria" is open),
  `matcher.suggest(text, pool, limit)`, `editDistance(a,b)`.

## WorldMap (`js/map/worldmap.js`)

`new WorldMap(container, { ...mapOptionsForRegion(region), interactive, zoomable, controls, tooltip(c), tooltipAll,
territoryTooltip(f), onClick(c, e), onTerritoryClick(f, e), onBackgroundClick([lon,lat], e), onHover(c|null), borderless })`

- States (one per country; CSS `is-<state>`): `correct found neighbor missed target active selected hint dim`.
  `setState(id, s|null)`, `setStates({id: s})`, `getState(id)`, `clearStates()`. Heat/mastery colours:
  `setFill(id, css)`, `clearFills()`. `setInPlay(ids|null)` dims the others and makes them non-clickable
  (clicks on them go to `onBackgroundClick`). `flash(id, 'wrong'|'good', ms)`.
- Camera: `focusRegion(key, {duration})`, `focusBBox(bbox)`, `zoomToCountry(id, {context, maxScale})`,
  `fitIds(ids)`, `resetZoom()`, `zoomBy(f)`. Overlay: `addMarker([lon,lat], {cls:'capital'|'guess', r, label})`,
  `addLabel(id, text)`, `addLine(a, b, {cls})`, `pulse(id|[lon,lat], {cls:'pulse-good'|'pulse-bad'})`,
  `clearOverlay()`. Utils: `pointerLonLat(e)`, `project(lonlat)`. Microstates get clickable dots automatically.
- Always `map.destroy()` in your `destroy()`.

## Quiz engine contract

```js
// js/quizzes/<engine>.js
export default {
  start(stage, { quiz, config, session }) { /* render into stage */ return { destroy() {} }; },
};
```

- `config` = `{ region, mode ('type'|'choice'|'click'), count (number|'all'), ids (explicit country ids|null),
  timed, timeLimit (seconds|null), skill, seed, daily, variant }`. Use `mulberry32(config.seed)` from
  `js/core/rng.js` for shuffles (`shuffle(arr, rand)`, `sample`, `pick`). `dailyRng(salt)` for daily content.
- `session.begin({ total, timeLimit, onTimeUp, showCombo, showScore })` once, at the start.
- Per answer: `session.correct({ id, skill, points, anchor })` / `session.wrong({ id, skill, anchor })` (they handle
  XP with combo multiplier, sound, floating +XP, **mastery** via `store.recordAnswer` when `skill`+`id` are
  given). `session.breakCombo()` for skips/hints. `session.setScore(n, total?)`, `session.setStatus(text)`.
  Respect `session.isPaused`.
- End: `session.finish({ score, total, gaveUp, missed: [ids], metric: {label, value, lowerIsBetter, stars}?,
  mapStates: {id: 'correct'|'missed'|'found'}?, details: [{ id, correct, given, expected }]? })`. Set
  `session.onGiveUp = () => finish(...gaveUp: true)` so Give up reveals answers properly.
- Skills for mastery: `'map' | 'flag' | 'capital' | 'shape'` (`store.SKILLS`). XP base points: ~10 per
  question-style answer, ~4 per item in list-style quizzes.
- `js/quizzes/typeall.js` is the **reference implementation**. Mirror its structure, input handling and cleanup.

## Store & gamification (`js/core/store.js`)

`getState()`, `levelInfo()`, `titleFor(level)`, `streakInfo()`, `dailyProgress()`, `addXP(n)`, `recordAnswer(skill,
id, ok)`, `masteryLevel(skill,id)` → `new|learning|familiar|mastered`, `masteryEntry`, `masteryCounts(skill, ids)`,
`dueItems(skill, ids?)`, `weakItems(skill, n, ids?)`, `totalDue()`, `bestFor(quizId, region)`, `playsFor(quizId)`,
`markAtlasSeen(id)`, `dailyDone()`, `setting(k)`, `setSetting(k,v)`, `on(evt, fn)` (`change xp levelup goal
achievement settings`). Achievements live in `js/core/achievements.js` (`ACHIEVEMENTS`, `TIER_COLORS`).
FX: `toast({title,msg,icon,kind})`, `modal({...})`, `confirmDialog`, `confetti()`, `floatText`, `countUp`.
Sound: `sfx.correct() wrong() combo(n) reveal() finish() levelup() achievement() click() tick()`.
Router: `navigate('#/…')`, routes `#/`, `#/play/:id?region&mode&n&timed&ids&skill`, `#/atlas[/:id]`, `#/progress`.
Use `history.replaceState(null, '', '#/atlas/FRA')` to update the URL without re-mounting.

## Feature specs (to build)

**prompt engine** (`js/quizzes/prompt.js`, `css/modes/prompt.css`). One engine, variants via `config.variant`:
- `flag`: a big flag (`.flag-lg`) → name the country. `capital`: "What is the capital of X?" with a flag-sm →
  answer the capital (type: `geo.capitalMatcher.match(text, new Set([id]))`; choice: 4 capitals); the reveal shows
  `capitalNote` and a small WorldMap with `addMarker(capitalPos, {cls:'capital', label})`. `shape`: the country
  silhouette (own small SVG: `d3.geoAzimuthalEqualArea().rotate([-lon,-lat]).fitExtent` over its significant
  polygons, meaning area ≥ 4% of the largest and within ~2500 km), filled with a hue gradient → name it.
  `mapid`: a persistent WorldMap with the target in state `target`, `zoomToCountry(id, {context: 3})` → name it.
  `mixed` (daily challenge, `config.daily`): 10 questions from `dailyRng('daily')` over the world, cycling
  flag/capital/mapid/shape, choice mode. `review`: questions from `store.dueItems` + `store.weakItems` across
  skills (skill→variant: map→mapid, flag→flag, capital→capital, shape→shape), capped at 15. With `config.ids`, use
  those ids with each id's weakest skill. If fewer than 5, top up with unseen countries from the region.
- Pool: `config.ids` or `countriesIn(region)`; length `count` ('all' = whole pool); seeded order.
- Choice mode: 4 options, distractors from the same subregion, then continent, then anywhere. Keys `1`–`4`.
  Type mode: Enter submits; forgive 1 typo for answers ≥ 6 letters (`editDistance` ≤ 1) and say so; a Skip button
  counts as wrong. Match countries against **all** countries so wrong-but-real answers are named in feedback.
- After each answer: a `.reveal-card` (✓/✗, the correct answer, one learning fact such as capital, continent or
  neighbours). Auto-advance ~1.1 s after correct; after wrong, wait for Enter/Next so they can study. Progress dots.
  `session.correct/wrong({ id, skill: question's skill, points: 10 })`. Finish with `missed`, `details`
  (`expected` = name or capital), and `mapStates` for `mapid`.

**findmap engine** (`js/quizzes/findmap.js`, `css/modes/findmap.css`): "Find X" → click it on the map.
- Pool `config.ids` or region; `count`; WorldMap with region rotation, `setInPlay(pool or region)` when not world,
  `focusRegion`. Top prompt bar: flag-sm + big name + 3 attempt pips + Skip.
- First wrong click → `session.wrong({id, skill:'map'})` once per question (mastery), later misses only
  `breakCombo()`. Feedback: flash the clicked country, "That's Peru. Bolivia is 610 km south-east", with an arrow
  rotated by `bearing(clicked.center, target.center)`. Ocean click: "That's ocean. X is N km NE of there"
  (`pointToCountry`). After 3 misses, reveal (`missed`, pulse, `zoomToCountry`) with a Next button.
- Found on try 1/2/3 → points 10/5/3 (tries 2 and 3: `session.correct({ points })` **without** id/skill, so
  mastery keeps the first-try miss). States `correct` (first try) or `found`. Auto-next after ~700 ms.
- Finish: score = found within 3 tries, `missed`, `mapStates`, `details`.

**mystery engine** (`js/quizzes/mystery.js`, `css/modes/mystery.css`): hot/cold.
- Hidden target from the region pool (seeded). Guess by typing (autocomplete via `geo.countryMatcher.suggest`,
  arrows + Enter) **or by clicking the map**. Any real country is a valid guess, even outside the region.
- Each guess: `countryDistance(guess, target)` → `setFill` from `d3.scaleSequential(d3.interpolateYlOrRd)
  .domain([12000, 0])` (clamped), 0 km = "Borders it!". A guess list sorted by distance shows flag, name, km, and
  an arrow rotated by `bearing` toward the target, with the closest one highlighted.
- Hints unlocked after 5 / 8 / 12 guesses: continent, subregion, first letter (each lowers stars).
- Win: `session.correct({ points: max(10, 60 - 5*(n-1)) })`, confetti, finish `{ score: 1, total: 1, metric:
  { label: 'Guesses', value: n, lowerIsBetter: true, stars: n<=3?3:n<=6?2:n<=10?1:0 }, mapStates }`.
  Give up reveals the target (zoom + pulse). `showCombo: false`.

**borders engine** (`js/quizzes/borders.js`, `css/modes/borders.css`): Borders Blitz.
- Pool = region countries with ≥ 1 land border inside the pool; others greyed (`setInPlay(pool)`).
- Typing works like typeall (auto-accept + ambiguity wait + Enter). Naming X marks X `correct` and its in-pool
  neighbours `found`; covered = union. Naming an already-covered-but-unguessed country is allowed (it expands);
  naming an already-guessed one gives "already used". A real country outside the pool gets "has no land borders here".
- XP: `session.correct({ points: 3 * newlyCovered })`. Timer `config.timeLimit`. Side panel: guess log
  ("Germany +9"), coverage bar, tip ("countries with many neighbours cover the most ground").
- Finish: score covered/total, metric `{label:'Guesses', value, lowerIsBetter: true}`, missed, mapStates.

**atlas view** (`js/views/atlas.js`, `css/views/atlas.css`, export `mount(root, params, query)`).
- Full-height map + right info panel (~380 px). Toolbar: search with autocomplete (`/` focuses), region chips
  (`focusRegion`), Random button. Tooltips with country names; territories show "Greenland · Denmark".
- Select (click / search / `#/atlas/:id`): state `selected`, neighbours `neighbor`, `zoomToCountry`, capital
  marker, `store.markAtlasSeen(id)`, `history.replaceState` the URL. Panel: flag-lg, name + official, continent and
  subregion chips, facts (capital + note, population + rank, area + rank, density, landlocked, languages,
  currencies, demonym, UN status), neighbour chips (click to select), "Your mastery" badges per skill, CTAs:
  "Practice this country" → `#/play/review?ids=ID`, "Quiz this region" → `#/play/find?region=…`.
- No selection: a welcoming intro + continent counts + tips. Esc clears selection. Territory click → small card.

**progress view** (`js/views/progress.js`, `css/views/progress.css`, export `mount(root)`).
- Header: big level badge, title, XP bar, total XP, streak current/best, quizzes played, accuracy, achievements x/y.
- Activity heatmap: the last 18 weeks of `getState().history` (XP per day), 5 intensity levels, tooltips.
- Mastery: skill tabs (Map / Flags / Capitals / Shapes) → WorldMap `setFill` per `masteryLevel` (learning amber,
  familiar blue, mastered green, new = default land), legend with counts, per-continent bars, "Review N due" CTA.
- Achievements grid (unlocked: tier-coloured medal + date; locked: muted + lock icon). Personal-bests table from
  `getState().bests` (keys `quizId|region|mode`) with stars, score and time. Empty states for new players.

## The agent team (`.claude/agents/`, `.claude/workflows/`)

| Agent | Model | Job |
|---|---|---|
| `geo-builder` | opus · high | implements features to spec, owns only its assigned files |
| `code-reviewer` | opus · high | read-only review: bugs, contract violations, leaks, a11y; returns findings |
| `ui-designer` | sonnet · high | visual polish, layout, motion, copy, within the design tokens |
| `qa-tester` | sonnet · medium | drives the app headlessly (`tools/shot.py`) and reports reproducible bugs with screenshots |
| `data-curator` | haiku · medium | verifies and curates geography data (aliases, capitals, notes), rebuilds `data/` |

Workflows: `/ship-feature` (build → review → fix → QA → fix for one feature) and `/review-app` (parallel
code + UX + data + runtime audit with a consolidated report).

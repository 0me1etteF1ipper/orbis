/**
 * Engine: Grow the Map (chain). Start from one country and build the whole map, naming only countries that
 * border what you already have.
 *
 * Pool: the region's countries with at least one land border inside the region (islands are greyed out with
 * setInPlay). The pool's border graph splits into landmasses (connected components): World = Afro-Eurasia, the
 * Americas, Haiti + Dominican Republic, Ireland + United Kingdom. The start (config.ids[0] when it is in the pool,
 * else a seeded pick from the largest landmass) is placed for you. A valid answer is an unplaced pool country that
 * borders a placed one (the "frontier", tinted on the map). When a landmass is complete, the next largest one
 * unlocks with its own seed, so the entire map can be built.
 *
 * Typing goes through the shared answer box (js/quiz/answer-input.js): no-space names, abbreviations (UK, DRC,
 * S Korea), shared names (Congo: the one touching your map wins), the "UK vs Ukraine" wait, typo acceptance on Enter.
 */
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { geo, REGIONS, countriesIn, flagUrl, mapOptionsForRegion, regionOf } from '../core/data.js';
import { WorldMap } from '../map/worldmap.js';
import { attachAnswerInput, orList } from '../quiz/answer-input.js';
import { mulberry32, pick, shuffle } from '../core/rng.js';
import { confetti, toast } from '../core/fx.js';

const POINTS = 4;
const COMBO_DECAY_MS = 10000;
const LINK_MS = 1600; // how long the "grew from" line stays on the map
const FINISH_MS = 1600; // pause on the completed map before the results
const FOLLOW_MAX_SCALE = 5; // the camera follows the growing map, never closer than this

const nameOf = (id) => geo.byId.get(id)?.name || id;
const andList = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Connected components of the pool's border graph, largest first. */
function components(ids, adj) {
  const seen = new Set();
  const out = [];
  for (const start of ids) {
    if (seen.has(start)) continue;
    const comp = [start];
    seen.add(start);
    for (let i = 0; i < comp.length; i++) {
      for (const nb of adj.get(comp[i])) {
        if (!seen.has(nb)) {
          seen.add(nb);
          comp.push(nb);
        }
      }
    }
    out.push(comp);
  }
  return out.sort((a, b) => b.length - a.length || nameOf(a[0]).localeCompare(nameOf(b[0])));
}

/** A readable name for a landmass: its countries when small, else its continents. */
function landmassName(ids, regionKey, single) {
  if (ids.length <= 3) return andList([...ids].map(nameOf).sort());
  const conts = [...new Set(ids.map((id) => geo.byId.get(id).continent))].sort();
  if (single) return regionOf(regionKey).label;
  if (conts.length === 1) return `Mainland ${conts[0]}`;
  if (['Africa', 'Asia', 'Europe'].every((k) => conts.includes(k))) return 'Afro-Eurasia';
  if (conts.every((k) => k.endsWith(' America'))) return 'the Americas';
  return andList(conts);
}

export default {
  start(stage, { quiz, config, session }) {
    const rand = mulberry32(config.seed);
    const regionLabel = regionOf(config.region).label;
    const isWorld = config.region === 'world';
    const base = countriesIn(config.region);
    const baseIds = new Set(base.map((c) => c.id));
    const pool = base.filter((c) => c.borders.some((b) => baseIds.has(b)));
    const poolIds = new Set(pool.map((c) => c.id));

    /* ---------- nothing to grow (Oceania: islands, and Papua New Guinea only borders Indonesia, in Asia) */
    if (!pool.length) {
      const seeds = base.filter((c) => c.borders.length).slice(0, 3);
      const timed = config.timed ? '&timed=1' : '';
      const why = seeds.map((c) => `${c.name}'s only land ${c.borders.length === 1 ? 'border is' : 'borders are'} with ${andList(c.neighbors.map((n) => `${n.name} (${n.continent})`))}`);
      stage.append(h('div.chain-empty',
        h('div.empty-state',
          h(`div.hud-icon.hue-${quiz.hue}`, icon(quiz.icon, { size: 22 })),
          h('h2', `No land borders inside ${regionLabel}`),
          h('p.muted', `Every country in ${regionLabel} is an island or only borders countries in other regions${why.length ? `. ${why.join('. ')}.` : '.'}`),
          seeds.length ? h('div.chain-empty-actions', seeds.map((c) => h('a.btn.btn-primary',
            { href: `#/play/chain?region=world&ids=${c.id}${timed}` }, icon('globe', { size: 16 }), `Grow the world from ${c.name}`))) : null,
          h('p.muted.small', 'Or pick a region with land borders:'),
          h('div.chain-empty-regions', REGIONS.filter((r) => r.key !== config.region && r.key !== 'world'
            && countriesIn(r.key).some((c) => c.borders.some((b) => geo.byId.get(b)?.region === r.key)))
            .map((r) => h('a.btn.btn-secondary.btn-sm', { href: `#/play/chain?region=${r.key}${timed}` }, r.label))),
          h('a.btn.btn-ghost', { href: '#/' }, icon('home', { size: 16 }), 'Back home'))));
      return { destroy() {} };
    }

    const adj = new Map(pool.map((c) => [c.id, c.borders.filter((b) => poolIds.has(b))]));
    const comps = components(pool.map((c) => c.id), adj);
    const compOf = new Map();
    comps.forEach((comp, i) => comp.forEach((id) => compOf.set(id, i)));
    const lands = comps.map((ids, i) => ({ i, ids, name: landmassName(ids, config.region, comps.length === 1), placed: 0, unlocked: false }));

    const wanted = config.ids && config.ids[0];
    const startId = wanted && poolIds.has(wanted) ? wanted : pick(comps[0], rand);
    let startNote = null; // why the requested start (config.ids[0]) could not be used
    if (wanted && !poolIds.has(wanted)) {
      const w = geo.byId.get(wanted);
      startNote = !w.borders.length ? `${w.name} has no land borders, so `
        : baseIds.has(wanted) ? `${w.name} has no land borders inside ${regionLabel}, so `
          : `${w.name} is outside ${regionLabel}, so `;
    }

    const placed = new Map(); // id → the placed neighbour it grew from (null for seeds)
    const seeds = new Set();
    const frontier = new Set();
    const hinted = new Set();
    const timers = new Set();
    let hints = 0;
    let activeLand = null; // the landmass being built (only one at a time: the next unlocks when it is complete)
    let lastCorrect = performance.now();
    let phase = 'play'; // 'play' | 'complete' (whole map built, results follow)
    let ended = false;

    /* ---------- layout */
    const input = h('input.answer-input', {
      type: 'text', placeholder: 'Name a country that borders your map…', autocomplete: 'off', autocorrect: 'off',
      autocapitalize: 'off', spellcheck: false, 'aria-label': 'Country name',
    });
    const feedback = h('div.answer-feedback', { 'aria-live': 'polite' });
    const hintBtn = h('button.btn.btn-ghost.btn-sm', { type: 'button', title: 'Highlight a country you can add (breaks your combo)' },
      icon('lightbulb', { size: 16 }), 'Hint');
    const mapBox = h('div.chain-map');
    const frontierText = h('span');
    const frontierChip = h('div.chain-frontier', { 'aria-live': 'polite' }, h('i.chain-swatch'), frontierText);
    const mapWrap = h('div.chain-mapwrap', mapBox, frontierChip);

    const builtEl = h('span.chain-built', '0');
    const pctEl = h('span.chain-pct', '0%');
    const barFill = h('i');
    const bar = h('div.chain-bar', {
      role: 'progressbar', 'aria-label': 'Countries placed', 'aria-valuemin': '0', 'aria-valuemax': String(pool.length),
    }, barFill);
    const landsCount = h('span.chain-title-extra');
    const landsList = h('ol.chain-lands');
    const logEmpty = h('li.chain-log-empty', 'Each country you add appears here, with the neighbour it grew from.');
    const logList = h('ol.chain-log', { 'aria-label': 'Countries added, newest first' }, logEmpty);
    const islands = base.length - pool.length;

    const side = h('aside.chain-side', { 'aria-label': 'Map progress' },
      h('section.chain-progress',
        h('div.chain-title', icon('layers', { size: 15 }), 'Your map'),
        h('div.chain-progress-head', h('div', builtEl, h('span.chain-of', ` / ${pool.length} countries`)), pctEl),
        bar,
        islands ? h('p.chain-note', `${plural(islands, 'country', 'countries')} without land borders ${isWorld ? '' : `in ${regionLabel} `}${islands === 1 ? 'is' : 'are'} greyed out.`) : null),
      comps.length > 1 ? h('section.chain-lands-wrap', h('div.chain-title', icon('globe', { size: 15 }), 'Landmasses', landsCount), landsList) : null,
      h('section.chain-log-wrap', h('div.chain-title', icon('link', { size: 15 }), 'Chain'), logList));

    stage.append(h('div.chain',
      h('div.chain-main',
        h('div.answer-bar', h('label.answer-field', icon('keyboard', { size: 18 }), input), hintBtn),
        feedback,
        mapWrap),
      side));

    /* ---------- map */
    const map = new WorldMap(mapBox, {
      ...mapOptionsForRegion(config.region),
      tooltipAll: true,
      tooltip: (c) => {
        if (placed.has(c.id)) {
          if (c.id === startId) return `${c.name} · your start`;
          if (seeds.has(c.id)) return `${c.name} · new landmass`;
          return `${c.name} · via ${nameOf(placed.get(c.id))}`;
        }
        if (frontier.has(c.id)) return 'You can add this one';
        if (poolIds.has(c.id)) return null;
        if (baseIds.has(c.id)) return `${c.name} · no land borders${isWorld ? '' : ` in ${regionLabel}`}`;
        return null;
      },
      territoryTooltip: (f) => (f ? `${f.properties.name} · ${f.properties.of}` : null),
      onClick: () => input.focus(),
      onBackgroundClick: () => input.focus(),
    });
    map.setInPlay([...poolIds]);
    map.focusRegion(config.region, { duration: 0 });

    // The camera follows the map as it grows, until the player zooms or pans themselves.
    let follow = true;
    map.zoom.on('zoom.chain', (e) => {
      if (e.sourceEvent) follow = false;
    });
    const onMapControl = (e) => {
      if (e.target.closest('.map-controls')) follow = false;
    };
    mapBox.addEventListener('click', onMapControl);
    function frame(duration = 700) {
      if (!follow || !activeLand) return;
      map.fitIds(activeLand.ids.filter((id) => placed.has(id) || frontier.has(id)), { duration, maxScale: FOLLOW_MAX_SCALE });
    }

    /* ---------- session */
    session.begin({ total: pool.length, timeLimit: config.timeLimit, onTimeUp: () => end(false), scoreLabel: 'Countries placed' });
    session.onGiveUp = () => end(phase === 'play'); // once the map is complete, Give up just skips the wait

    const decay = setInterval(() => {
      if (!session.isPaused && session.combo > 0 && performance.now() - lastCorrect > COMBO_DECAY_MS) session.breakCombo();
    }, 500);

    /* ---------- helpers */
    const later = (fn, ms) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };
    const say = (node, cls = '') => {
      feedback.className = 'answer-feedback ' + cls;
      feedback.replaceChildren(node);
    };
    const shake = () => {
      input.classList.remove('shake');
      void input.offsetWidth;
      input.classList.add('shake');
    };

    function renderProgress() {
      const n = placed.size;
      builtEl.textContent = String(n);
      pctEl.textContent = `${Math.floor((n / pool.length) * 100)}%`;
      barFill.style.width = `${(n / pool.length) * 100}%`;
      bar.setAttribute('aria-valuenow', String(n));
      const f = frontier.size;
      frontierText.textContent = phase === 'complete' ? 'Map complete!' : f === 1 ? '1 country can be added now' : `${f} countries can be added now`;
      frontierChip.classList.toggle('is-done', phase === 'complete');
      if (comps.length > 1) {
        const done = lands.filter((l) => l.placed === l.ids.length).length;
        landsCount.textContent = `${done} / ${lands.length}`;
        landsList.replaceChildren(...lands.map((l) => {
          const complete = l.placed === l.ids.length;
          const state = complete ? '.is-done' : l.unlocked ? '.is-active' : '.is-locked';
          return h(`li.chain-land${state}`,
            h('span.chain-land-icon', icon(complete ? 'check' : l.unlocked ? 'map-pin' : 'lock', { size: 13 })),
            h('span.chain-land-name', l.unlocked || complete ? cap(l.name) : `Landmass ${l.i + 1}`),
            h('span.chain-land-count', `${l.placed} / ${l.ids.length}`));
        }));
      }
    }

    function logEntry(id, sub, cls = '') {
      logEmpty.remove();
      logList.prepend(h(`li.chain-entry${cls}`,
        h('img.flag-xs', { src: flagUrl(id), alt: '' }),
        h('span.chain-entry-name', nameOf(id)),
        h('span.chain-entry-sub', sub)));
    }

    /** Put a country on the map and refresh the frontier around it. */
    function place(id, via) {
      placed.set(id, via);
      frontier.delete(id);
      hinted.delete(id);
      lands[compOf.get(id)].placed++;
      map.setState(id, 'correct');
      map.pulse(id, { cls: 'pulse-good' });
      for (const nb of adj.get(id)) {
        if (placed.has(nb) || frontier.has(nb)) continue;
        frontier.add(nb);
        map.setState(nb, 'neighbor');
      }
      if (via) {
        const line = map.addLine(geo.byId.get(via).center, geo.byId.get(id).center, { cls: 'chain-link' });
        if (line) later(() => line.remove(), LINK_MS);
      }
    }

    /** Seed a landmass (the start, or the next one once the current landmass is complete). */
    function seed(id, first) {
      const land = lands[compOf.get(id)];
      land.unlocked = true;
      activeLand = land;
      seeds.add(id);
      place(id, null);
      session.setScore(placed.size);
      map.addLabel(id, nameOf(id), { cls: 'chain-seed-label' });
      logEntry(id, first ? 'start' : 'new landmass', '.is-seed');
      if (!first) {
        follow = true; // always bring a new landmass into view
        frame(900);
        later(() => map.pulse(id), 900);
      }
    }

    /** The frontier is empty: either everything is placed, or the next landmass unlocks. */
    function afterPlace() {
      if (placed.size === pool.length) {
        complete();
        return true;
      }
      if (frontier.size) return false;
      const done = activeLand;
      const next = lands.find((l) => !l.unlocked);
      const seedId = pick(next.ids, rand);
      seed(seedId, false);
      say(h('span', icon('globe', { size: 16 }), ' ', h('b', 'New landmass!'),
        ` You completed ${done.name}. Start from ${nameOf(seedId)}: ${plural(next.ids.length - 1, 'more country', 'more countries')} to add.`), 'is-info');
      toast({ title: 'New landmass!', msg: `Start from ${nameOf(seedId)} (${next.name}).`, icon: 'globe', kind: 'gold', timeout: 2600 });
      return true;
    }

    function complete() {
      phase = 'complete';
      input.readOnly = true;
      input.placeholder = 'Map complete!';
      hintBtn.disabled = true;
      renderProgress();
      say(h('span', icon('check', { size: 16 }), ` You built ${isWorld ? 'the whole world' : `all of ${regionLabel}`}: ${plural(pool.length, 'country', 'countries')}!`), 'is-good');
      map.focusRegion(config.region, { duration: 900 });
      const b = mapWrap.getBoundingClientRect();
      confetti({ origin: [b.left + b.width / 2, b.top + b.height / 3] });
      const finishLater = () => later(() => (session.isPaused ? finishLater() : end(false)), FINISH_MS);
      finishLater();
    }

    /* ---------- answering */
    function grow(id, how) {
      const c = geo.byId.get(id);
      if (!frontier.has(id)) {
        notYet(id);
        return;
      }
      const vias = adj.get(id).filter((nb) => placed.has(nb));
      // The neighbour placed most recently feels most like a chain.
      const order = [...placed.keys()];
      const via = vias.reduce((best, x) => (order.indexOf(x) > order.indexOf(best) ? x : best), vias[0]);
      place(id, via);
      lastCorrect = performance.now();
      session.correct({ points: POINTS, anchor: input });
      session.setScore(placed.size);
      logEntry(id, `via ${nameOf(via)}`);
      if (!afterPlace()) {
        frame();
        say(h('span', icon('check', { size: 16 }), ` ${c.name}`,
          how === 'fuzzy' ? h('span', `. Close enough! It's spelled `, h('b', c.name)) : null,
          h('span.muted', ` · grew from ${nameOf(via)}`)), 'is-good');
      }
      renderProgress();
    }

    /** An unplaced pool country that doesn't touch the map yet. */
    function notYet(id) {
      const c = geo.byId.get(id);
      session.breakCombo();
      map.flash(id, 'wrong', 1100);
      if (!lands[compOf.get(id)].unlocked) {
        say(h('span', icon('lock', { size: 16 }), ` ${c.name} is on another landmass. It unlocks once you complete ${activeLand.name}.`), 'is-warn');
      } else {
        say(h('span', icon('info', { size: 16 }), ' ', h('b', 'Not yet: '), `${c.name} doesn't touch your map. Grow toward it!`), 'is-warn');
      }
      shake();
    }

    function rejectOutside(id) {
      const c = geo.byId.get(id);
      let msg;
      if (!c.borders.length) msg = `${c.name} has no land borders, so it can't join a land chain.`;
      else if (baseIds.has(id)) msg = `${c.name}'s land borders are all outside ${regionLabel}, so it is greyed out.`;
      else msg = `${c.name} is in ${c.continent}, outside ${regionLabel}.`;
      say(h('span', icon('info', { size: 16 }), ' ', msg), 'is-warn');
      map.pulse(id, { cls: 'pulse-bad' });
      session.breakCombo();
    }

    const answer = attachAnswerInput(input, {
      pool: poolIds,
      isOpen: (id) => !placed.has(id),
      isActive: () => !ended && phase === 'play' && !session.isPaused,
      onAccept: (id, { how }) => grow(id, how),
      onAlready: (id) => say(h('span', `${nameOf(id)} is already on your map.`), 'is-warn'),
      onOutside: (id) => rejectOutside(id),
      onShared: (ids, text) => {
        const touching = ids.filter((id) => frontier.has(id));
        if (touching.length === 1) {
          input.value = '';
          grow(touching[0], 'exact');
          return;
        }
        say(h('span', `“${text.trim()}” could be ${orList(ids)}. Add a little more.`), 'is-info');
      },
      onNote: (msg) => say(h('span', icon('info', { size: 16 }), ' ', msg), 'is-warn'),
      onWaiting: (id, others) => say(h('span', 'Press ', h('kbd', 'Enter'), ' or space for ', h('b', nameOf(id)),
        others.length ? `, or keep typing for ${orList(others)}` : ', or keep typing'), 'is-info'),
      onUnknown: (text, near) => {
        say(h('span', `“${text.trim()}” is not a country we know.`, near.length ? ` Did you mean ${orList(near)}?` : ' Check the spelling?'), 'is-bad');
        shake();
        session.breakCombo();
      },
    });

    /* ---------- hint: highlight a frontier country */
    function hint() {
      if (ended || phase !== 'play' || session.isPaused || !frontier.size) return;
      const fresh = [...frontier].filter((id) => !hinted.has(id));
      const id = shuffle(fresh.length ? fresh : [...frontier])[0];
      const c = geo.byId.get(id);
      hinted.add(id);
      hints++;
      session.breakCombo();
      map.setState(id, 'hint');
      map.pulse(id);
      const letters = c.name.replace(/[^A-Za-z]/g, '').length;
      say(h('span', icon('lightbulb', { size: 16 }), ` The highlighted country starts with “${c.name[0]}” (${letters} letters).`), 'is-info');
      input.focus();
    }
    hintBtn.addEventListener('click', hint);

    // Typing anywhere focuses the answer box.
    const onKey = (e) => {
      if (ended || session.isPaused || document.querySelector('.modal-backdrop')) return;
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement !== input) input.focus();
    };
    window.addEventListener('keydown', onKey);

    /* ---------- go */
    seed(startId, true);
    frame(0);
    const startC = geo.byId.get(startId);
    say(h('span', icon('map-pin', { size: 16 }), ' ', startNote ? `${startNote}your map starts with ` : 'Your map starts with ', h('b', startC.name),
      '. Name a country that borders it, then keep growing.'), 'is-info');
    renderProgress();
    later(() => input.focus(), 50);

    /* ---------- end */
    function end(gaveUp) {
      if (ended) return;
      ended = true;
      answer.destroy();
      clearInterval(decay);
      for (const t of timers) clearTimeout(t);
      timers.clear();
      const missed = pool.filter((c) => !placed.has(c.id)).map((c) => c.id);
      const mapStates = {};
      for (const id of placed.keys()) mapStates[id] = seeds.has(id) ? 'found' : 'correct';
      for (const id of missed) mapStates[id] = 'missed';
      session.finish({
        score: placed.size,
        total: pool.length,
        gaveUp,
        missed,
        mapStates,
        metric: { label: 'Hints', value: hints, lowerIsBetter: true },
      });
    }

    return {
      destroy() {
        ended = true;
        answer.destroy();
        clearInterval(decay);
        for (const t of timers) clearTimeout(t);
        timers.clear();
        window.removeEventListener('keydown', onKey);
        mapBox.removeEventListener('click', onMapControl);
        map.zoom.on('zoom.chain', null);
        map.destroy();
      },
    };
  },
};

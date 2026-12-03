/**
 * Engine: Borders Blitz (borders).
 *
 * Pool: the region's countries (or config.ids) that share a land border with another pool country. Islands and
 * countries whose only borders lie elsewhere are greyed out (setInPlay) and excluded.
 * Naming a country marks it `correct` and covers its in-pool neighbours (`found`); covered = named ∪ neighbours.
 * Naming a covered-but-unnamed country is allowed (it spreads further); naming an already named one is not.
 * Score = covered / total, and fewer guesses is better (metric "Guesses", lower is better).
 *
 * Typing mirrors typeall: exact names auto-accept unless they are also the start of another open answer
 * (Niger → Nigeria), in which case Enter or a short pause accepts. Real countries outside the pool are explained
 * ("has no land borders here") instead of being silently ignored.
 */
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { geo, REGIONS, countriesIn, flagUrl, mapOptionsForRegion, regionOf, haversine } from '../core/data.js';
import { norm, editDistance } from '../core/match.js';
import { WorldMap } from '../map/worldmap.js';
import { shuffle } from '../core/rng.js';

const COMBO_DECAY_MS = 10000;
const AMBIGUOUS_WAIT_MS = 1400;
const POINTS = 3; // XP per newly covered country
const HINT_POINTS = 1; // … when the named country was revealed by a hint
const WAVE_STEP_MS = 45; // stagger of the neighbour fill animation
const LINK_MS = 1500; // how long the link lines stay on the map

/** Neighbours of id inside the pool. */
function poolGraph(pool, poolIds) {
  return new Map(pool.map((c) => [c.id, c.borders.filter((b) => poolIds.has(b))]));
}

/** Greedy cover: a good (not always minimal) number of guesses that covers every pool country. */
function greedyPar(ids, adj) {
  const uncovered = new Set(ids);
  let n = 0;
  while (uncovered.size) {
    let best = null;
    let bestGain = -1;
    for (const id of ids) {
      let gain = uncovered.has(id) ? 1 : 0;
      for (const nb of adj.get(id)) if (uncovered.has(nb)) gain++;
      if (gain > bestGain) {
        bestGain = gain;
        best = id;
      }
    }
    uncovered.delete(best);
    for (const nb of adj.get(best)) uncovered.delete(nb);
    n++;
  }
  return n;
}

/** Sizes of the connected components each pool country belongs to (island pairs such as Haiti + Dominican Rep.). */
function componentSizes(ids, adj) {
  const size = new Map();
  for (const start of ids) {
    if (size.has(start)) continue;
    const comp = [start];
    const seen = new Set(comp);
    for (let i = 0; i < comp.length; i++) {
      for (const nb of adj.get(comp[i])) {
        if (!seen.has(nb)) {
          seen.add(nb);
          comp.push(nb);
        }
      }
    }
    for (const id of comp) size.set(id, comp.length);
  }
  return size;
}

/** Regions that actually have land borders to chain (for the empty-pool screen). */
function playableRegions(exclude) {
  return REGIONS.filter((r) => r.key !== exclude && countriesIn(r.key).some((c) => c.borders.some((b) => {
    const nb = geo.byId.get(b);
    return nb && (r.key === 'world' || nb.region === r.key);
  })));
}

function sovereignOf(f) {
  const of = (f.properties && f.properties.of) || '';
  return of.replace(/\s*\(.*\)\s*$/, '');
}

export default {
  start(stage, { quiz, config, session }) {
    const base = config.ids ? config.ids.map((id) => geo.byId.get(id)).filter(Boolean) : countriesIn(config.region);
    const baseIds = new Set(base.map((c) => c.id));
    const pool = base.filter((c) => c.borders.some((b) => baseIds.has(b)));
    const poolIds = new Set(pool.map((c) => c.id));
    const regionLabel = regionOf(config.region).label;
    const where = config.ids ? 'in this practice set' : config.region === 'world' ? '' : `in ${regionLabel}`;

    /* ---------- nothing to chain (e.g. Oceania: islands, and Papua New Guinea only borders Asia) */
    if (!pool.length) {
      const timed = config.timed ? 1 : 0;
      stage.append(h('div.borders-empty',
        h('div.empty-state',
          h(`div.hud-icon.hue-${quiz.hue}`, icon(quiz.icon, { size: 22 })),
          h('h2', config.ids ? 'No shared borders here' : `No land borders in ${regionLabel}`),
          h('p.muted', config.ids
            ? 'None of these countries border each other, so there is nothing to chain together.'
            : `Every country in ${regionLabel} is an island or only borders countries in other regions, so there is nothing to chain together. Pick another region:`),
          h('div.borders-empty-regions', playableRegions(config.region).map((r) => h('a.btn.btn-secondary.btn-sm',
            { href: `#/play/borders?region=${r.key}&timed=${timed}` }, r.label))),
          h('a.btn.btn-ghost', { href: '#/' }, icon('home', { size: 16 }), 'Back home'))));
      return { destroy() {} };
    }

    const adj = poolGraph(pool, poolIds);
    const par = greedyPar(pool.map((c) => c.id), adj);
    const compSize = componentSizes(pool.map((c) => c.id), adj);
    const territoryByName = new Map(geo.territories.map((f) => [norm(f.properties.name), f]));

    const guessed = new Set(); // ids the player named
    const covered = new Map(); // id → id of the guess that covered it (itself when named first)
    const open = new Set(poolIds); // not named yet: still valid answers (drives the ambiguity wait)
    const hinted = new Set();
    const timers = new Set();
    let idleTimer = null;
    let lastCorrect = performance.now();
    let bestGain = 0;
    let bestEntry = null;
    let ended = false;

    /* ---------- layout */
    const input = h('input.answer-input', {
      type: 'text', placeholder: 'Name a country…', autocomplete: 'off', autocorrect: 'off',
      autocapitalize: 'off', spellcheck: false, 'aria-label': 'Country name',
    });
    const feedback = h('div.answer-feedback', { 'aria-live': 'polite' },
      h('span.muted', 'Each country you name also fills in its neighbours. Exact names count instantly.'));
    const hintBtn = h('button.btn.btn-ghost.btn-sm', { type: 'button', title: 'Show a country that covers a lot of ground (breaks your combo)' },
      icon('lightbulb', { size: 16 }), 'Hint');
    const mapBox = h('div.borders-map');

    const pctEl = h('span.borders-pct', '0%');
    const countEl = h('span.borders-count', `0 / ${pool.length}`);
    const barNamed = h('i.borders-bar-named');
    const barFound = h('i.borders-bar-found');
    const bar = h('div.borders-bar', {
      role: 'progressbar', 'aria-label': 'Countries covered', 'aria-valuemin': '0',
      'aria-valuemax': String(pool.length), 'aria-valuenow': '0',
    }, barNamed, barFound);
    const keyNamed = h('b', '0');
    const keyFound = h('b', '0');
    const keyLeft = h('b', String(pool.length));
    const guessesEl = h('b.borders-stat-value', '0');
    const avgEl = h('b.borders-stat-value', '–');
    const tipText = h('p.borders-tip-text');
    const logEmpty = h('li.borders-log-empty', 'Your guesses will appear here, with how much ground each one covered.');
    const logList = h('ol.borders-log', { 'aria-label': 'Your guesses, newest first' }, logEmpty);
    const stat = (label, valueEl, title) => h('div.borders-stat', { title }, h('span.borders-stat-label', label), valueEl);

    const side = h('aside.borders-side', { 'aria-label': 'Coverage and guess log' },
      h('section.borders-cover',
        h('div.borders-title', icon('layers', { size: 15 }), 'Coverage'),
        h('div.borders-cover-head', pctEl, countEl),
        bar,
        h('div.borders-key',
          h('span', h('i.borders-dot.is-named'), keyNamed, ' named'),
          h('span', h('i.borders-dot.is-found'), keyFound, ' via borders'),
          h('span', h('i.borders-dot'), keyLeft, ' to go')),
        h('div.borders-stats',
          stat('Guesses', guessesEl, 'Fewer guesses is better'),
          stat('Par', h('b.borders-stat-value', String(par)), `A strong route covers ${config.ids ? 'this set' : config.region === 'world' ? 'the world' : regionLabel} in ${par} guesses`),
          stat('Per guess', avgEl, 'Average countries covered per guess'))),
      h('section.borders-tip', { 'aria-live': 'polite' }, h('span.borders-tip-icon', icon('lightbulb', { size: 15 })), tipText),
      h('section.borders-log-wrap',
        h('div.borders-title', icon('link', { size: 15 }), 'Guess log'),
        logList));

    stage.append(h('div.borders',
      h('div.borders-main',
        h('div.answer-bar', h('label.answer-field', icon('keyboard', { size: 18 }), input), hintBtn),
        feedback,
        mapBox),
      side));

    /* ---------- map */
    const nameOf = (id) => geo.byId.get(id).name;
    const map = new WorldMap(mapBox, {
      ...mapOptionsForRegion(config.region),
      tooltipAll: true,
      tooltip: (c) => {
        if (guessed.has(c.id)) return `${c.name} · named`;
        if (covered.has(c.id)) return `${c.name} · via ${nameOf(covered.get(c.id))}`;
        if (poolIds.has(c.id)) return null;
        if (baseIds.has(c.id)) return `${c.name} · no land borders${where ? ' ' + where : ''}`;
        return null;
      },
      territoryTooltip: (f) => (f ? `${f.properties.name} · ${f.properties.of}` : null),
      onClick: () => input.focus(),
      onBackgroundClick: () => input.focus(),
    });
    map.setInPlay([...poolIds]);
    if (config.ids) map.fitIds([...poolIds], { duration: 0 });
    else map.focusRegion(config.region, { duration: 0 });

    /* ---------- session */
    session.begin({ total: pool.length, timeLimit: config.timeLimit, onTimeUp: () => end(false), scoreLabel: 'Countries covered' });
    session.onGiveUp = () => end(true);
    setTimeout(() => input.focus(), 50);

    const decay = setInterval(() => {
      if (!session.isPaused && session.combo > 0 && performance.now() - lastCorrect > COMBO_DECAY_MS) session.breakCombo();
    }, 500);

    /* ---------- feedback helpers */
    const say = (node, cls = '') => {
      feedback.className = 'answer-feedback ' + cls;
      feedback.replaceChildren(node);
    };
    const shake = () => {
      input.classList.remove('shake');
      void input.offsetWidth;
      input.classList.add('shake');
    };
    const later = (fn, ms) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };

    function setTip(gain = null) {
      let text;
      const uncovered = pool.filter((c) => !covered.has(c.id));
      if (!guessed.size) {
        text = 'Countries with many neighbours cover the most ground. Start with a big hub in the middle of the map.';
      } else if (gain === 0) {
        text = 'No new ground there. Look at the uncovered gaps and name a country inside one.';
      } else if (uncovered.length && uncovered.every((c) => compSize.get(c.id) <= 3)) {
        text = 'Borders can hide on islands too: look for small groups of countries that share one island.';
      } else if (gain != null && gain <= 2) {
        text = 'Coastal and edge countries add little. Aim for countries surrounded by others.';
      } else if (guessed.size % 2 === 0 && covered.size > guessed.size) {
        text = 'A covered country can still be named: it spreads the coverage to its own neighbours.';
      } else {
        text = 'Countries with many neighbours cover the most ground. Think about who sits between the gaps.';
      }
      tipText.textContent = text;
    }

    function updateCoverage() {
      const total = pool.length;
      const cov = covered.size;
      const named = guessed.size;
      pctEl.textContent = `${Math.floor((cov / total) * 100)}%`;
      countEl.textContent = `${cov} / ${total}`;
      barNamed.style.width = `${(named / total) * 100}%`;
      barFound.style.width = `${((cov - named) / total) * 100}%`;
      bar.setAttribute('aria-valuenow', String(cov));
      keyNamed.textContent = String(named);
      keyFound.textContent = String(cov - named);
      keyLeft.textContent = String(total - cov);
      guessesEl.textContent = String(named);
      avgEl.textContent = named ? (cov / named).toFixed(1) : '–';
    }

    function logGuess(c, gain, spread) {
      logEmpty.remove();
      const names = spread.map(nameOf);
      const sub = gain === 0
        ? 'Its neighbours were already covered'
        : names.length
          ? names.length > 4 ? `${names.slice(0, 4).join(', ')} +${names.length - 4} more` : names.join(', ')
          : 'No new neighbours';
      const entry = h(`li.borders-entry${gain === 0 ? '.is-zero' : ''}`,
        h('img.flag-xs', { src: flagUrl(c), alt: '' }),
        h('div.borders-entry-main', h('div.borders-entry-name', c.name), h('div.borders-entry-sub', { title: names.join(', ') }, sub)),
        h('span.borders-gain', `+${gain}`));
      if (gain > bestGain) {
        if (bestEntry) bestEntry.classList.remove('is-best');
        entry.classList.add('is-best');
        entry.title = 'Your best guess so far';
        bestGain = gain;
        bestEntry = entry;
      }
      logList.prepend(entry);
    }

    /** Animate the spread: neighbours fill in a wave (CSS, staggered via --borders-delay) and links flash. */
    function animateSpread(c, spread) {
      const byDistance = spread
        .map((id) => ({ id, d: haversine(c.center, geo.byId.get(id).center) }))
        .sort((a, b) => a.d - b.d);
      const lines = [];
      byDistance.forEach(({ id }, i) => {
        const delay = `${i * WAVE_STEP_MS}ms`;
        const path = mapBox.querySelector(`path.country[data-id="${id}"]`);
        if (path) path.style.setProperty('--borders-delay', delay);
        const line = map.addLine(c.center, geo.byId.get(id).center, { cls: 'borders-link' });
        if (line) {
          line.style.setProperty('--borders-delay', delay);
          lines.push(line);
        }
      });
      if (lines.length) later(() => lines.forEach((l) => l.remove()), LINK_MS + byDistance.length * WAVE_STEP_MS);
    }

    /* ---------- answering */
    function accept(id) {
      clearTimeout(idleTimer);
      const c = geo.byId.get(id);
      const wasCovered = covered.has(id);
      guessed.add(id);
      open.delete(id);
      let gain = 0;
      if (!wasCovered) {
        covered.set(id, id);
        gain++;
      }
      const spread = [];
      for (const nb of adj.get(id)) {
        if (covered.has(nb)) continue;
        covered.set(nb, id);
        spread.push(nb);
        gain++;
      }
      input.value = '';

      animateSpread(c, spread);
      map.setState(id, 'correct');
      for (const nb of spread) map.setState(nb, 'found');
      map.pulse(id, { cls: 'pulse-good' });

      if (gain) {
        lastCorrect = performance.now();
        const per = hinted.has(id) && !wasCovered ? HINT_POINTS : POINTS;
        session.correct({ points: per * gain, anchor: input });
      }
      session.setScore(covered.size);
      logGuess(c, gain, spread);
      updateCoverage();
      setTip(gain);

      if (gain === 0) {
        say(h('span', icon('info', { size: 16 }), ` ${c.name} adds no new ground: its neighbours were already covered.`), 'is-warn');
      } else {
        const extra = spread.length ? ` and ${spread.length} neighbour${spread.length === 1 ? '' : 's'}` : '';
        say(h('span', icon('check', { size: 16 }), ` ${c.name}${extra}: `, h('b', `+${gain}`), ` covered`), 'is-good');
      }
      if (covered.size === pool.length) end(false);
    }

    /** A real country that is not part of this round. */
    function rejectOutside(id) {
      const c = geo.byId.get(id);
      const msg = baseIds.has(id)
        ? `${c.name} has no land borders${where ? ' ' + where : ''}, so it is greyed out.`
        : config.ids ? `${c.name} is not in this practice set.` : `${c.name} is outside ${regionLabel}.`;
      say(h('span', icon('info', { size: 16 }), ' ', msg), 'is-warn');
      input.value = '';
      map.pulse(id, { cls: 'pulse-bad' });
      session.breakCombo();
    }

    /** Closest open answer by spelling, for a gentle "did you mean". */
    function closest(text) {
      const k = norm(text);
      if (k.length < 4) return null;
      let best = null;
      let bestD = Infinity;
      for (const id of open) {
        for (const a of geo.countryMatcher.aliasesById.get(id) || []) {
          if (Math.abs(a.length - k.length) > 2) continue;
          const d = editDistance(a, k);
          if (d < bestD) {
            bestD = d;
            best = id;
          }
        }
      }
      return bestD <= (k.length >= 8 ? 2 : 1) ? best : null;
    }

    function tryAccept(force = false) {
      if (ended || session.isPaused) return;
      const text = input.value;
      if (!norm(text)) return;
      const id = geo.countryMatcher.match(text, poolIds);
      if (id) {
        if (guessed.has(id)) {
          if (force || !geo.countryMatcher.isAmbiguous(text, id, open)) {
            say(h('span', `${nameOf(id)} is already used. Try a country in one of the uncovered gaps.`), 'is-warn');
            input.value = '';
          }
          return;
        }
        if (!force && geo.countryMatcher.isAmbiguous(text, id, open)) {
          say(h('span', 'Press ', h('kbd', 'Enter'), ` for ${nameOf(id)}, or keep typing…`), 'is-info');
          clearTimeout(idleTimer);
          idleTimer = setTimeout(() => tryAccept(true), AMBIGUOUS_WAIT_MS);
          return;
        }
        accept(id);
        return;
      }
      // Not a pool answer: explain real countries outside the pool (wait while it could still become one).
      const other = geo.countryMatcher.match(text);
      if (other) {
        if (force || !geo.countryMatcher.isAmbiguous(text, other, open)) rejectOutside(other);
        return;
      }
      if (!force) return;
      const terr = territoryByName.get(norm(text));
      if (terr) {
        const sov = sovereignOf(terr);
        say(h('span', icon('info', { size: 16 }), /^disputed/i.test(sov)
          ? ` ${terr.properties.name} is a disputed territory, not a country in this round.`
          : ` ${terr.properties.name} is a territory of ${sov}, not a country in this round.`), 'is-warn');
        input.value = '';
        return;
      }
      const guess = closest(text);
      say(h('span', `“${text.trim()}” is not a country name we know.`, guess ? ` Did you mean ${nameOf(guess)}?` : ' Check the spelling?'), 'is-bad');
      shake();
      session.breakCombo();
    }

    input.addEventListener('input', () => {
      clearTimeout(idleTimer);
      tryAccept(false);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        tryAccept(true);
      }
    });

    /* ---------- hint: the uncovered country that would cover the most ground */
    function hint() {
      if (ended || session.isPaused) return;
      const gainOf = (id) => 1 + adj.get(id).filter((nb) => !covered.has(nb)).length;
      const uncovered = pool.filter((c) => !covered.has(c.id)).map((c) => c.id);
      if (!uncovered.length) return;
      const fresh = uncovered.filter((id) => !hinted.has(id));
      const options = shuffle(fresh.length ? fresh : uncovered);
      const id = options.reduce((best, x) => (gainOf(x) > gainOf(best) ? x : best), options[0]);
      const c = geo.byId.get(id);
      hinted.add(id);
      session.breakCombo();
      map.setState(id, 'hint');
      map.pulse(id);
      const letters = c.name.replace(/[^A-Za-z]/g, '').length;
      const gain = gainOf(id);
      say(h('span', icon('lightbulb', { size: 16 }),
        ` The highlighted country starts with “${c.name[0]}” (${letters} letters) and would cover ${gain}.`), 'is-info');
      input.focus();
    }
    hintBtn.addEventListener('click', hint);

    // Typing anywhere focuses the answer box.
    const onKey = (e) => {
      if (ended || session.isPaused || document.querySelector('.modal-backdrop')) return;
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement !== input) input.focus();
    };
    window.addEventListener('keydown', onKey);

    updateCoverage();
    setTip();

    /* ---------- end */
    function end(gaveUp) {
      if (ended) return;
      ended = true;
      clearTimeout(idleTimer);
      clearInterval(decay);
      const missed = pool.filter((c) => !covered.has(c.id)).map((c) => c.id);
      const mapStates = {};
      for (const id of covered.keys()) mapStates[id] = guessed.has(id) ? 'correct' : 'found';
      for (const id of missed) mapStates[id] = 'missed';
      session.finish({
        score: covered.size,
        total: pool.length,
        gaveUp,
        missed,
        mapStates,
        metric: { label: 'Guesses', value: guessed.size, lowerIsBetter: true },
      });
    }

    return {
      destroy() {
        ended = true;
        clearTimeout(idleTimer);
        clearInterval(decay);
        for (const t of timers) clearTimeout(t);
        timers.clear();
        window.removeEventListener('keydown', onKey);
        map.destroy();
      },
    };
  },
};

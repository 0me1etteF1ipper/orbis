/**
 * Engine: "Name the Countries" (typeall) — REFERENCE IMPLEMENTATION for quiz engines.
 *
 * Contract every engine follows (see CLAUDE.md → "Quiz engine contract"):
 *   export default { start(stage, { quiz, config, session }) → { destroy() } }
 *   - render into `stage` only; never touch the HUD (the session owns it)
 *   - call session.begin({...}) once, then session.correct()/wrong()/setScore(), then session.finish({...})
 *   - set session.onGiveUp to finish with gaveUp: true and the right missed/mapStates
 *   - destroy() must clear every timer/listener and destroy any WorldMap
 *
 * Mechanics: type any country in the region; exact matches auto-accept (no Enter needed) unless the text is
 * also the start of another remaining answer (Niger → Nigeria), in which case Enter or a short pause accepts.
 * Combo decays if you go 10 s without a new country. Hints reveal a remaining country's location + first letter.
 */
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { geo, countriesIn, flagUrl, mapOptionsForRegion } from '../core/data.js';
import { norm } from '../core/match.js';
import { WorldMap } from '../map/worldmap.js';
import { shuffle } from '../core/rng.js';

const COMBO_DECAY_MS = 10000;
const AMBIGUOUS_WAIT_MS = 1400;
const POINTS = 4;

export default {
  start(stage, { config, session }) {
    const pool = countriesIn(config.region);
    const poolIds = new Set(pool.map((c) => c.id));
    const remaining = new Set(poolIds);
    const hinted = new Set();
    const found = [];
    let idleTimer = null;
    let lastCorrect = performance.now();
    let ended = false;

    /* ---------- layout */
    const input = h('input.answer-input', {
      type: 'text', placeholder: 'Type a country…', autocomplete: 'off', autocorrect: 'off',
      autocapitalize: 'off', spellcheck: false, 'aria-label': 'Country name',
    });
    const feedback = h('div.answer-feedback', { 'aria-live': 'polite' }, h('span.muted', 'Exact names are accepted instantly. No need to press Enter.'));
    const hintBtn = h('button.btn.btn-ghost.btn-sm', { type: 'button', title: 'Reveal a country (breaks your combo)' }, icon('lightbulb', { size: 16 }), 'Hint');
    const mapBox = h('div.typeall-map');
    const side = h('aside.typeall-side', { 'aria-label': 'Progress by group' });
    stage.append(h('div.typeall',
      h('div.typeall-main',
        h('div.answer-bar', h('label.answer-field', icon('keyboard', { size: 18 }), input), hintBtn),
        feedback,
        mapBox),
      side));

    /* ---------- map */
    const map = new WorldMap(mapBox, {
      ...mapOptionsForRegion(config.region),
      tooltip: (c) => (remaining.has(c.id) ? null : c.name),
      onClick: () => input.focus(),
      onBackgroundClick: () => input.focus(),
    });
    if (config.region !== 'world') map.setInPlay([...poolIds]);
    map.focusRegion(config.region, { duration: 0 });

    /* ---------- side panel: groups (continents for World, subregions otherwise) */
    const groupOf = (c) => (config.region === 'world' ? c.continent : c.subregion);
    const groups = new Map();
    for (const c of pool) {
      const k = groupOf(c);
      if (!groups.has(k)) groups.set(k, { name: k, total: 0, found: 0 });
      groups.get(k).total++;
    }
    for (const g of groups.values()) {
      g.count = h('span.group-count', `0 / ${g.total}`);
      g.bar = h('i');
      g.list = h('div.group-list');
      g.el = h('section.group', h('div.group-head', h('span.group-name', g.name), g.count), h('div.group-bar', g.bar), g.list);
    }
    side.append(h('div.side-title', icon('layers', { size: 16 }), config.region === 'world' ? 'By continent' : 'By subregion'),
      ...[...groups.values()].sort((a, b) => b.total - a.total).map((g) => g.el));

    /* ---------- session */
    session.begin({ total: pool.length, timeLimit: config.timeLimit, onTimeUp: () => end(false) });
    session.onGiveUp = () => end(true);
    setTimeout(() => input.focus(), 50);

    const decay = setInterval(() => {
      if (!session.isPaused && session.combo > 0 && performance.now() - lastCorrect > COMBO_DECAY_MS) session.breakCombo();
    }, 500);

    /* ---------- answering */
    const say = (node, cls = '') => {
      feedback.className = 'answer-feedback ' + cls;
      feedback.replaceChildren(node);
    };

    function accept(id) {
      clearTimeout(idleTimer);
      remaining.delete(id);
      found.push(id);
      input.value = '';
      const c = geo.byId.get(id);
      map.setState(id, 'correct');
      map.pulse(id, { cls: 'pulse-good' });
      lastCorrect = performance.now();
      session.correct({ points: hinted.has(id) ? 1 : POINTS, anchor: input });
      session.setScore(found.length);
      const g = groups.get(groupOf(c));
      g.found++;
      g.count.textContent = `${g.found} / ${g.total}`;
      g.bar.style.width = `${(g.found / g.total) * 100}%`;
      g.el.classList.toggle('is-complete', g.found === g.total);
      g.list.prepend(h('span.found-chip', h('img.flag-xs', { src: flagUrl(c), alt: '' }), c.name));
      say(h('span', icon('check', { size: 16 }), ` ${c.name}`), 'is-good');
      if (!remaining.size) end(false);
    }

    function tryAccept(force = false) {
      if (ended || session.isPaused) return;
      const text = input.value;
      if (!norm(text)) return;
      const id = geo.countryMatcher.match(text, poolIds);
      if (!id) {
        if (force) {
          say(h('span', `“${text}” is not a country in this quiz.`), 'is-bad');
          input.classList.remove('shake');
          void input.offsetWidth;
          input.classList.add('shake');
          session.breakCombo();
        }
        return;
      }
      if (!remaining.has(id)) {
        if (force || !geo.countryMatcher.isAmbiguous(text, id, remaining)) {
          say(h('span', `${geo.byId.get(id).name} is already on the map.`), 'is-warn');
          input.value = '';
        }
        return;
      }
      if (!force && geo.countryMatcher.isAmbiguous(text, id, remaining)) {
        say(h('span', 'Press ', h('kbd', 'Enter'), ` for ${geo.byId.get(id).name}, or keep typing…`), 'is-info');
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => tryAccept(true), AMBIGUOUS_WAIT_MS);
        return;
      }
      accept(id);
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

    function hint() {
      if (ended || session.isPaused || !remaining.size) return;
      const options = shuffle([...remaining].filter((id) => !hinted.has(id)));
      const id = options[0] || [...remaining][0];
      const c = geo.byId.get(id);
      hinted.add(id);
      session.breakCombo();
      map.setState(id, 'hint');
      map.pulse(id);
      const letters = c.name.replace(/[^A-Za-z]/g, '').length;
      say(h('span', icon('lightbulb', { size: 16 }), ` This one starts with “${c.name[0]}” (${letters} letters).`), 'is-info');
      input.focus();
    }
    hintBtn.addEventListener('click', hint);

    // Typing anywhere focuses the answer box.
    const onKey = (e) => {
      if (ended || session.isPaused || document.querySelector('.modal-backdrop')) return;
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement !== input) input.focus();
    };
    window.addEventListener('keydown', onKey);

    /* ---------- end */
    function end(gaveUp) {
      if (ended) return;
      ended = true;
      clearTimeout(idleTimer);
      clearInterval(decay);
      const missed = pool.filter((c) => remaining.has(c.id)).map((c) => c.id);
      const mapStates = {};
      for (const id of found) mapStates[id] = 'correct';
      for (const id of missed) mapStates[id] = 'missed';
      session.finish({ score: found.length, total: pool.length, gaveUp, missed, mapStates });
    }

    return {
      destroy() {
        ended = true;
        clearTimeout(idleTimer);
        clearInterval(decay);
        window.removeEventListener('keydown', onKey);
        map.destroy();
      },
    };
  },
};

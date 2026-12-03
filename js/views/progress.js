/**
 * View: progress — trophy room + learning dashboard.
 * Export shape: mount(root, params, query) → { destroy() }
 */
import { h, fmt, pct, fmtTime } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { navigate } from '../core/router.js';
import { geo, REGIONS, regionOf, countriesIn } from '../core/data.js';
import { WorldMap } from '../map/worldmap.js';
import { getQuiz, isPlayable, FEATURES } from '../quiz/registry.js';
import { ACHIEVEMENTS, TIER_COLORS } from '../core/achievements.js';
import { todayKey } from '../core/rng.js';
import {
  getState, levelInfo, streakInfo, SKILLS, SKILL_LABELS, masteryLevel, totalDue, on,
} from '../core/store.js';

const SKILL_ICONS = { map: 'map', flag: 'flag', capital: 'landmark', shape: 'shapes' };
const LEVELS = ['new', 'learning', 'familiar', 'mastered'];
const LEVEL_LABEL = { new: 'New', learning: 'Learning', familiar: 'Familiar', mastered: 'Mastered' };
const WEEKS = 18;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? '' : 's'}`;
const dateLabel = (d) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const keyOf = (d) => todayKey(d);
/** Live CSS variables (not resolved colours) so the map follows theme switches instantly. */
const LEVEL_FILL = { learning: 'var(--warn)', familiar: 'var(--info)', mastered: 'var(--good)' };
const SKILL_QUIZ = { map: 'find', flag: 'flags', capital: 'capitals', shape: 'shapes' };

export function mount(root) {
  let state = getState();
  let skill = 'map';
  let map = null;
  let pending = null;
  const offs = [];

  const page = h('div.page.prog');
  root.append(page);

  /* ---------------------------------------------------------------- header */
  function header() {
    const li = levelInfo();
    const st = streakInfo();
    const s = state.stats;
    const acc = s.answered ? pct(s.correct, s.answered) : null;
    const unlocked = Object.keys(state.achievements).filter((id) => ACHIEVEMENTS.some((a) => a.id === id)).length;
    const name = (state.settings.name || '').trim();

    const badge = h('div.prog-badge', { style: `--p:${Math.round(li.progress * 360)}deg`, 'aria-hidden': 'true' },
      h('div.prog-badge-in', h('small', 'Level'), h('b', li.level)));

    const tile = (ic, label, value, sub, cls = '') =>
      h('div.prog-tile' + (cls ? '.' + cls : ''),
        h('span.prog-tile-icon', icon(ic, { size: 18 })),
        h('div', h('div.prog-tile-val', value), h('div.prog-tile-lab', label), sub ? h('div.prog-tile-sub', sub) : null));

    return h('section.card.prog-hero',
      h('div.prog-hero-top',
        badge,
        h('div.prog-hero-main',
          h('div.prog-kicker', name ? `${name}'s journey` : 'Your journey'),
          h('h1.prog-title', li.title),
          h('div.prog-xp',
            h('div.progress', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': li.needed, 'aria-valuenow': li.into, 'aria-label': 'XP to next level' },
              h('i', { style: `width:${Math.max(2, li.progress * 100)}%` })),
            h('div.prog-xp-meta',
              h('span', `${fmt(li.into)} / ${fmt(li.needed)} XP to level ${li.level + 1}`),
              h('span.muted', `${fmt(li.xp)} XP total`))))),
      h('div.prog-tiles',
        tile('flame', 'Day streak', st.current, `Best ${st.best}`, st.current ? 'is-hot' : ''),
        tile('play', 'Quizzes played', fmt(s.quizzes), s.perfect ? `${fmt(s.perfect)} perfect` : null),
        tile('target', 'Accuracy', acc == null ? '—' : acc + '%', s.answered ? `${fmt(s.correct)} of ${fmt(s.answered)} answers` : 'Answer to start'),
        tile('trophy', 'Achievements', `${unlocked}/${ACHIEVEMENTS.length}`, null)));
  }

  /* ---------------------------------------------------------------- heatmap */
  function heatmap() {
    const hist = state.history || {};
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const mondayOffset = (today.getDay() + 6) % 7; // Mon=0
    const start = new Date(today);
    start.setDate(start.getDate() - mondayOffset - (WEEKS - 1) * 7);
    const level = (xp) => (xp <= 0 ? 0 : xp < 50 ? 1 : xp < 150 ? 2 : xp < 300 ? 3 : 4);
    const grid = h('div.prog-heat-grid', { role: 'img', 'aria-label': 'Daily XP over the last 18 weeks' });
    const months = h('div.prog-heat-months');
    let activeDays = 0, total = 0, lastMonth = -1;
    for (let w = 0; w < WEEKS; w++) {
      const first = new Date(start);
      first.setDate(first.getDate() + w * 7);
      if (first.getMonth() !== lastMonth && (w === 0 || first.getDate() <= 7)) {
        months.append(h('span', { style: `grid-column:${w + 1}` }, MONTHS[first.getMonth()]));
        lastMonth = first.getMonth();
      }
      for (let d = 0; d < 7; d++) {
        const day = new Date(start);
        day.setDate(day.getDate() + w * 7 + d);
        if (day > today) { grid.append(h('i.prog-cell.is-future')); continue; }
        const xp = hist[keyOf(day)] || 0;
        if (xp) { activeDays++; total += xp; }
        grid.append(h('i.prog-cell.lv' + level(xp) + (keyOf(day) === keyOf(today) ? '.is-today' : ''),
          { title: `${dateLabel(day)}: ${xp ? fmt(xp) + ' XP' : 'no activity'}` }));
      }
    }
    const legend = h('div.prog-heat-legend', h('span', 'Less'),
      [0, 1, 2, 3, 4].map((l) => h('i.prog-cell.lv' + l)), h('span', 'More'));
    return h('section.card.prog-heat',
      h('div.prog-head', h('h2', 'Activity'),
        h('span.muted', activeDays ? `${plural(activeDays, 'active day')} · ${fmt(total)} XP in 18 weeks` : 'Last 18 weeks')),
      h('div.prog-heat-scroll', h('div.prog-heat-wrap',
        h('div.prog-heat-days', h('span', 'Mon'), h('span', 'Wed'), h('span', 'Fri')),
        h('div', months, grid))),
      activeDays ? null : h('p.prog-note', 'Every day you play lights up a square. Your first one is waiting.'),
      legend);
  }

  /* ---------------------------------------------------------------- mastery */
  let masteryBody = h('div.prog-mastery-body');
  let tabs = h('div.segmented', { role: 'tablist', 'aria-label': 'Skill' });
  function buildTabs() {
    tabs.replaceChildren(...SKILLS.map((k) => h('button.seg' + (k === skill ? '.active' : ''),
      { type: 'button', role: 'tab', 'aria-selected': String(k === skill), dataset: { skill: k }, onclick: () => selectSkill(k) },
      icon(SKILL_ICONS[k], { size: 15 }), SKILL_LABELS[k])));
  }
  function selectSkill(k) {
    skill = k;
    for (const b of tabs.querySelectorAll('.seg')) {
      const on = b.dataset.skill === k;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    }
    renderMastery();
  }
  function renderMastery() {
    const all = geo.countries;
    const counts = { new: 0, learning: 0, familiar: 0, mastered: 0 };
    for (const c of all) counts[masteryLevel(skill, c.id)]++;
    const seen = all.length - counts.new;
    const due = totalDue();

    if (map) { map.destroy(); map = null; }
    const mapBox = h('div.prog-map');
    map = new WorldMap(mapBox, { interactive: true, zoomable: false, controls: false, tooltip: (c) => `${c.name} · ${LEVEL_LABEL[masteryLevel(skill, c.id)]}`, onClick: FEATURES.atlas ? (c) => navigate(`#/atlas/${c.id}`) : null });
    for (const c of all) { const l = masteryLevel(skill, c.id); if (l !== 'new') map.setFill(c.id, LEVEL_FILL[l]); }

    const legend = h('ul.prog-legend', LEVELS.map((l) =>
      h('li', h('i.prog-dot.' + l), h('span', LEVEL_LABEL[l]), h('b', counts[l]))));

    const conts = REGIONS.filter((r) => r.continent).map((r) => {
      const list = countriesIn(r.key);
      const c = { new: 0, learning: 0, familiar: 0, mastered: 0 };
      for (const x of list) c[masteryLevel(skill, x.id)]++;
      const n = list.length;
      return h('div.prog-cont',
        h('div.prog-cont-head', h('span', r.label), h('span.muted', `${c.mastered}/${n} mastered`)),
        h('div.prog-stack', { role: 'img', 'aria-label': `${r.label}: ${LEVELS.map((l) => `${c[l]} ${LEVEL_LABEL[l].toLowerCase()}`).join(', ')}` },
          ['mastered', 'familiar', 'learning'].map((l) => c[l] ? h('i.' + l, { style: `width:${(c[l] / n) * 100}%` }) : null)),
      );
    });

    // Never send the player to a mode that is still "coming soon".
    const quizId = SKILL_QUIZ[skill];
    const cta = due && isPlayable('review')
      ? h('button.btn.btn-primary', { type: 'button', onclick: () => navigate('#/play/review') }, icon('refresh', { size: 16 }), `Review ${due} due · all skills`)
      : isPlayable(quizId)
        ? h('button.btn.btn-secondary', { type: 'button', onclick: () => navigate('#/play/' + quizId) },
          icon('play', { size: 16 }), seen ? 'Keep practising' : `Start ${SKILL_LABELS[skill].toLowerCase()}`)
        : h('span.badge', icon('sparkles', { size: 13 }), `${SKILL_LABELS[skill]} quizzes coming soon`);

    masteryBody.replaceChildren(
      h('div.prog-mastery-map', mapBox,
        h('div.prog-mastery-sum', seen
          ? h('span', h('b', seen), ` of ${all.length} countries seen (${SKILL_LABELS[skill]})`)
          : h('span', 'Nothing here yet. Every country you answer lights up on this map.'))),
      h('div.prog-mastery-side', legend, h('div.prog-conts', conts), cta));
  }

  function mastery() {
    masteryBody = h('div.prog-mastery-body');
    tabs = h('div.segmented', { role: 'tablist', 'aria-label': 'Skill' });
    buildTabs();
    return h('section.card.prog-mastery',
      h('div.prog-head', h('h2', 'Mastery'), tabs),
      masteryBody);
  }

  /* ---------------------------------------------------------------- achievements */
  function achievements() {
    const got = state.achievements;
    const items = [...ACHIEVEMENTS].sort((a, b) => (got[b.id] ? 1 : 0) - (got[a.id] ? 1 : 0) || (got[b.id] || 0) - (got[a.id] || 0));
    const n = items.filter((a) => got[a.id]).length;
    return h('section.card.prog-ach',
      h('div.prog-head', h('h2', 'Achievements'), h('span.muted', `${n} of ${ACHIEVEMENTS.length} unlocked`)),
      h('div.prog-ach-grid', items.map((a) => {
        const on = !!got[a.id];
        const color = TIER_COLORS[a.tier] || TIER_COLORS.bronze;
        return h('div.prog-medal' + (on ? '.is-on' : '.is-locked'), { style: `--tier:${color}`, title: a.desc },
          h('div.prog-medal-disc', icon(on ? a.icon : 'lock', { size: 22 })),
          h('div.prog-medal-txt',
            h('b', a.title),
            h('span', on ? new Date(got[a.id]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : a.desc),
            h('em.prog-tier', a.tier)));
      })));
  }

  /* ---------------------------------------------------------------- bests */
  function bests() {
    const rows = Object.entries(state.bests || {}).map(([k, v]) => {
      const [qid, region, mode] = k.split('|');
      return { qid, region, mode, v, q: getQuiz(qid) };
    }).filter((r) => r.q).sort((a, b) => b.v.stars - a.v.stars || b.v.pct - a.v.pct || (b.v.at || 0) - (a.v.at || 0));
    const stars = (n) => h('span.prog-stars', { role: 'img', 'aria-label': `${n} of 3 stars` },
      [0, 1, 2].map((i) => h('span' + (i < n ? '.on' : ''), icon('star', { size: 14 }))));
    const body = rows.length
      ? h('div.prog-table-wrap', h('table.prog-table',
        h('thead', h('tr', ['Quiz', 'Region', 'Stars', 'Score', 'Time'].map((t, i) => h('th' + (i > 1 ? '.num' : ''), t)))),
        h('tbody', rows.map((r) => h('tr',
          h('td', h('span.prog-q', h('span.prog-q-ic.hue-' + (r.q.hue || 'teal'), icon(r.q.icon, { size: 15 })), h('span', r.q.title, r.mode ? h('small', r.mode) : null))),
          h('td', r.q.regions ? regionOf(r.region).label : '—'),
          h('td.num', stars(r.v.stars || 0)),
          h('td.num', scoreText(r.v)),
          h('td.num', r.v.timeMs ? fmtTime(r.v.timeMs) : '—'))))))
      : h('div.prog-empty', icon('star', { size: 22 }), h('p', 'Finish a quiz and your best run lands here, stars and all.'),
        h('a.btn.btn-sm.btn-primary', { href: '#/' }, 'Pick a quiz'));
    return h('section.card.prog-bests', h('div.prog-head', h('h2', 'Personal bests'), rows.length ? h('span.muted', plural(rows.length, 'record')) : null), body);
  }
  function scoreText(v) {
    const base = `${fmt(v.score)}/${fmt(v.total)} · ${Math.round((v.pct || 0) * 100)}%`;
    const m = v.metric;
    if (!m || m.value == null) return base;
    const metric = `${fmt(m.value)} ${m.label.toLowerCase()}`;
    return v.total > 1 ? `${base} · ${metric}` : metric;
  }

  /* ---------------------------------------------------------------- assemble */
  function render() {
    state = getState();
    if (map) { map.destroy(); map = null; }
    page.replaceChildren(header(), h('div.prog-grid', heatmap(), mastery()), achievements(), bests());
    renderMastery();
    // On narrow screens show the newest weeks (today) rather than the oldest.
    const sc = page.querySelector('.prog-heat-scroll');
    if (sc) sc.scrollLeft = sc.scrollWidth;
  }
  render();
  // Any store change while this page is open (reset, theme, name) → re-render, batched.
  offs.push(on('change', () => {
    clearTimeout(pending);
    pending = setTimeout(render, 80);
  }));

  return {
    destroy() {
      clearTimeout(pending);
      offs.forEach((f) => f());
      map && map.destroy();
      map = null;
    },
  };
}

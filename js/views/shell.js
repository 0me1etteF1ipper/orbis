/**
 * Top bar: brand, navigation, streak, daily goal ring, level pill, settings.
 * Re-renders its stats whenever the store changes.
 */
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import * as store from '../core/store.js';
import { onRoute } from '../core/router.js';
import { openSettings } from './settings.js';
import { FEATURES } from '../quiz/registry.js';

export function goalRing(progress, size = 30, done = false) {
  const R = 12;
  const C = 2 * Math.PI * R;
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 30 30');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('class', 'goal-ring-svg' + (done ? ' is-done' : ''));
  s.innerHTML = `<circle cx="15" cy="15" r="${R}" class="gr-track"/><circle cx="15" cy="15" r="${R}" class="gr-fill" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - progress)}" transform="rotate(-90 15 15)"/>`;
  return s;
}

export function mountShell(el) {
  const brand = h('a.brand', { href: '#/', 'aria-label': 'Orbis home' },
    h('span.brand-mark', icon('globe', { size: 22, stroke: 2.2 })),
    h('span.brand-name', 'Orbis'));
  const link = (href, ic, label, key, soon = false) => h('a.nav-link', { href, dataset: { nav: key } }, icon(ic, { size: 17 }), h('span', label), soon ? h('span.nav-soon', 'soon') : null);
  const nav = h('nav.nav', { 'aria-label': 'Main' },
    link('#/', 'compass', 'Play', 'home'),
    link('#/atlas', 'book-open', 'Atlas', 'atlas', !FEATURES.atlas),
    link('#/progress', 'bar-chart', 'Progress', 'progress'));
  const right = h('div.topbar-right');
  el.replaceChildren(h('div.topbar-inner', brand, nav, right));

  const renderStats = () => {
    const lv = store.levelInfo();
    const st = store.streakInfo();
    const dp = store.dailyProgress();
    right.replaceChildren(
      h(`div.pill.streak-pill${st.activeToday ? '.is-lit' : ''}`, { title: st.activeToday ? `${st.current}-day streak. Today counts!` : 'Finish a quiz today to keep your streak' },
        icon('flame', { size: 16 }), h('b', String(st.current))),
      h('div.pill.goal-pill', { title: `Daily goal: ${dp.xp} / ${dp.goal} XP` },
        goalRing(dp.progress, 22, dp.done), h('span.goal-text', `${Math.min(dp.xp, dp.goal)}/${dp.goal}`)),
      h('a.level-pill', { href: '#/progress', title: `${lv.into} / ${lv.needed} XP to level ${lv.level + 1}` },
        h('span.lv', `Lv ${lv.level}`),
        h('span.lv-body', h('span.lv-title', lv.title), h('span.lv-bar', h('i', { style: { width: `${Math.round(lv.progress * 100)}%` } })))),
      h('button.btn.btn-icon.btn-ghost', { type: 'button', title: 'Settings', 'aria-label': 'Settings', onclick: openSettings }, icon('sliders')));
  };
  renderStats();
  let pending = false;
  store.on('change', () => {
    if (pending) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      renderStats();
    }, 60);
  });

  onRoute((path) => {
    const key = path.startsWith('/atlas') ? 'atlas' : path.startsWith('/progress') ? 'progress' : path === '/' ? 'home' : '';
    nav.querySelectorAll('.nav-link').forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
    document.body.classList.toggle('in-quiz', path.startsWith('/play'));
  });
}

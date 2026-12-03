/**
 * View: atlas — PLACEHOLDER (coming soon). To be implemented per CLAUDE.md (spec for the 'atlas' view),
 * then set FEATURES.atlas = true in js/quiz/registry.js.
 * Export shape: mount(root, params, query) → { destroy() }
 */
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';

export function mount(root) {
  root.append(h('div.page', h('div.empty-state',
    h('div.hud-icon.hue-blue', icon('book-open', { size: 22 })),
    h('h2', 'The Atlas is coming soon'),
    h('p.muted', 'An interactive study atlas with every country’s flag, capital, neighbours, languages and your mastery is on its way.'),
    h('a.btn.btn-primary', { href: '#/' }, icon('home', { size: 16 }), 'Back to quizzes'))));
  return { destroy() {} };
}

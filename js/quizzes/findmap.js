/**
 * Engine: findmap — PLACEHOLDER. To be implemented per CLAUDE.md ("Quiz engine contract" + the spec for 'findmap').
 * Keep the default export shape: { start(stage, { quiz, config, session }) → { destroy() } }.
 */
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';

export default {
  start(stage, { quiz, session }) {
    session.begin({ total: 0, showCombo: false });
    stage.append(h('div.empty-state',
      icon('sparkles', { size: 36 }),
      h('h2', `${quiz.title} is being built`),
      h('p.muted', 'This quiz mode is under construction by the build agents.'),
      h('a.btn.btn-primary', { href: '#/' }, 'Back home')));
    return { destroy() {} };
  },
};

/**
 * Minimal hash router.
 *   route('/play/:id', mountFn)    mountFn(root, params, query) → controller { destroy() } | void  (may be async)
 *   navigate('#/play/flags?region=europe')
 * The previous view's destroy() is always called before the next mounts.
 */
import { clear } from './dom.js';

const routes = [];
const listeners = new Set();
let current = null;
let token = 0;
let rootEl = null;

export function route(pattern, mount) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/\/:(\w+)/g, (_, k) => (keys.push(k), '/([^/]+)')) + '/?$');
  routes.push({ re, keys, mount });
}

export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs));
  return { path: path || '/', query };
}

export function navigate(hash) {
  if (!hash.startsWith('#')) hash = '#' + hash;
  if (location.hash === hash) render();
  else location.hash = hash;
}

/** Re-mount the current route (e.g. "play again"). */
export const reload = () => render();

export const onRoute = (fn) => (listeners.add(fn), () => listeners.delete(fn));

export function startRouter(root) {
  rootEl = root;
  window.addEventListener('hashchange', render);
  render();
}

async function render() {
  const my = ++token;
  const { path, query } = parseHash();
  for (const r of routes) {
    const m = r.re.exec(path);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    if (current && current.destroy) {
      try {
        current.destroy();
      } catch (e) {
        console.error('[router] destroy failed', e);
      }
    }
    current = null;
    clear(rootEl);
    rootEl.className = 'view view-' + (path.split('/')[1] || 'home');
    window.scrollTo(0, 0);
    listeners.forEach((fn) => fn(path, params, query));
    try {
      const ctl = await r.mount(rootEl, params, query);
      if (my !== token) {
        ctl && ctl.destroy && ctl.destroy();
        return;
      }
      current = ctl || null;
    } catch (e) {
      console.error('[router] mount failed', e);
      rootEl.innerHTML = `<div class="page"><div class="empty-state"><h2>Something went wrong</h2><p class="muted">${String(e.message || e)}</p><a class="btn btn-primary" href="#/">Back home</a></div></div>`;
    }
    return;
  }
  navigate('#/');
}

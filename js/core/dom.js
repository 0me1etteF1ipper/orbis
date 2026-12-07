/**
 * Tiny DOM helpers used everywhere.
 *
 *   h('div.card.big#main', { onclick: fn, title: 'x', dataset: { id: 'FRA' } }, 'text', childNode, [more])
 *
 * - tag string supports .classes and #id
 * - props: on<Event> → listener, class/className, style (object or string), dataset, html, text,
 *          booleans/numbers set as properties when the element has them (disabled, checked, tabIndex…),
 *          everything else → setAttribute. null/undefined values are skipped.
 * - children: strings, numbers, Nodes, arrays (flattened); null/false skipped.
 */
export function h(tag, props, ...children) {
  const [name, ...rest] = tag.split(/(?=[.#])/);
  const el = document.createElement(name || 'div');
  for (const part of rest) {
    if (part[0] === '.') el.classList.add(part.slice(1));
    else if (part[0] === '#') el.id = part.slice(1);
  }
  if (props != null && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
    children.unshift(props);
    props = null;
  }
  if (props) setProps(el, props);
  append(el, children);
  return el;
}

export function setProps(el, props) {
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === 'class' || k === 'className') {
      if (v) String(v).split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
    } else if (k === 'style') {
      if (typeof v === 'string') el.style.cssText = v;
      else {
        // CSS custom properties ('--chip') must go through setProperty; Object.assign silently drops them.
        for (const [prop, val] of Object.entries(v)) {
          if (prop.startsWith('--')) el.style.setProperty(prop, val);
          else el.style[prop] = val;
        }
      }
    } else if (k === 'dataset') {
      Object.assign(el.dataset, v);
    } else if (k === 'html') {
      el.innerHTML = v;
    } else if (k === 'text') {
      el.textContent = v;
    } else if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (typeof v === 'boolean') {
      if (k in el) el[k] = v;
      else if (v) el.setAttribute(k, '');
    } else if (typeof v === 'number' && k in el) {
      el[k] = v;
    } else {
      el.setAttribute(k, v);
    }
  }
  return el;
}

export function append(el, children) {
  for (const c of [children].flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of children.flat()) if (c) el.append(c);
  return el;
}

/** 1234567 → "1,234,567" */
export const fmt = (n) => (n == null || Number.isNaN(n) ? '—' : Math.round(n).toLocaleString('en-US'));

/** 68170228 → "68.2M", 882 → "882" */
export function fmtCompact(n) {
  if (n == null) return '—';
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

/** ms → "4:05" (or "1:02:03") */
export function fmtTime(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

export function debounce(fn, ms = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Await N milliseconds. */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Respect the user's reduced-motion preference (system or in-app setting). */
export function prefersReducedMotion() {
  return document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Persistent player progress (localStorage key "orbis.v1") + gamification rules.
 *
 * Events (store.on(name, fn) → unsubscribe fn):
 *   'change'      (state)            any save
 *   'xp'          ({amount, reason, total})
 *   'levelup'     (levelInfo)
 *   'goal'        ({xp, goal})       daily goal reached
 *   'achievement' (definition)
 *   'settings'    (settings)
 *
 * Mastery model (per skill: 'map' | 'flag' | 'capital' | 'shape'), Leitner boxes 0..5:
 *   correct & due (or box < 2) → box+1 ; correct but not due → only counters change
 *   wrong → box = min(box, 1), due now.   Intervals (days) by box: 0,1,3,7,16,35
 *   level: new (never seen) · learning (box 0-2) · familiar (3-4) · mastered (5)
 */
import { todayKey, dayOffsetKey } from './rng.js';
import { ACHIEVEMENTS } from './achievements.js';

const KEY = 'orbis.v1';
const DAY = 864e5;
const INTERVALS = [0, 1, 3, 7, 16, 35];
export const SKILLS = ['map', 'flag', 'capital', 'shape'];
export const SKILL_LABELS = { map: 'Map', flag: 'Flags', capital: 'Capitals', shape: 'Shapes' };

const fresh = () => ({
  version: 1,
  createdAt: Date.now(),
  xp: 0,
  daily: { date: todayKey(), xp: 0, goalHit: false },
  streak: { current: 0, best: 0, lastDate: null },
  history: {}, // 'YYYY-MM-DD' → xp earned
  bests: {}, // quizKey → { score, total, pct, timeMs, metric, stars, at }
  plays: {}, // quizKey → count
  stats: { answered: 0, correct: 0, quizzes: 0, perfect: 0, bestCombo: 0, skills: {} },
  mastery: {}, // skill → { id → { b, s, c, w, t, d } }
  achievements: {}, // id → timestamp
  dailyChallenge: {}, // date → { score, total }
  atlasSeen: {}, // id → 1
  settings: { theme: 'dark', sound: true, motion: 'full', region: 'world', answerMode: 'choice', dailyGoal: 100, name: '' },
});

/* ------------------------------------------------------------------ persistence + events */

const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt).delete(fn);
}
function emit(evt, payload) {
  for (const fn of listeners.get(evt) || []) {
    try {
      fn(payload);
    } catch (e) {
      console.error('[store] listener error', evt, e);
    }
  }
}

function merge(base, saved) {
  for (const [k, v] of Object.entries(saved || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') merge(base[k], v);
    else base[k] = v;
  }
  return base;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return merge(fresh(), JSON.parse(raw));
  } catch (e) {
    console.warn('[store] could not read saved progress', e);
  }
  return fresh();
}

let state = load();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('[store] could not save progress', e);
  }
  emit('change', state);
}

/** Read-only access to the whole state (do not mutate directly; use the functions below). */
export const getState = () => state;

export function resetAll() {
  const settings = { ...state.settings };
  state = fresh();
  state.settings = settings;
  save();
}

/* ------------------------------------------------------------------ settings */

export const setting = (k) => state.settings[k];
export function setSetting(k, v) {
  state.settings[k] = v;
  save();
  emit('settings', state.settings);
}

/* ------------------------------------------------------------------ levels & xp */

export const LEVEL_TITLES = [
  [1, 'Tourist'], [3, 'Backpacker'], [5, 'Explorer'], [8, 'Navigator'], [12, 'Cartographer'],
  [17, 'Geographer'], [23, 'Globetrotter'], [30, 'Atlas'],
];
export const xpForLevel = (L) => 50 * L * (L - 1); // L2 = 100, L3 = 300, L5 = 1000, L10 = 4500
export function titleFor(level) {
  let t = LEVEL_TITLES[0][1];
  for (const [l, name] of LEVEL_TITLES) if (level >= l) t = name;
  return t;
}
export function levelInfo(xp = state.xp) {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, title: titleFor(level), xp, into: xp - base, needed: next - base, progress: (xp - base) / (next - base), nextAt: next };
}

function rollDay() {
  const t = todayKey();
  if (state.daily.date !== t) state.daily = { date: t, xp: 0, goalHit: false };
}

export function dailyProgress() {
  rollDay();
  const goal = state.settings.dailyGoal || 100;
  return { xp: state.daily.xp, goal, done: state.daily.xp >= goal, progress: Math.min(1, state.daily.xp / goal) };
}

export function addXP(amount, reason = '') {
  amount = Math.round(amount);
  if (!amount) return;
  rollDay();
  const before = levelInfo().level;
  state.xp += amount;
  state.daily.xp += amount;
  const t = todayKey();
  state.history[t] = (state.history[t] || 0) + amount;
  const goal = state.settings.dailyGoal || 100;
  const hitGoal = !state.daily.goalHit && state.daily.xp >= goal;
  if (hitGoal) state.daily.goalHit = true;
  save();
  emit('xp', { amount, reason, total: state.xp });
  const info = levelInfo();
  if (info.level > before) emit('levelup', info);
  if (hitGoal) emit('goal', { xp: state.daily.xp, goal });
}

/* ------------------------------------------------------------------ streak */

function touchStreak() {
  const t = todayKey();
  const s = state.streak;
  if (s.lastDate === t) return;
  s.current = s.lastDate === dayOffsetKey(-1) ? s.current + 1 : 1;
  s.lastDate = t;
  s.best = Math.max(s.best, s.current);
}

/** Current streak (0 if broken), best, and whether today already counts. */
export function streakInfo() {
  const s = state.streak;
  const alive = s.lastDate === todayKey() || s.lastDate === dayOffsetKey(-1);
  return { current: alive ? s.current : 0, best: s.best, activeToday: s.lastDate === todayKey() };
}

/* ------------------------------------------------------------------ mastery */

export function recordAnswer(skill, id, correct) {
  if (!skill || !id) return;
  const now = Date.now();
  const m = (state.mastery[skill] ||= {});
  const e = (m[id] ||= { b: 0, s: 0, c: 0, w: 0, t: 0, d: 0 });
  e.s++;
  if (correct) {
    e.c++;
    if (e.b < 2 || now >= e.d) e.b = Math.min(5, e.b + 1);
  } else {
    e.w++;
    e.b = Math.min(e.b, 1);
  }
  e.t = now;
  e.d = correct ? now + INTERVALS[e.b] * DAY : now;
  const sk = (state.stats.skills[skill] ||= { answered: 0, correct: 0 });
  sk.answered++;
  if (correct) sk.correct++;
  state.stats.answered++;
  if (correct) state.stats.correct++;
  save();
}

/** Count an answer in global stats without touching mastery (for modes without a skill). */
export function recordPlainAnswer(correct) {
  state.stats.answered++;
  if (correct) state.stats.correct++;
  save();
}

export function masteryEntry(skill, id) {
  return state.mastery[skill]?.[id] || null;
}

export function masteryLevel(skill, id) {
  const e = masteryEntry(skill, id);
  if (!e || !e.s) return 'new';
  if (e.b >= 5) return 'mastered';
  if (e.b >= 3) return 'familiar';
  return 'learning';
}

export function masteryCounts(skill, ids) {
  const out = { new: 0, learning: 0, familiar: 0, mastered: 0 };
  for (const id of ids) out[masteryLevel(skill, id)]++;
  return out;
}

/** Items seen before and due for review now, most overdue first. Optional id filter (array/Set). */
export function dueItems(skill, ids = null) {
  const now = Date.now();
  const allow = ids ? new Set(ids) : null;
  return Object.entries(state.mastery[skill] || {})
    .filter(([id, e]) => e.s && e.d <= now && (!allow || allow.has(id)))
    .sort((a, b) => a[1].d - b[1].d)
    .map(([id]) => id);
}

/** Items with the worst accuracy (seen at least once). */
export function weakItems(skill, n = 10, ids = null) {
  const allow = ids ? new Set(ids) : null;
  return Object.entries(state.mastery[skill] || {})
    .filter(([id, e]) => e.s && e.w > 0 && (!allow || allow.has(id)))
    .sort((a, b) => a[1].c / a[1].s - b[1].c / b[1].s || b[1].w - a[1].w)
    .slice(0, n)
    .map(([id]) => id);
}

export function totalDue(ids = null) {
  return SKILLS.reduce((n, s) => n + dueItems(s, ids).length, 0);
}

/* ------------------------------------------------------------------ quizzes */

export const quizKey = ({ quizId, region, mode }) => `${quizId}|${region || 'world'}|${mode || ''}`;

export function starsFor(r) {
  if (r.metric && r.metric.stars != null) return r.metric.stars;
  const p = r.total ? r.score / r.total : 0;
  return p >= 1 ? 3 : p >= 0.8 ? 2 : p >= 0.5 ? 1 : 0;
}

function isBetter(r, prev) {
  const p = r.total ? r.score / r.total : 0;
  if (p !== prev.pct) return p > prev.pct;
  if (r.metric && prev.metric && r.metric.value !== prev.metric.value) {
    return r.metric.lowerIsBetter ? r.metric.value < prev.metric.value : r.metric.value > prev.metric.value;
  }
  return (r.timeMs || Infinity) < (prev.timeMs || Infinity);
}

/** Best result for a quiz+region across answer modes (for home cards). */
export function bestFor(quizId, region = 'world') {
  let best = null;
  for (const [k, v] of Object.entries(state.bests)) {
    const [q, rg] = k.split('|');
    if (q === quizId && rg === region && (!best || v.pct > best.pct || (v.pct === best.pct && v.stars > best.stars))) best = v;
  }
  return best;
}

export const playsFor = (quizId) =>
  Object.entries(state.plays).reduce((n, [k, v]) => (k.startsWith(quizId + '|') ? n + v : n), 0);

/**
 * Record a finished quiz. result = { quizId, region, mode, score, total, timeMs, gaveUp, metric?, maxCombo, xpEarned, daily? }
 * Returns { stars, newBest, firstTime, prev, unlocked: [achievement defs] }
 */
export function recordQuiz(r) {
  const key = quizKey(r);
  state.plays[key] = (state.plays[key] || 0) + 1;
  state.stats.quizzes++;
  if (r.total >= 5 && r.score === r.total) state.stats.perfect++;
  state.stats.bestCombo = Math.max(state.stats.bestCombo, r.maxCombo || 0);
  const stars = starsFor(r);
  const prev = state.bests[key] ? { ...state.bests[key] } : null;
  const better = !prev || isBetter(r, prev);
  if (better) {
    state.bests[key] = { score: r.score, total: r.total, pct: r.total ? r.score / r.total : 0, timeMs: r.timeMs, metric: r.metric || null, stars, at: Date.now() };
  }
  touchStreak();
  if (r.daily && !state.dailyChallenge[todayKey()]) state.dailyChallenge[todayKey()] = { score: r.score, total: r.total };
  save();
  const unlocked = checkAchievements(r);
  return { stars, newBest: better && !!prev, firstTime: !prev, prev, unlocked };
}

export const dailyDone = () => state.dailyChallenge[todayKey()] || null;

/* ------------------------------------------------------------------ atlas + achievements */

export function markAtlasSeen(id) {
  if (state.atlasSeen[id]) return;
  state.atlasSeen[id] = 1;
  save();
  checkAchievements(null);
}

export const ACHIEVEMENT_XP = 25;

export function checkAchievements(result = null) {
  const ctx = { level: levelInfo().level };
  const unlocked = [];
  for (const a of ACHIEVEMENTS) {
    if (state.achievements[a.id]) continue;
    let ok = false;
    try {
      ok = a.check(state, result, ctx);
    } catch (e) {
      console.warn('[achievements]', a.id, e);
    }
    if (ok) {
      state.achievements[a.id] = Date.now();
      unlocked.push(a);
    }
  }
  if (unlocked.length) {
    save();
    for (const a of unlocked) emit('achievement', a);
    addXP(ACHIEVEMENT_XP * unlocked.length, 'achievement');
  }
  return unlocked;
}

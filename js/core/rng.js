/** Seeded randomness + date helpers (daily challenges must be identical all day). */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function shuffle(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const sample = (arr, n, rand = Math.random) => shuffle(arr, rand).slice(0, n);
export const pick = (arr, rand = Math.random) => arr[Math.floor(rand() * arr.length)];

/** Local calendar date as YYYY-MM-DD. */
export function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dayOffsetKey(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return todayKey(d);
}

/** Deterministic RNG for today's date (+ optional salt). */
export const dailyRng = (salt = '') => mulberry32(hashString(todayKey() + '|' + salt));

/** Fresh random seed for a normal quiz run. */
export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

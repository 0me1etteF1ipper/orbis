/**
 * Answer matching. `norm()` MUST stay identical to norm() in tools/build_data.py.
 *
 *  - case/diacritics/punctuation-insensitive: "Côte d'Ivoire" == "cote divoire"
 *  - "St." == "Saint", "&" == "and", a leading "The" is ignored
 */
export function norm(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[ʻ'’`]/g, '')
    .replace(/[.\-,()/]/g, ' ')
    .replace(/\bst\b/g, 'saint')
    .trim()
    .replace(/^the\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export class Matcher {
  constructor() {
    /** normalized alias → Set(id) */
    this.byAlias = new Map();
    /** id → [normalized aliases] */
    this.aliasesById = new Map();
    /** id → display label used for suggestions */
    this.labels = new Map();
  }

  add(id, names, label = names[0]) {
    this.labels.set(id, label);
    const list = this.aliasesById.get(id) || [];
    for (const n of names) {
      const k = norm(n);
      if (!k) continue;
      if (!this.byAlias.has(k)) this.byAlias.set(k, new Set());
      this.byAlias.get(k).add(id);
      if (!list.includes(k)) list.push(k);
    }
    this.aliasesById.set(id, list);
  }

  /** Exact (normalized) match. `pool` = Set of allowed ids, or null for any. Returns id or null. */
  match(text, pool = null) {
    const ids = this.byAlias.get(norm(text));
    if (!ids) return null;
    for (const id of ids) if (!pool || pool.has(id)) return id;
    return null;
  }

  /**
   * True when the typed text is ALSO the beginning of a longer alias of a *different* id in the pool,
   * e.g. "Niger" while "Nigeria" is still unguessed. Auto-accept should then wait for Enter / a pause.
   */
  isAmbiguous(text, matchedId, pool = null) {
    const k = norm(text);
    if (!k) return false;
    for (const [id, list] of this.aliasesById) {
      if (id === matchedId || (pool && !pool.has(id))) continue;
      for (const a of list) if (a.length > k.length && a.startsWith(k)) return true;
    }
    return false;
  }

  /** Autocomplete: ids whose aliases start with (then contain) the text. */
  suggest(text, pool = null, limit = 6) {
    const k = norm(text);
    if (!k) return [];
    const starts = [];
    const contains = [];
    for (const [id, list] of this.aliasesById) {
      if (pool && !pool.has(id)) continue;
      if (list.some((a) => a.startsWith(k) || a.split(' ').some((w) => w.startsWith(k)))) starts.push(id);
      else if (list.some((a) => a.includes(k))) contains.push(id);
    }
    const byLabel = (a, b) => this.labels.get(a).localeCompare(this.labels.get(b));
    return [...starts.sort(byLabel), ...contains.sort(byLabel)].slice(0, limit);
  }
}

/** Levenshtein distance (small strings) – used for "did you mean" / near-miss feedback. */
export function editDistance(a, b) {
  a = norm(a);
  b = norm(b);
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

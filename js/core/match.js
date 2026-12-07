/**
 * Answer matching: forgiving, but never ambiguous.
 *
 * `norm()` MUST stay identical to norm() in tools/build_data.py (it is used for alias de-duplication there):
 *  - case/diacritics/punctuation-insensitive: "Côte d'Ivoire" == "cote divoire"
 *  - "St." == "Saint", "&" == "and", a leading "The" is ignored, runs of spaces collapse
 *
 * On top of norm(), the Matcher indexes every alias under extra *keys* so players can type naturally:
 *  - spaces don't matter: "newzealand", "new  zealand", "New-Zealand"
 *  - small words are optional: "Bosnia Herzegovina", "Trinidad Tobago", "United States America"
 *  - common abbreviations: "S Korea", "N Macedonia", "E Timor", "Dem Rep Congo", "Czech Rep", "Solomon Is"
 *  - one name for two countries ("Congo", "Korea") returns both ids, and the caller decides (ask / auto-pick)
 * and offers helpers for the typing UX (see js/quiz/answer-input.js):
 *  - isAmbiguous(): "UK" could still become "Ukraine", so wait unless the player ends the word with a space
 *  - continuation(): after accepting "Czech", recognise that "…Republic" / "…ia" is the rest of the same name
 *  - fuzzy(): Enter on "Columbia" / "Phillipines" → the single clearly-closest country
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

const STOP = new Set(['and', 'the', 'of']);
/** Abbreviations expanded anywhere in a name. */
const ABBR = { rep: 'republic', repub: 'republic', dem: 'democratic', is: 'islands', isl: 'islands', isls: 'islands', fed: 'federated', utd: 'united' };
/** Abbreviations expanded only as the first word ("S Korea", "N Macedonia", "E Timor"). */
const ABBR_FIRST = { n: 'north', s: 'south', e: 'east', w: 'west' };

/**
 * Space-free keys for a string. Always includes the full squashed form ("bosniaandherzegovina") and the form
 * without small words ("bosniaherzegovina"); with `expand`, also the abbreviation-expanded forms.
 */
export function keysOf(s, expand = false) {
  const words = norm(s).split(' ').filter(Boolean);
  if (!words.length) return [];
  const forms = [words];
  if (expand) {
    const ex = words.map((w, i) => (i === 0 && ABBR_FIRST[w]) || ABBR[w] || w);
    if (ex.some((w, i) => w !== words[i])) forms.push(ex);
  }
  // norm() reads a spaced "St" as "Saint", but "stlucia"/"stkitts" typed without a space stay "st…": index both.
  if (words.includes('saint')) forms.push(words.map((w) => (w === 'saint' ? 'st' : w)));
  const out = new Set();
  for (const ws of forms) {
    out.add(ws.join(''));
    const core = ws.filter((w) => !STOP.has(w));
    if (core.length) out.add(core.join(''));
  }
  return [...out];
}

/**
 * Keys for text that may still be mid-word: like keysOf(text), plus — when the text ends in "st" — the literal
 * "st" form, because norm() reads a lone "st" as "Saint" while the player may be typing "State" or "Stan…".
 */
function prefixKeys(text) {
  const keys = keysOf(text, false);
  if (/\bst$/i.test(String(text))) {
    const words = norm(text).split(' ');
    if (words[words.length - 1] === 'saint') {
      words[words.length - 1] = 'st';
      keys.push(words.join(''), words.filter((w) => !STOP.has(w)).join(''));
    }
  }
  return keys;
}

/**
 * Edit distance (optimal string alignment: insert, delete, substitute, or swap two neighbouring letters, each = 1),
 * with an early exit once it exceeds `max`. "Zambai" → "Zambia" is 1.
 */
function lev(a, b, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (before && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    before = prev;
    prev = cur;
  }
  return prev[b.length];
}

export class Matcher {
  constructor() {
    /** normalized alias (with spaces) → Set(id) */
    this.byAlias = new Map();
    /** forgiving key (squashed / no small words / abbreviations expanded) → Set(id) */
    this.byKey = new Map();
    /** id → [normalized aliases] (kept for suggestions and older callers) */
    this.aliasesById = new Map();
    /** id → Set of plain squashed keys (no abbreviation expansion) for prefix / continuation / fuzzy checks */
    this.plainById = new Map();
    /** id → display label used for suggestions */
    this.labels = new Map();
  }

  add(id, names, label = names[0]) {
    this.labels.set(id, label);
    const list = this.aliasesById.get(id) || [];
    const plain = this.plainById.get(id) || new Set();
    for (const n of names) {
      const k = norm(n);
      if (!k) continue;
      if (!this.byAlias.has(k)) this.byAlias.set(k, new Set());
      this.byAlias.get(k).add(id);
      if (!list.includes(k)) list.push(k);
      for (const key of keysOf(n, false)) plain.add(key);
      for (const key of keysOf(n, true)) {
        if (!this.byKey.has(key)) this.byKey.set(key, new Set());
        this.byKey.get(key).add(id);
      }
    }
    this.aliasesById.set(id, list);
    this.plainById.set(id, plain);
  }

  /**
   * Every id the text names, restricted to `pool` (Set or null = all). Exact (normalized) aliases win over the
   * forgiving keys. Usually 0 or 1 ids; 2 for shared names such as "Congo" or "Korea".
   */
  matchAll(text, pool = null) {
    const inPool = (ids) => [...ids].filter((id) => !pool || pool.has(id));
    const exact = this.byAlias.get(norm(text));
    if (exact) {
      const hit = inPool(exact);
      if (hit.length) return hit;
    }
    const found = new Set();
    for (const key of keysOf(text, true)) {
      const ids = this.byKey.get(key);
      if (ids) for (const id of inPool(ids)) found.add(id);
    }
    return [...found];
  }

  /** First id the text names (or null). Prefer matchAll() when a name may be shared. */
  match(text, pool = null) {
    return this.matchAll(text, pool)[0] || null;
  }

  /**
   * Should auto-accept wait? True when the typed text could still grow into a *different* answer in `pool`
   * ("UK" → "Ukraine", "Niger" → "Nigeria", "Guinea" → "Guinea-Bissau"). A trailing space ends the word, so
   * "UK␣" or "Niger␣" are final unless another answer continues with a further word ("Guinea␣Bissau").
   */
  isAmbiguous(text, id, pool = null) {
    const n = norm(text);
    if (!n) return false;
    if (/\s$/.test(String(text))) {
      const p = n + ' ';
      for (const [oid, list] of this.aliasesById) {
        if (oid === id || (pool && !pool.has(oid))) continue;
        if (list.some((a) => a.startsWith(p))) return true;
      }
      return false;
    }
    return this.extensions(text, pool, id).length > 0;
  }

  /** Ids in `pool` (other than `exclude`) with a name that strictly extends the typed text. */
  extensions(text, pool = null, exclude = null) {
    const qs = prefixKeys(text);
    if (!qs.length) return [];
    const out = [];
    for (const [oid, keys] of this.plainById) {
      if (oid === exclude || (pool && !pool.has(oid))) continue;
      let hit = false;
      for (const k of keys) {
        for (const q of qs) {
          if (k.length > q.length && k.startsWith(q)) {
            hit = true;
            break;
          }
        }
        if (hit) break;
      }
      if (hit) out.push(oid);
    }
    return out;
  }

  /**
   * After `id` was accepted, is `text` (what was accepted + what has been typed since) still the same name?
   * Returns 'complete' (a full name of id, e.g. "Czech Republic"), 'partial' ("Czech Rep", "Bosnia and") or null.
   */
  continuation(text, id) {
    const keys = this.plainById.get(id);
    if (!keys) return null;
    const words = norm(text).split(' ').filter(Boolean);
    if (!words.length) return null;
    // Complete = any accepted way of writing it ("Czech Rep" counts), but not while ending on "and/of/the".
    if (!STOP.has(words[words.length - 1]) && this.matchAll(text).includes(id)) return 'complete';
    for (const q of prefixKeys(text)) for (const k of keys) if (k.startsWith(q)) return 'partial';
    return null;
  }

  /** Could more typing still lengthen this accepted name of `id` (e.g. "Czech" → "Czechia" / "Czech Republic")? */
  canContinue(text, id) {
    const keys = this.plainById.get(id);
    const qs = prefixKeys(text);
    if (!keys || !qs.length) return false;
    for (const k of keys) for (const q of qs) if (k.length > q.length && k.startsWith(q)) return true;
    return false;
  }

  /**
   * Spelling forgiveness for a finished answer ("Columbia" → Colombia, "Phillipines" → Philippines).
   * Searches all of `pool` (default: everything) and only answers when ONE id is clearly closest:
   * ≤ 1 edit for 5–8 letters, ≤ 2 edits for 9+ letters, nothing for shorter words. Returns { id, dist } or null.
   */
  fuzzy(text, pool = null) {
    const q = keysOf(text, false)[0];
    if (!q || q.length < 5) return null;
    const max = q.length >= 9 ? 2 : 1;
    let bestId = null;
    let best = Infinity;
    let second = Infinity;
    for (const [id, keys] of this.plainById) {
      if (pool && !pool.has(id)) continue;
      let d = Infinity;
      for (const k of keys) d = Math.min(d, lev(q, k, max));
      if (d < best) {
        second = best;
        best = d;
        bestId = id;
      } else if (d < second) {
        second = d;
      }
    }
    return best <= max && second > best ? { id: bestId, dist: best } : null;
  }

  /** "Did you mean…" candidates: ids within a few edits of the text, closest first (used when fuzzy() won't decide). */
  near(text, pool = null, limit = 3) {
    const q = keysOf(text, false)[0];
    if (!q || q.length < 4) return [];
    const max = q.length >= 8 ? 3 : 2;
    const scored = [];
    for (const [id, keys] of this.plainById) {
      if (pool && !pool.has(id)) continue;
      let d = Infinity;
      for (const k of keys) d = Math.min(d, lev(q, k, max));
      if (d <= max) scored.push([d, id]);
    }
    return scored.sort((a, b) => a[0] - b[0] || this.labels.get(a[1]).localeCompare(this.labels.get(b[1]))).slice(0, limit).map((x) => x[1]);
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

/** Levenshtein distance between two answers (normalized first). */
export function editDistance(a, b) {
  return lev(norm(a), norm(b));
}

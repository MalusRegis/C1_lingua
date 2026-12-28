// Collocation match (section 2.2, extra practice, does not move the schedule).
// Pairs a headword with the rest of one of its collocations, e.g. "coverage" <-> "media ...".
// Returns { pairs: [{ id, left, right }], rights: shuffled right-hand strings } or null.

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function collocationPair(item, n = 0) {
  const re = new RegExp(`\\b${escapeRe(item.headword)}\\b`, 'i');
  const list = (item.collocations || []).filter((c) => re.test(c) && c.trim().toLowerCase() !== item.headword.toLowerCase());
  if (!list.length) return null;
  const c = list[n % list.length];
  const right = c.replace(re, '...').replace(/\s+/g, ' ').trim();
  return { id: item.id, left: item.headword, right };
}

export function buildCollocationMatch(items, progMap, rng = Math.random, size = 4) {
  const pool = items.filter((i) => i.kind !== 'grammar' && (progMap.get(i.id) || {}).introducedOn);
  const order = [...pool].sort(() => rng() - 0.5);
  const pairs = [], seen = new Set();
  for (const it of order) {
    const pair = collocationPair(it, Math.floor(rng() * 5));
    if (!pair || seen.has(pair.right)) continue;
    seen.add(pair.right); pairs.push(pair);
    if (pairs.length === size) break;
  }
  if (pairs.length < 3) return null;
  const rights = pairs.map((p) => p.right).sort(() => rng() - 0.5);
  return { pairs, rights };
}

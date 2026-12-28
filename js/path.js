// Learning path (section 2.9): units of about 20 words and phrases with mixed topics.
// A unit opens once the one before has been introduced, not mastered.

export function buildUnits(items, batchRank = new Map(), size = 20) {
  const ord = (a, b) => (batchRank.get(a.batch_id) ?? 1e9) - (batchRank.get(b.batch_id) ?? 1e9) || (a.order ?? 0) - (b.order ?? 0);
  const seq = [];
  for (const level of ['C1', 'C2']) { // C1 before C2; inside a level, about 4 words to 1 phrase
    const ws = items.filter((i) => i.kind === 'words' && i.level === level).sort(ord);
    const ps = items.filter((i) => i.kind === 'phrases' && i.level === level).sort(ord);
    let wi = 0, pi = 0;
    while (wi < ws.length || pi < ps.length) {
      for (let k = 0; k < 4 && wi < ws.length; k++) seq.push(ws[wi++]);
      if (pi < ps.length) seq.push(ps[pi++]);
    }
  }
  const units = [];
  for (let i = 0; i < seq.length; i += size) units.push({ index: units.length, ids: seq.slice(i, i + size).map((x) => x.id), level: seq[i].level });
  return units;
}

/** Status per unit: introduced count, done (all introduced), open (first, or previous unit done). */
export function unitStatus(units, progMap) {
  let prevDone = true;
  return units.map((u) => {
    const introduced = u.ids.filter((id) => (progMap.get(id) || {}).introducedOn).length;
    const done = introduced === u.ids.length;
    const s = { ...u, introduced, total: u.ids.length, done, open: prevDone };
    prevDone = done;
    return s;
  });
}

/** Ids that may be introduced now: the first unit that is not fully introduced. */
export function allowedIds(units, progMap) {
  const st = unitStatus(units, progMap).find((u) => !u.done);
  return st ? new Set(st.ids) : new Set();
}

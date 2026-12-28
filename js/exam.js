// Exam corner: C1 Use of English parts built from content (section 3). Pure builders.
import { familyTask, grammarTask } from './exercises.js';

const sample = (arr, n, rng) => [...arr].sort(() => rng() - 0.5).slice(0, n);

/** Texts open once their content is introduced. fraction = share of the batch that must be introduced. */
export function availableTexts(texts, items, progMap, fraction = 1) {
  return texts.filter((t) => {
    const batch = items.filter((i) => i.batch_id === t.batch_id);
    if (!batch.length) return false;
    const done = batch.filter((i) => (progMap.get(i.id) || {}).introducedOn).length;
    return done / batch.length >= fraction;
  });
}

/** Part 3: word formation from family sentences of introduced items. */
export function wordFormationTasks(items, progMap, n = 8, rng = Math.random) {
  const pool = [];
  for (const it of items) {
    if (it.kind === 'grammar' || !(progMap.get(it.id) || {}).introducedOn) continue;
    (it.family || []).forEach((_, i) => pool.push([it, i]));
  }
  return sample(pool, n, rng).map(([it, i]) => familyTask(it, i));
}

/** Part 4: key word transformations from introduced grammar topics. */
export function transformationTasks(items, progMap, n = 8, rng = Math.random) {
  const pool = [];
  for (const t of items) {
    if (t.kind !== 'grammar' || !(progMap.get(t.id) || {}).introducedOn) continue;
    for (const e of t.exercises) if (e.type === 'transform') pool.push([t, e]);
  }
  return sample(pool, n, rng).map(([t, e]) => grammarTask(t, e));
}

/** Split "text [1] more [2]" into pieces: strings and { gap: n }. */
export function splitBody(body) {
  const out = [];
  let last = 0;
  for (const m of body.matchAll(/\[(\d+)\]/g)) {
    if (m.index > last) out.push(body.slice(last, m.index));
    out.push({ gap: Number(m[1]) });
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push(body.slice(last));
  return out;
}

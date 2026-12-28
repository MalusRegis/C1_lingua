// Progress numbers (section 3, Progress screen). Pure functions.
import { addDays, diffDays } from './dayclock.js';
import { isDue } from './scheduler.js';

export const LIST_TOTALS = { C1: 910, C2: 869 };

/** Items introduced and mastered by level, per kind group. */
export function levelCounts(items, progMap) {
  const out = { C1: { total: 0, introduced: 0, mastered: 0 }, C2: { total: 0, introduced: 0, mastered: 0 } };
  for (const it of items) {
    const o = out[it.level]; if (!o) continue;
    const p = progMap.get(it.id) || {};
    o.total++;
    if (p.introducedOn) o.introduced++;
    if (p.mastered) o.mastered++;
  }
  return out;
}

/** List entries covered: every source word of an introduced word item, counted once. */
export function listCoverage(items, progMap) {
  const seen = { C1: new Set(), C2: new Set() };
  for (const it of items) {
    if (it.kind !== 'words' || !seen[it.level]) continue;
    if (!(progMap.get(it.id) || {}).introducedOn) continue;
    for (const w of it.source_words || []) seen[it.level].add(w.toLowerCase());
  }
  return { C1: seen.C1.size, C2: seen.C2.size };
}

/** Reviews due on each of the next `days` days. Day 0 includes everything overdue. */
export function dueForecast(progMap, today, days = 7) {
  const out = Array.from({ length: days }, (_, i) => ({ day: addDays(today, i), count: 0 }));
  for (const p of progMap.values()) {
    if (!p.introducedOn || p.mastered || !p.due) continue;
    let due = p.due;
    if (p.restUntil && due < p.restUntil) due = p.restUntil;
    const i = Math.max(0, diffDays(due, today));
    if (i < days) out[i].count++;
  }
  return out;
}

/** Items introduced by the exam if the last 14 days' pace continues. Null without an exam date. */
export function introductionForecast(progMap, today, settings, totalItems) {
  if (!settings.examDate) return null;
  const introduced = [...progMap.values()].filter((p) => p.introducedOn);
  const recent = introduced.filter((p) => diffDays(today, p.introducedOn) < 14 && diffDays(today, p.introducedOn) >= 0).length;
  const perDay = recent / 14;
  const daysLeft = Math.max(0, diffDays(settings.examDate, today) - settings.noNewItemsLastDays);
  return { introduced: introduced.length, perDay, projected: Math.min(totalItems, Math.round(introduced.length + perDay * daysLeft)), daysLeft };
}

export const isDueToday = (p, today) => isDue(p, today);

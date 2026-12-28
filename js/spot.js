// Monthly spot-check bookkeeping (section 2.5). The pure planner lives in scheduler.js.
import { monthKey } from './dayclock.js';
import { planSpotChecks } from './scheduler.js';

/** spot = { month, plan: { 'YYYY-MM-DD': [ids] }, done: [ids] } or undefined. Returns a spot object for this month. */
export function ensureSpotPlan(spot, today, progList, settings) {
  const month = monthKey(today);
  if (spot && spot.month === month) return spot;
  const mastered = progList.filter((p) => p.mastered);
  return { month, plan: planSpotChecks(mastered, month, settings, { fromDay: today }), done: [] };
}

/** Spot checks due today or earlier this month and not yet done. */
export function dueSpotChecks(spot, today, progMap) {
  if (!spot) return [];
  const out = [];
  for (const [day, ids] of Object.entries(spot.plan)) {
    if (day > today) continue;
    for (const id of ids) {
      const p = progMap.get(id);
      if (p && p.mastered && !spot.done.includes(id)) out.push({ id, day });
    }
  }
  return out;
}

export const markSpotDone = (spot, id) => ({ ...spot, done: [...spot.done, id] });

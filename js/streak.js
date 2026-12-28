// Streak and activity clock (section 2.9).
import { addDays, diffDays, weekStart } from './dayclock.js';

export const STREAK_SECONDS = 600; // a day counts after 10 minutes of active practice
export const IDLE_SECONDS = 60;    // pause the clock after 60 seconds without input

/** Counts only time that follows input within 60 seconds. */
export class ActivityClock {
  constructor(idleSeconds = IDLE_SECONDS) { this.idle = idleSeconds * 1000; this.last = null; }
  /** Call on every input. Returns the seconds to add. */
  touch(nowMs) {
    const add = this.last == null ? 0 : Math.min(Math.max(0, nowMs - this.last), this.idle) / 1000;
    this.last = nowMs;
    return add;
  }
  reset() { this.last = null; }
}

/**
 * active: { 'YYYY-MM-DD': seconds }. One missed day per week (Monday to Sunday) is covered automatically.
 * Returns { streak, states: { day: 'counted' | 'covered' | 'missed' | 'today' } }.
 * Today is never a miss: the day is not over. Covered days keep the streak alive but do not add to it.
 */
export function computeStreak(active, today, threshold = STREAK_SECONDS) {
  const counted = (d) => (active[d] || 0) >= threshold;
  const days = Object.keys(active).filter(counted).sort();
  const states = {};
  let streak = 0;
  if (days.length) {
    const usedCover = new Set();
    for (let d = days[0]; diffDays(today, d) > 0; d = addDays(d, 1)) {
      if (counted(d)) { streak++; states[d] = 'counted'; continue; }
      const w = weekStart(d);
      if (!usedCover.has(w)) { usedCover.add(w); states[d] = 'covered'; }
      else { streak = 0; states[d] = 'missed'; }
    }
  }
  if (counted(today)) { streak++; states[today] = 'counted'; } else states[today] = 'today';
  return { streak, states };
}

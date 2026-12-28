// Pure scheduling logic (sections 2.4 and 2.5). No storage, no clock: callers pass "today".
import { addDays, diffDays, monthKey, daysInMonth } from './dayclock.js';

/*
Progress record per item:
{
  id, introducedOn, due, gapIndex, credits, creditDays: [dayKeys of credits earned in reviews],
  mastered, masteredOn, lastSeen, scheduledReviews, wrongCount, stubborn, restUntil,
  fromSpotCheck
}
Credits are stored as: base (credits from first try or spot-check restart, exempt from the
"separate day" rule) + creditDays.length. So credits = base + creditDays.length.
*/

export function newProgress(id) {
  return {
    id, introducedOn: null, due: null, gapIndex: 0, base: 0, creditDays: [],
    mastered: false, masteredOn: null, lastSeen: null, scheduledReviews: 0,
    wrongCount: 0, stubborn: false, restUntil: null, spotCheck: false,
    recallCredits: 0, reviewsDone: 0,
  };
}

export const credits = (p) => p.base + p.creditDays.length;

export function gapAt(settings, index) {
  const g = settings.gaps;
  return g[Math.min(index, g.length - 1)];
}

// Never schedule a queued item later than N days before the exam.
export function clampToExam(dueKey, settings) {
  if (!settings.examDate) return dueKey;
  const latest = addDays(settings.examDate, -settings.examBufferDays);
  return dueKey > latest ? latest : dueKey;
}

function schedule(p, today, days, settings) {
  p.due = clampToExam(addDays(today, days), settings);
  // If the exam is so close that the clamp lands in the past, the item is simply due today.
  if (p.due < today) p.due = today;
}

/** First try on the day an item is introduced (words and phrases). */
export function applyFirstTry(prev, correct, today, settings) {
  const p = structuredClone(prev);
  p.introducedOn = today;
  p.lastSeen = today;
  if (correct) {
    p.base = settings.firstTryCredits;
    p.recallCredits = settings.firstTryCredits; // the 3 credits are recall credits
    p.creditDays = [];
    p.gapIndex = settings.firstTryGapIndex;
    schedule(p, today, gapAt(settings, p.gapIndex), settings);
  } else {
    p.base = 0;
    p.recallCredits = 0;
    p.creditDays = [];
    p.gapIndex = 0;
    p.wrongCount += 1;
    schedule(p, today, gapAt(settings, 0), settings);
  }
  finishMasteryCheck(p, today, settings);
  return p;
}

/** Grammar topics have no first try: introduced, then the schedule starts at 1 day. */
export function applyGrammarIntro(prev, today, settings) {
  const p = structuredClone(prev);
  p.introducedOn = today;
  p.lastSeen = today;
  p.gapIndex = 0;
  schedule(p, today, gapAt(settings, 0), settings);
  return p;
}

function finishMasteryCheck(p, today, settings) {
  if (!p.mastered && credits(p) >= settings.masteryCredits) {
    p.mastered = true;
    p.masteredOn = today;
    p.due = null; // leaves the daily queue
    p.spotCheck = false;
  }
}

/**
 * A review answer. result: 'right' | 'partly' | 'wrong'.
 * isDue: false for extra practice. Practice never adds credit and never moves the
 * schedule, but a wrong answer counts as usual.
 */
export function applyReview(prev, result, today, settings, { isDue = true, type = null } = {}) {
  const p = structuredClone(prev);
  p.lastSeen = today;
  if (isDue) p.reviewsDone = (p.reviewsDone || 0) + 1;

  if (result === 'wrong') {
    p.gapIndex = 0;
    p.base = 0;
    p.recallCredits = 0;
    p.creditDays = [];
    p.wrongCount += 1;
    p.mastered = false;
    p.masteredOn = null;
    p.spotCheck = false;
    if (isDue) p.scheduledReviews += 1;
    schedule(p, today, gapAt(settings, 0), settings);
    return maybeStubborn(p, today, settings);
  }

  if (!isDue || p.mastered) return p; // practice: no credit, no schedule change

  p.scheduledReviews += 1;

  if (result === 'right') {
    // A credit must come from a separate day.
    if (!p.creditDays.includes(today)) {
      p.creditDays.push(today);
      if (type === 'recall') p.recallCredits = (p.recallCredits || 0) + 1;
    }
    p.gapIndex += 1;
  }
  // 'partly': same gap again, no credit
  schedule(p, today, gapAt(settings, p.gapIndex), settings);
  finishMasteryCheck(p, today, settings);
  if (p.mastered) return p;
  return maybeStubborn(p, today, settings);
}

function maybeStubborn(p, today, settings) {
  if (p.mastered || p.scheduledReviews < settings.stubbornAfter) return p;
  p.stubborn = true;          // flag: Explaining queue gives it a task with a different example
  p.scheduledReviews = 0;     // restart the count
  p.gapIndex = 0;             // restart at 1 day
  p.restUntil = addDays(today, settings.stubbornRestDays);
  p.due = clampToExam(addDays(p.restUntil, gapAt(settings, 0)), settings);
  if (p.due < today) p.due = today;
  return p;
}

/** Explaining rated "No" counts as a wrong answer. */
export const applyExplainNo = (prev, today, settings) => applyReview(prev, 'wrong', today, settings, { isDue: false });

export function isDue(p, today) {
  if (!p.introducedOn || p.mastered || !p.due) return false;
  if (p.restUntil && today < p.restUntil) return false;
  return p.due <= today;
}

export function overdueDays(p, today) {
  return isDue(p, today) ? diffDays(today, p.due) : 0;
}

// ---- Spot checks -------------------------------------------------------------

// Small deterministic PRNG so a month's plan is stable and testable.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * Plan for one month: 10% of mastered items, spread evenly over the days, chosen at random
 * among those unseen the longest. Returns { 'YYYY-MM-DD': [ids] }.
 * Candidate pool: the longest-unseen 2x the quota (at least the quota), then a random draw.
 * Days before `fromDay` (e.g. today, on first creation mid-month) are skipped.
 */
export function planSpotChecks(masteredList, month, settings, { fromDay, rng } = {}) {
  const n = masteredList.length;
  const quota = Math.ceil(n * settings.spotCheckRate);
  const plan = {};
  if (quota === 0) return plan;
  const sorted = [...masteredList].sort((a, b) =>
    (a.lastSeen || '') < (b.lastSeen || '') ? -1 : (a.lastSeen || '') > (b.lastSeen || '') ? 1 : a.id.localeCompare(b.id));
  const pool = sorted.slice(0, Math.min(n, quota * 2));
  const random = rng || mulberry32(hashString(month));
  for (let i = pool.length - 1; i > 0; i--) { // Fisher-Yates
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const chosen = pool.slice(0, quota);
  const dim = daysInMonth(month);
  const first = fromDay && monthKey(fromDay) === month ? Number(fromDay.slice(8)) : 1;
  const span = dim - first + 1;
  chosen.forEach((p, i) => {
    const day = first + Math.floor((i * span) / chosen.length);
    const key = `${month}-${String(day).padStart(2, '0')}`;
    (plan[key] ||= []).push(p.id);
  });
  return plan;
}

/** Result of a spot check on a mastered item. */
export function applySpotCheck(prev, correct, today, settings) {
  const p = structuredClone(prev);
  p.lastSeen = today;
  if (correct) return p; // stays mastered; lastSeen refreshed
  p.mastered = false;
  p.masteredOn = null;
  p.spotCheck = true;
  p.base = settings.spotCheckRestartCredits; // two right recalls master it again
  p.creditDays = [];
  p.gapIndex = 0;
  p.wrongCount += 1;
  schedule(p, today, gapAt(settings, 0), settings);
  return p;
}

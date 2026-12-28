// Daily session planning (section 2.6). Pure functions: no clock, no storage.
import { diffDays } from './dayclock.js';
import { isDue } from './scheduler.js';

export const GRAMMAR_START_SECONDS = 180; // on the day a topic starts, grammar may take 3 minutes
export const BLOCKS = ['review', 'new', 'grammar', 'explaining'];

const toSeconds = (m) => ({ review: m.review * 60, new: m.new * 60, grammar: m.grammar * 60, explaining: m.explaining * 60 });
const plan = (settings, minutes) => settings.plans[minutes] || settings.plans[String(minutes)];

export const budgetsFor = (minutes, settings) => toSeconds(plan(settings, minutes));

/** Continuing after 10 minutes fills up to the 20-minute amounts first. */
export function deltaBudgets(settings) {
  const a = plan(settings, 10), b = plan(settings, 20);
  return toSeconds({ review: b.review - a.review, new: b.new - a.new, grammar: b.grammar - a.grammar, explaining: b.explaining - a.explaining });
}

/** Moving average of the learner's own seconds per exercise. Clamped so one pause cannot wreck it. */
export function updateAvg(avg, kind, seconds, alpha = 0.2) {
  const s = Math.min(Math.max(seconds, 3), 120);
  return { ...avg, [kind]: Math.min(300, Math.max(5, (1 - alpha) * avg[kind] + alpha * s)) };
}

/**
 * counts: { review, grammarDue, grammarPractice, newAvailable, newTopic (bool), explain }
 * Returns how many exercises each block gets.
 * - blocks are filled by time using the learner's average seconds per exercise
 * - an empty block passes its time to the others (review, new, grammar, explaining)
 * - new items pause while due reviews exceed overdueFactor x what fits in the review block
 */
export function planSession({ budgets, avg, counts, settings, fullReviewSeconds }) {
  const b = { ...budgets };
  const topic = !!counts.newTopic;
  if (topic && b.grammar < GRAMMAR_START_SECONDS) {
    const extra = GRAMMAR_START_SECONDS - b.grammar;
    b.grammar = GRAMMAR_START_SECONDS;
    b.review = Math.max(0, b.review - extra);
  }
  const sec = {
    review: b.review,
    new: b.new,
    grammar: Math.max(0, b.grammar - (topic ? GRAMMAR_START_SECONDS : 0)),
    explaining: b.explaining,
  };
  const pauseBase = Math.floor((fullReviewSeconds ?? b.review) / avg.review);
  const paused = counts.review > settings.overdueFactor * pauseBase;
  const need = {
    review: counts.review,
    new: paused ? 0 : counts.newAvailable,
    grammar: counts.grammarDue + counts.grammarPractice,
    explaining: counts.explain,
  };
  const give = {};
  let leftover = 0;
  for (const k of BLOCKS) {
    give[k] = Math.min(need[k], Math.floor(sec[k] / avg[k]));
    leftover += sec[k] - give[k] * avg[k];
  }
  for (const k of BLOCKS) {
    const extra = Math.min(need[k] - give[k], Math.floor(leftover / avg[k]));
    if (extra > 0) { give[k] += extra; leftover -= extra * avg[k]; }
  }
  const seconds = BLOCKS.reduce((s, k) => s + give[k] * avg[k], topic ? GRAMMAR_START_SECONDS : 0);
  return { ...give, topic, paused, seconds: Math.round(seconds) };
}

/**
 * Words and phrases due today, plus spot checks. Most overdue first, C1 before C2 on a tie.
 * spotDue: [{ id, day }]. Returns [{ item, spot, overdue }]
 */
export function dueQueue(items, progMap, today, spotDue = []) {
  const out = [];
  const spot = new Map(spotDue.map((s) => [s.id, s.day]));
  for (const it of items) {
    if (it.kind === 'grammar') continue;
    const p = progMap.get(it.id);
    if (!p) continue;
    if (spot.has(it.id) && p.mastered) out.push({ item: it, spot: true, overdue: Math.max(0, diffDays(today, spot.get(it.id))) });
    else if (isDue(p, today)) out.push({ item: it, spot: false, overdue: Math.max(0, diffDays(today, p.due)) });
  }
  return out.sort((a, b) => b.overdue - a.overdue || (a.item.level === b.item.level ? 0 : a.item.level === 'C1' ? -1 : 1) || a.item.id.localeCompare(b.item.id));
}

export function dueGrammar(items, progMap, today) {
  return items.filter((i) => i.kind === 'grammar' && progMap.get(i.id) && isDue(progMap.get(i.id), today))
    .map((item) => ({ item, overdue: Math.max(0, diffDays(today, progMap.get(item.id).due)) }))
    .sort((a, b) => b.overdue - a.overdue || a.item.id.localeCompare(b.item.id));
}

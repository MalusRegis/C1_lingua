// Daily session (section 2.6), "Keep going" (2.9) and the exam corner.
import { state, today, getProg, activeToday, flushActive, saveSpot } from './state.js';
import { h, show, msg, notice } from './ui.js';
import { budgetsFor, deltaBudgets, planSession } from './planner.js';
import { gatherDay } from './engine.js';
import { ensureSpotPlan } from './spot.js';
import { computeStreak, STREAK_SECONDS } from './streak.js';
import { isDue } from './scheduler.js';
import { cueCards } from './cueflow.js';
import { addDays } from './dayclock.js';
import {
  learnOne, pickNew, recallNewItems, reviewOne, learnGrammarTopic, grammarDueOne, grammarPracticeOne, masteredOne, choiceOne,
  explainOne, explainCandidates, collocationMatch, examTexts, examCloze, examTyped, examPart3, examPart4,
} from './flows.js';

export async function ensureSpot() {
  const next = ensureSpotPlan(state.spot, today(), [...state.prog.values()], state.settings);
  if (next !== state.spot) await saveSpot(next);
}
export const gather = () => gatherDay({ items: state.items, prog: state.prog, today: today(), settings: state.settings, spot: state.spot, units: state.units });

const mins = (s) => Math.round(s / 60);
const stats = () => computeStreak(state.active, today());

// ---- The session ----------------------------------------------------------------------------
export async function runSession(minutes, { continuing = false } = {}) {
  const s = state.settings;
  await ensureSpot();
  const g = gather();
  const budgets = continuing ? deltaBudgets(s) : budgetsFor(minutes, s);
  const plan = planSession({ budgets, avg: state.avg, counts: g.counts, settings: s, fullReviewSeconds: continuing ? budgetsFor(20, s).review : undefined });
  if (!continuing) state.introducedThisSession = [];

  const lines = [
    plan.review ? `${plan.review} review${plan.review === 1 ? '' : 's'}` : null,
    plan.new ? `${plan.new} new item${plan.new === 1 ? '' : 's'}` : null,
    plan.topic ? 'a new grammar topic' : null,
    plan.grammar ? `${plan.grammar} grammar exercise${plan.grammar === 1 ? '' : 's'}` : null,
    plan.explaining ? `${plan.explaining} explaining task${plan.explaining === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  state.practicing = false;
  const proceed = await new Promise((resolve) => show(
    h('h1', {}, continuing ? 'Continue' : `${minutes}-minute session`),
    h('div', { class: 'card' }, h('h2', {}, 'Planned (about ' + Math.max(1, mins(plan.seconds)) + ' min)'), lines.length ? h('ul', { class: 'clean' }, lines.map((l) => h('li', {}, l))) : h('p', {}, 'Nothing is due. Use Keep going for more.'),
      plan.paused ? msg('warn', 'New items are paused: many reviews are overdue. Clearing those comes first.') : null),
    h('button', { class: 'primary', id: 'next', onclick: () => resolve(true) }, 'Start'),
    h('button', { class: 'quiet', onclick: () => resolve(false) }, 'Home')));
  if (!proceed) return state.nav.home();

  const end = (stopped) => sessionEnd(minutes, continuing, stopped);
  let n = 0;
  for (const q of g.reviews.slice(0, plan.review)) {
    const r = await reviewOne(q, { step: ++n, total: plan.review });
    if (r.quit) return end(true);
  }
  for (let i = 0; i < plan.new; i++) {
    const it = pickNew();
    if (!it) break;
    const r = await learnOne(it, { step: i + 1, total: plan.new });
    if (r.quit) return end(true);
  }
  if (plan.topic && g.topic) { const r = await learnGrammarTopic(g.topic); if (r.quit) return end(true); }
  let left = plan.grammar;
  for (const q of g.gDue) {
    if (left-- <= 0) break;
    const r = await grammarDueOne(q, {}); if (r.quit) return end(true);
  }
  while (left-- > 0) {
    const r = await grammarPracticeOne({}); if (r.empty) break; if (r.quit) return end(true);
  }
  for (let i = 0; i < plan.explaining; i++) {
    const r = await explainOne(); if (r.empty) break; if (r.quit) return end(true);
  }
  if (state.introducedThisSession.length) {
    const r = await recallNewItems(state.introducedThisSession);
    if (r.quit) return end(true);
    state.introducedThisSession = [];
  }
  return end(false);
}

function sessionEnd(minutes, continuing, stopped) {
  state.practicing = false;
  flushActive();
  const st = stats();
  const active = activeToday();
  const goal = STREAK_SECONDS;
  show(
    msg('good', h('b', {}, stopped ? 'Session stopped.' : 'Session done.'), ` Active today: ${Math.floor(active / 60)} of ${goal / 60} minutes for the streak.`),
    h('div', { class: 'stats' }, h('div', { class: 'stat' }, h('b', {}, String(st.streak)), h('span', { class: 'muted' }, 'day streak')),
      h('div', { class: 'stat' }, h('b', {}, String(gather().counts.review)), h('span', { class: 'muted' }, 'reviews still due'))),
    h('div', { class: 'card' },
      minutes === 10 && !continuing && !stopped ? h('button', { class: 'primary', onclick: () => runSession(20, { continuing: true }) }, 'Continue up to 20 minutes') : null,
      h('button', { class: minutes === 10 && !continuing ? '' : 'primary', onclick: keepGoing }, 'Keep going'),
      h('button', { class: 'quiet', onclick: () => state.nav.home() }, 'Home')));
}

// ---- Keep going (2.9): due reviews, explaining, exam tasks, grammar, mastered items, new items --------
async function loop(fn) {
  state.practicing = true;
  let n = 0;
  for (;;) { const r = await fn(++n); if (r.quit || r.empty) return r; }
}

export function keepGoing(message) {
  state.practicing = false;
  const t = today();
  const g = gather();
  const dueTotal = g.reviews.length + g.gDue.length;
  const explain = explainCandidates().length;
  const grammarPool = state.items.filter((i) => i.kind === 'grammar' && getProg(i.id).introducedOn && getProg(i.id).introducedOn !== t).length;
  const masteredCount = [...state.prog.values()].filter((p) => p.mastered && state.itemMap.get(p.id)?.kind !== 'grammar').length;
  const examCount = examTexts().length + (examPart3().length ? 1 : 0) + (examPart4().length ? 1 : 0);
  const newLeft = g.counts.newAvailable;

  const back = async (r, label) => keepGoing(r.empty ? `Nothing left for ${label} right now.` : undefined);
  const opts = [
    ['Due reviews', `${dueTotal} due`, dueTotal, async () => back(await loop(async () => {
      const gg = gather();
      if (gg.reviews[0]) return reviewOne(gg.reviews[0], {});
      if (gg.gDue[0]) return grammarDueOne(gg.gDue[0], {});
      return { empty: true };
    }), 'reviews')],
    ['Explaining', `${explain} ready`, explain, async () => back(await loop(() => explainOne()), 'explaining')],
    ['Exam tasks', `${examCount} available`, examCount, () => examCorner()],
    ['Grammar practice', `${grammarPool} topics`, grammarPool, async () => back(await loop(() => grammarPracticeOne({})), 'grammar')],
    ['Mastered items', `${masteredCount} mastered`, masteredCount, async () => back(await loop(() => masteredOne({})), 'mastered items')],
    ['New items', `${newLeft} left`, newLeft, () => confirmNew()],
  ];
  show(h('h1', {}, 'Keep going'), message ? msg('warn', message) : null, h('p', { class: 'muted' }, 'In this order: due reviews, explaining, exam tasks, grammar, mastered items, new items. There is no limit.'),
    h('div', { class: 'card' }, opts.map(([label, sub, n, run]) => h('button', { disabled: !n, onclick: run }, h('b', {}, label), h('span', { class: 'muted' }, `  ${sub}`)))),
    h('div', { class: 'card' }, h('h2', {}, 'Extra practice (does not change the schedule)'),
      h('button', { onclick: async () => { await cueCards(); keepGoing(); } }, 'Cue cards'),
      h('button', { onclick: async () => { const r = await collocationMatch(); keepGoing(r.empty ? 'Collocation match needs at least 3 introduced items with collocations.' : undefined); } }, 'Collocation match'),
      h('button', { onclick: async () => back(await loop(() => choiceOne({})), 'multiple choice') }, 'Multiple choice')),
    h('button', { class: 'quiet', onclick: () => state.nav.home() }, 'Home'));
}

function confirmNew() {
  const tomorrow = addDays(today(), 1);
  const due = [...state.prog.values()].filter((p) => isDue(p, tomorrow)).length;
  show(h('h1', {}, 'Extra new items'),
    h('div', { class: 'card' }, h('p', { class: 'prompt' }, 'Each new item adds about 5 future reviews.'),
      h('p', { class: 'prompt' }, `Tomorrow you already have ${due} review${due === 1 ? '' : 's'} due.`)),
    h('button', { class: 'primary', onclick: async () => {
      const r = await loop(async () => { const it = pickNew(); return it ? learnOne(it, {}) : { empty: true }; });
      if (state.introducedThisSession.length && !r.quit) { await recallNewItems(state.introducedThisSession); state.introducedThisSession = []; }
      keepGoing(r.empty ? 'No more new items are available right now.' : undefined);
    } }, 'Start new items'),
    h('button', { class: 'quiet', onclick: () => keepGoing() }, 'Back'));
}

// ---- Exam corner ---------------------------------------------------------------------------------
export function examCorner(message) {
  state.practicing = false;
  const texts = examTexts();
  const p1 = texts.filter((t) => t.type === 'choice_cloze'), p2 = texts.filter((t) => t.type === 'open_cloze');
  const p3 = examPart3(), p4 = examPart4();
  const typed = async (tasks, title) => {
    const r = await examTyped(tasks, title);
    examCorner(r.quit ? undefined : `${title}: ${r.score} of ${r.total} correct.`);
  };
  const cloze = async (t) => { await examCloze(t); examCorner(); };
  show(h('h1', {}, 'Exam corner'), message ? msg('good', message) : null,
    h('p', { class: 'muted' }, 'C1 Advanced Use of English. These tasks do not change the schedule. A text opens once all its items are introduced.'),
    h('div', { class: 'card' }, h('h2', {}, 'Part 1: multiple-choice cloze'),
      p1.length ? p1.map((t) => h('button', { onclick: () => cloze(t) }, t.title)) : h('p', { class: 'muted' }, 'Opens when a batch of words has been introduced.')),
    h('div', { class: 'card' }, h('h2', {}, 'Part 2: open cloze'),
      p2.length ? p2.map((t) => h('button', { onclick: () => cloze(t) }, t.title)) : h('p', { class: 'muted' }, 'Opens when a batch of grammar topics has been introduced.')),
    h('div', { class: 'card' }, h('h2', {}, 'Part 3: word formation'),
      p3.length ? h('button', { onclick: () => typed(p3, 'Part 3') }, `Start (${p3.length} sentences)`) : h('p', { class: 'muted' }, 'Needs introduced words with family forms.')),
    h('div', { class: 'card' }, h('h2', {}, 'Part 4: key word transformation'),
      p4.length ? h('button', { onclick: () => typed(p4, 'Part 4') }, `Start (${p4.length} transformations)`) : h('p', { class: 'muted' }, 'Needs an introduced grammar topic.')),
    h('button', { class: 'quiet', onclick: () => keepGoing() }, 'Back'));
}

export { notice };

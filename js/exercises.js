// Exercise building and queue selection (sections 2.1 to 2.4, 2.7). Pure functions.
import { diffDays } from './dayclock.js';
import { credits } from './scheduler.js';

const pick = (arr, n) => arr[((n % arr.length) + arr.length) % arr.length];

// ---- Typed tasks --------------------------------------------------------------
// Task shape: { kind:'typed', type, itemId, prompt:[lines], text?, answers, synonyms, letters, reason, canClaim }
// letters = how many letters are shown from the start (first letter shown = 1).

export function recallTask(item, p) {
  return {
    kind: 'typed', type: 'recall', itemId: item.id,
    prompt: [`German: ${item.german.join(', ')}`, `Meaning: ${item.definition}`, `Type the ${item.kind === 'phrases' ? 'phrase' : 'word'}.`],
    answers: [item.headword, ...(item.variants || [])],
    synonyms: item.synonyms || [],
    letters: (p.recallCredits || 0) < 2 ? 1 : 0,
    reason: `${item.headword}: ${item.examples[0]}`,
  };
}

export function gapTask(item) {
  return {
    kind: 'typed', type: 'gap', itemId: item.id,
    prompt: ['Type the missing word.'], text: item.gap.text,
    answers: item.gap.answers, synonyms: item.synonyms || [], letters: 1,
    reason: `${item.headword}: ${item.examples[0]}`,
  };
}

export function familyTask(item, n = 0) {
  const f = pick(item.family, n);
  return {
    kind: 'typed', type: 'family', itemId: item.id,
    prompt: [`Type the ${f.pos} form of ${item.headword}.`], text: f.text,
    answers: f.answers, synonyms: [], letters: 0,
    reason: `${f.form} (${f.pos})`,
  };
}

export function choiceTask(item) {
  if (!item.choice) return null;
  return {
    kind: 'choice', type: 'choice', itemId: item.id,
    text: item.choice.text, options: item.choice.options, answerIndex: item.choice.answer, reason: item.choice.why,
  };
}

/** Revising: recall early, gap sentence from review 2, word formation from review 3. */
export function reviewTask(item, p) {
  const types = ['recall'];
  if ((p.reviewsDone || 0) >= 1) types.push('gap');
  if ((p.reviewsDone || 0) >= 2 && item.family && item.family.length) types.push('family');
  const type = pick(types, p.reviewsDone || 0);
  if (type === 'gap') return gapTask(item);
  if (type === 'family') return familyTask(item, p.reviewsDone);
  return recallTask(item, p);
}

/** Multiple choice is offered after 2 credits and never moves the schedule. */
export const choiceAllowed = (item, p) => !!item.choice && credits(p) >= 2;

export function grammarTask(topic, exercise) {
  const base = { kind: 'typed', itemId: topic.id, answers: exercise.answers, synonyms: [], letters: 0, grammar: true };
  if (exercise.type === 'gap') return { ...base, type: 'gap', prompt: ['Complete the sentence.'], text: exercise.text, reason: topic.rule };
  if (exercise.type === 'correct') return { ...base, type: 'correct', prompt: ['Correct the mistake and type the whole sentence.'], text: exercise.text, reason: topic.rule };
  return {
    ...base, type: 'transform', canClaim: true,
    prompt: [`Original: ${exercise.original}`, `Key word: ${exercise.keyword}`, 'Fill the gap with 3 to 6 words, including the key word.'],
    text: exercise.text, reason: topic.rule,
  };
}

/** First topic card shows 4 exercises: one of each type, then one more, in file order. */
export function grammarIntroExercises(topic) {
  const by = { gap: [], correct: [], transform: [] };
  for (const e of topic.exercises) by[e.type].push(e);
  const out = [by.gap[0], by.correct[0], by.transform[0]].filter(Boolean);
  const rest = topic.exercises.filter((e) => !out.includes(e));
  if (rest.length) out.push(rest[0]);
  return out.slice(0, 4).map((e) => grammarTask(topic, e));
}

export function grammarReviewTask(topic, p) {
  return grammarTask(topic, pick(topic.exercises, (p.reviewsDone || 0) * 5 + 1));
}

// ---- Explaining (2.3) ----------------------------------------------------------

/** Queue: stubborn first, then items missed 3 times, then any item with 2 or more credits.
 *  Never on the day of introduction, and only after at least one correct recall. */
export function explainQueue(progressList, today) {
  const ok = (p) => p.introducedOn && p.introducedOn < today && (p.recallCredits || 0) >= 1;
  const rank = (p) => (p.stubborn ? 0 : p.wrongCount >= 3 ? 1 : credits(p) >= 2 ? 2 : 3);
  return progressList.filter((p) => ok(p) && rank(p) < 3)
    .sort((a, b) => rank(a) - rank(b) || (a.lastExplained || '').localeCompare(b.lastExplained || '') || a.id.localeCompare(b.id));
}

const norm = (s) => s.toLowerCase();

/** A partner for "difference between A and B": an introduced item with the same sense_group
 *  or one that appears among this item's synonyms. */
export function differencePartner(item, introducedItems) {
  return introducedItems.find((o) => o.id !== item.id && o.kind !== 'grammar' && (
    (item.sense_group && o.sense_group === item.sense_group) ||
    (item.synonyms || []).some((s) => norm(s) === norm(o.headword)))) || null;
}

/** Rotation: meaning, own sentence, difference (only when a partner is known). */
export function explainTask(item, p, introducedItems, timesExplained = 0) {
  if (item.kind === 'grammar') {
    return { itemId: item.id, task: 'grammar', prompt: item.explain_prompt, model: item.explain_model, extra: item.examples.slice(0, 2), label: item.title, definition: item.rule };
  }
  const partner = differencePartner(item, introducedItems);
  const kinds = ['meaning', 'sentence'];
  if (partner) kinds.push('difference');
  const task = pick(kinds, timesExplained);
  const different = item.examples[(timesExplained + 1) % item.examples.length]; // a different example for stubborn items
  const prompts = {
    meaning: `Explain the meaning of "${item.headword}" in English without using the word or its family.`,
    sentence: `Write your own sentence with "${item.headword}", ideally with another word you have learned.`,
    difference: partner ? `Explain the difference between "${item.headword}" and "${partner.headword}".` : '',
  };
  const model = task === 'difference' && partner
    ? `${item.headword}: ${item.definition}. ${partner.headword}: ${partner.definition}.`
    : item.explain_model;
  return {
    itemId: item.id, task, prompt: prompts[task], model, label: item.headword, definition: item.definition,
    extra: p.stubborn ? [different] : item.examples,
  };
}

export function aiCheckText({ label, definition, task, answer }) {
  return [
    'I am preparing for Cambridge C1 Advanced.',
    `Target: ${label} (${definition})`,
    `Task: ${task}`,
    `My answer: ${answer}`,
    'Check meaning, grammar, collocation and register.',
    'Say what is wrong and why, then give one better version. Be brief and honest.',
  ].join('\n');
}

// ---- New items (2.4, 2.7) ---------------------------------------------------------

const sharesGroup = (a, b) =>
  (a.sense_group && a.sense_group === b.sense_group) ||
  (a.synonyms || []).some((s) => norm(s) === norm(b.headword || '')) ||
  (b.synonyms || []).some((s) => norm(s) === norm(a.headword || ''));

export function allowNewItems(today, settings) {
  if (!settings.examDate) return true;
  return diffDays(settings.examDate, today) > settings.noNewItemsLastDays;
}

/**
 * Next word or phrase to introduce. Order: C1 before C2, then batch order, then item order.
 * About one phrase per four words. Never two items on one day that share a sense group or are synonyms.
 */
export function nextNewItem(items, progressMap, today, settings, batchRank = new Map(), allowed = null) {
  if (!allowNewItems(today, settings)) return null;
  const word = (i) => i.kind === 'words' || i.kind === 'phrases';
  const pool = items.filter((i) => word(i) && !(progressMap.get(i.id) || {}).introducedOn && (!allowed || allowed.has(i.id)));
  const todays = items.filter((i) => word(i) && (progressMap.get(i.id) || {}).introducedOn === today);
  const phrasesToday = todays.filter((i) => i.kind === 'phrases').length;
  const wordsToday = todays.length - phrasesToday;
  const wantPhrase = wordsToday >= 4 * (phrasesToday + 1);
  const order = (a, b) => (a.level === b.level ? 0 : a.level === 'C1' ? -1 : 1) ||
    (batchRank.get(a.batch_id) ?? 1e9) - (batchRank.get(b.batch_id) ?? 1e9) || (a.order ?? 0) - (b.order ?? 0);
  const sorted = pool.sort(order);
  const free = sorted.filter((i) => !todays.some((t) => sharesGroup(i, t)));
  const first = (kind) => free.find((i) => i.kind === kind);
  return (wantPhrase ? first('phrases') || first('words') : first('words') || first('phrases')) || null;
}

/** One new grammar topic every 5 days, C1 topics first (topic number order). */
export function nextGrammarTopic(items, progressMap, today, everyDays = 5) {
  const topics = items.filter((i) => i.kind === 'grammar');
  const intro = topics.map((t) => (progressMap.get(t.id) || {}).introducedOn).filter(Boolean).sort();
  if (intro.length && diffDays(today, intro[intro.length - 1]) < everyDays) return null;
  const num = (t) => Number(t.id.replace(/\D/g, '')) || 0;
  return topics.filter((t) => !(progressMap.get(t.id) || {}).introducedOn)
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'C1' ? -1 : 1) || num(a) - num(b))[0] || null;
}


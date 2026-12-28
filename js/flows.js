// Learning flows: Getting, Revising, Explaining, practice and the exam corner.
// Every flow resolves { quit: true } when the learner presses Stop, so callers can leave their loop.
import { state, today, getProg, save, saveSpot, recordTime } from './state.js';
import { h, show, msg, icon, bar, pause, runTyped, runChoice, wordCard, grammarCard } from './ui.js';
import { applyFirstTry, applyGrammarIntro, applyReview, applyExplainNo, applySpotCheck } from './scheduler.js';
import { markSpotDone } from './spot.js';
import { checkAnswer } from './matcher.js';
import {
  recallTask, reviewTask, choiceAllowed, choiceTask, grammarIntroExercises, grammarReviewTask, grammarTask, explainTask, explainQueue, aiCheckText, nextNewItem,
} from './exercises.js';
import { allowedIds } from './path.js';
import { buildCollocationMatch } from './collocation.js';
import { availableTexts, wordFormationTasks, transformationTasks, splitBody } from './exam.js';

const stopCtx = (ctx) => ({ canStop: true, ...ctx });

// ---- Getting: a new word or phrase (2.4) -----------------------------------------------
export async function learnOne(item, ctx = {}) {
  const t = today(), s = state.settings, p0 = getProg(item.id);
  const started = Date.now();
  const first = { kind: 'typed', type: 'recall', itemId: item.id, answers: [item.headword, ...(item.variants || [])], synonyms: item.synonyms,
    prompt: ['New: do you know it? Type it, or say you do not.', `German: ${item.german.join(', ')}`, `Meaning: ${item.definition}`], letters: 1, reason: item.examples[0] };
  const r = await runTyped(first, stopCtx({ ...ctx, title: `New ${item.kind === 'phrases' ? 'phrase' : 'word'}`, details: () => wordCard(item) }));
  if (r.quit) return r;
  const known = r.result === 'right';
  await save(applyFirstTry(p0, known, t, s));
  state.introducedThisSession.push(item.id);
  if (!known) {
    await pause([h('h2', {}, 'Here is the card'), wordCard(item)], 'Check it now');
    const again = await runTyped({ ...first, prompt: ['Now type it.', `German: ${item.german.join(', ')}`, `Meaning: ${item.definition}`], letters: 1 }, stopCtx({ title: 'Check (no credit)' }));
    if (again.quit) return again;
  }
  const seconds = (Date.now() - started) / 1000;
  await recordTime('new', seconds);
  return { result: r.result, known, seconds };
}

/** Next new item from the open unit, or null. */
export const pickNew = () => nextNewItem(state.items, state.prog, today(), state.settings, state.batchRank, allowedIds(state.units, state.prog));

/** End of the session: recall the day's new items once more. No credit. */
export async function recallNewItems(ids) {
  const list = ids.map((id) => state.itemMap.get(id)).filter(Boolean);
  let n = 0;
  for (const it of list) {
    const r = await runTyped({ ...recallTask(it, { recallCredits: 9 }), letters: 0 }, stopCtx({ title: 'Recall the new items once more (no credit)', step: ++n, total: list.length }));
    if (r.quit) return r;
  }
  return {};
}

// ---- Revising ----------------------------------------------------------------------------
export async function reviewOne(q, ctx = {}) {
  const it = q.item, p = getProg(it.id), t = today();
  const task = q.spot ? { ...recallTask(it, { recallCredits: 9 }), letters: 0 } : reviewTask(it, p);
  const r = await runTyped(task, stopCtx({ ...ctx, title: q.spot ? 'Spot check' : 'Review' }));
  if (r.quit) return r;
  if (q.spot) {
    await save(applySpotCheck(p, r.result !== 'wrong', t, state.settings));
    await saveSpot(markSpotDone(state.spot, it.id));
  } else {
    await save(applyReview(p, r.result, t, state.settings, { type: task.type }));
  }
  await recordTime('review', r.seconds);
  return r;
}

export async function learnGrammarTopic(topic) {
  const started = Date.now();
  await pause([h('h2', {}, 'New grammar topic'), grammarCard(topic)], 'Start the exercises');
  const tasks = grammarIntroExercises(topic);
  let n = 0;
  for (const task of tasks) {
    const r = await runTyped(task, stopCtx({ title: topic.title, step: ++n, total: tasks.length }));
    if (r.quit) return r;
  }
  await save(applyGrammarIntro(getProg(topic.id), today(), state.settings));
  await recordTime('grammar', (Date.now() - started) / 1000 / (tasks.length + 1));
  return {};
}

/** A due grammar topic (moves the schedule) */
export async function grammarDueOne(entry, ctx = {}) {
  const topic = entry.item, p = getProg(topic.id);
  const task = grammarReviewTask(topic, p);
  const r = await runTyped(task, stopCtx({ ...ctx, title: topic.title }));
  if (r.quit) return r;
  await save(applyReview(p, r.result, today(), state.settings, { type: task.type }));
  await recordTime('grammar', r.seconds);
  return r;
}

/** Interleaved practice on an older topic: never adds credit; a wrong answer counts as usual. */
export async function grammarPracticeOne(ctx = {}) {
  const t = today();
  const pool = state.items.filter((i) => i.kind === 'grammar' && getProg(i.id).introducedOn && getProg(i.id).introducedOn !== t);
  if (!pool.length) return { empty: true };
  const topic = pool[Math.floor(Math.random() * pool.length)];
  const ex = topic.exercises[Math.floor(Math.random() * topic.exercises.length)];
  const r = await runTyped(grammarTask(topic, ex), stopCtx({ ...ctx, title: `${topic.title} (practice)` }));
  if (r.quit) return r;
  if (r.result === 'wrong') await save(applyReview(getProg(topic.id), 'wrong', t, state.settings, { isDue: false }));
  await recordTime('grammar', r.seconds);
  return r;
}

/** Mastered item practice (keep going). Right changes nothing; wrong counts as usual. */
export async function masteredOne(ctx = {}) {
  const pool = [...state.prog.values()].filter((p) => p.mastered && state.itemMap.get(p.id)?.kind !== 'grammar');
  if (!pool.length) return { empty: true };
  const p = pool[Math.floor(Math.random() * pool.length)], it = state.itemMap.get(p.id);
  const r = await runTyped({ ...recallTask(it, { recallCredits: 9 }), letters: 0 }, stopCtx({ ...ctx, title: 'Mastered item' }));
  if (r.quit) return r;
  await save(applyReview(p, r.result, today(), state.settings, { isDue: false }));
  return r;
}

export async function choiceOne(ctx = {}) {
  const pool = state.items.filter((i) => i.kind !== 'grammar' && i.choice && choiceAllowed(i, getProg(i.id)));
  if (!pool.length) return { empty: true };
  const it = pool[Math.floor(Math.random() * pool.length)];
  return runChoice(choiceTask(it), stopCtx({ ...ctx, title: 'Multiple choice (does not change the schedule)' }));
}

// ---- Explaining (2.3) -----------------------------------------------------------------------
export const explainCandidates = () => explainQueue([...state.prog.values()], today()).filter((p) => p.lastExplained !== today());

export async function explainOne() {
  const t = today(), q = explainCandidates();
  if (!q.length) return { empty: true };
  const p = q[0], item = state.itemMap.get(p.id);
  const known = state.items.filter((i) => getProg(i.id).introducedOn);
  const times = (await state.store.a.getAll('answers')).filter((a) => a.itemId === item.id).length;
  const task = explainTask(item, p, known, times);
  const started = Date.now();
  state.practicing = true;
  return new Promise((resolve) => {
    const ta = h('textarea', { 'aria-label': 'Your explanation', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let listening = false;
    const mic = SR && state.settings.microphone ? h('button', { class: 'quiet', onclick: () => {
      if (listening) return;
      listening = true; mic.textContent = 'Listening...';
      const done = (text) => { listening = false; mic.textContent = text || 'Dictate'; };
      try {
        const rec = new SR(); rec.lang = 'en-GB';
        rec.onresult = (e) => { ta.value += (ta.value && !/\s$/.test(ta.value) ? ' ' : '') + e.results[0][0].transcript; };
        rec.onerror = () => done('Dictation not available, type instead');
        rec.onend = () => { if (listening) done(); };
        rec.start();
      } catch { done('Dictation not available, type instead'); }
    } }, 'Dictate') : null;
    const out = h('div');
    const sendBtn = h('button', { class: 'primary', onclick: () => {
      const answer = ta.value.trim(); if (!answer) return ta.focus();
      const seconds = (Date.now() - started) / 1000;
      sendBtn.disabled = true; ta.disabled = true; if (mic) mic.disabled = true; stopBtn.remove();
      const copyBtn = h('button', { onclick: async () => { try { await navigator.clipboard.writeText(aiCheckText({ label: task.label, definition: task.definition, task: task.prompt, answer })); copyBtn.textContent = 'Copied'; } catch { copyBtn.textContent = 'Copy failed'; } } }, 'Copy for AI check');
      const rate = async (rating) => {
        await state.store.a.put('answers', { id: `${item.id}@${Date.now()}`, itemId: item.id, task: task.task, prompt: task.prompt, answer, rating, day: t });
        let np = { ...getProg(item.id), lastExplained: t };
        if (rating === 'no') np = { ...applyExplainNo(np, t, state.settings), lastExplained: t }; // only "No" changes the schedule
        await save(np);
        await recordTime('explaining', seconds);
        resolve({ result: rating, seconds });
      };
      out.replaceChildren(
        h('div', { class: 'card' }, h('h2', {}, 'Model answer'), h('p', {}, task.model), h('ul', { class: 'clean' }, (task.extra || []).map((e) => h('li', {}, e))),
          h('p', { class: 'muted' }, 'Check meaning, grammar and natural use. Did your answer work?')),
        h('div', { class: 'row' }, ['yes', 'partly', 'no'].map((r) => h('button', { id: `rate-${r}`, onclick: () => rate(r) }, r[0].toUpperCase() + r.slice(1)))), copyBtn);
    } }, 'Send');
    const stopBtn = h('button', { class: 'quiet', onclick: () => resolve({ quit: true }) }, 'Stop');
    show(h('h2', {}, `Explaining: ${task.label}`), h('div', { class: 'card index' }, h('p', { class: 'prompt' }, task.prompt), ta, mic, sendBtn), out, stopBtn);
    ta.focus();
  });
}

// ---- Collocation match (extra practice) -------------------------------------------------------
export function collocationMatch() {
  const m = buildCollocationMatch(state.items, state.prog);
  if (!m) return Promise.resolve({ empty: true });
  state.practicing = true;
  return new Promise((resolve) => {
    let left = null, solved = 0, mistakes = 0;
    const lefts = m.pairs.map((p) => ({ id: p.id, text: p.left }));
    lefts.sort(() => Math.random() - 0.5);
    const note = h('div');
    const lbtn = new Map(), rbtn = new Map();
    const finishIfDone = () => {
      if (solved < m.pairs.length) return;
      note.replaceChildren(msg(mistakes ? 'warn' : 'good', mistakes ? `Done with ${mistakes} wrong tap${mistakes === 1 ? '' : 's'}.` : 'All pairs found.'),
        h('button', { class: 'primary', id: 'next', onclick: () => resolve({}) }, 'Continue'));
      document.getElementById('next').focus();
    };
    for (const l of lefts) lbtn.set(l.id, h('button', { onclick: () => { if (lbtn.get(l.id).disabled) return; left = l.id; lbtn.forEach((b, id) => b.classList.toggle('picked', id === l.id)); } }, l.text));
    for (const r of m.rights) {
      const owner = m.pairs.find((p) => p.right === r).id;
      rbtn.set(owner, h('button', { onclick: () => {
        if (!left || rbtn.get(owner).disabled) return;
        if (left === owner) {
          for (const b of [lbtn.get(owner), rbtn.get(owner)]) { b.disabled = true; b.classList.remove('picked'); b.classList.add('solved'); }
          left = null; solved++; finishIfDone();
        } else {
          mistakes++;
          const b = rbtn.get(owner); b.classList.add('wrongflash'); setTimeout(() => b.classList.remove('wrongflash'), 500);
        }
      } }, r));
    }
    show(h('h2', {}, 'Collocation match (does not change the schedule)'), h('p', { class: 'muted' }, 'Tap a word, then the phrase it belongs in.'),
      h('div', { class: 'row match' }, h('div', { class: 'card' }, [...lbtn.values()]), h('div', { class: 'card' }, [...rbtn.values()])),
      note, h('button', { class: 'quiet', onclick: () => resolve({ quit: true }) }, 'Stop'));
  });
}

// ---- Exam corner (section 3). None of this moves the schedule. ---------------------------------
export const examTexts = () => availableTexts(state.texts, state.items, state.prog, state.settings.textUnlock ?? 1);

export function examCloze(text) {
  state.practicing = true;
  const open = text.type === 'open_cloze';
  const gaps = new Map(text.gaps.map((g) => [g.n, g]));
  const els = new Map();
  const para = h('p', { class: 'cloze' }, splitBody(text.body).map((pc) => {
    if (typeof pc === 'string') return pc;
    const g = gaps.get(pc.gap);
    const el = open
      ? h('input', { type: 'text', class: 'gap', size: 9, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': `Gap ${pc.gap}` })
      : h('select', { class: 'gap', 'aria-label': `Gap ${pc.gap}` }, h('option', { value: '' }, `(${pc.gap})`), g.options.map((o, i) => h('option', { value: String(i) }, o)));
    els.set(pc.gap, el);
    return h('span', { class: 'gapwrap' }, el);
  }));
  return new Promise((resolve) => {
    const result = h('div');
    const check = h('button', { class: 'primary', onclick: () => {
      let score = 0;
      for (const [n, g] of gaps) {
        const el = els.get(n);
        // Spelling counts in the exam, so only an exact match scores.
        const ok = open ? checkAnswer(el.value, { answers: g.answers }).result === 'right' : el.value !== '' && Number(el.value) === g.answer;
        if (ok) score++;
        el.disabled = true; el.classList.add(ok ? 'ok' : 'no');
        el.parentElement.append(icon(ok ? 'good' : 'bad'));
        if (!ok) el.parentElement.append(h('span', { class: 'fix' }, open ? g.answers[0] : g.options[g.answer]));
      }
      check.remove();
      result.replaceChildren(msg(score === gaps.size ? 'good' : score >= gaps.size * 0.6 ? 'warn' : 'bad', h('b', {}, `${score} of ${gaps.size} correct.`)),
        h('button', { class: 'primary', id: 'next', onclick: () => resolve({}) }, 'Continue'));
      document.getElementById('next').focus();
    } }, 'Check');
    show(h('h2', {}, text.title), h('div', { class: 'card index' }, para), check, result, h('button', { class: 'quiet', onclick: () => resolve({ quit: true }) }, 'Back'));
  });
}

export async function examTyped(tasks, title) {
  let ok = 0, n = 0;
  for (const task of tasks) {
    const r = await runTyped({ ...task, letters: 0 }, stopCtx({ title, step: ++n, total: tasks.length }));
    if (r.quit) return r;
    if (r.result === 'right') ok++;
  }
  return { score: ok, total: tasks.length };
}
export const examPart3 = () => wordFormationTasks(state.items, state.prog);
export const examPart4 = () => transformationTasks(state.items, state.prog);

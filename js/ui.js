// DOM helpers and the two task runners (typed answer, multiple choice).
import { state } from './state.js';
import { checkAnswer, maskedHint } from './matcher.js';

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}

const ICONS = {
  good: '<path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  warn: '<path d="M12 4l9 16H3z M12 10v4 M12 17v.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  bad: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  speak: '<path d="M4 9v6h4l5 4V5L8 9z M16 9a4 4 0 010 6 M18.5 6.5a8 8 0 010 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  lock: '<path d="M7 11V8a5 5 0 0110 0v3 M5 11h14v9H5z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
  flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  dot: '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONS[name]; return s;
}
export const msg = (kind, ...text) => h('div', { class: `msg ${kind}`, role: 'status' }, icon(kind), h('div', {}, ...text));

const app = () => document.getElementById('app');
export const show = (...nodes) => { app().replaceChildren(...nodes.filter(Boolean)); window.scrollTo(0, 0); };
export const bar = (i, n) => h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': n, 'aria-valuenow': i }, h('span', { style: `width:${n ? Math.min(100, (i / n) * 100) : 0}%` }));

export function speak(text) {
  if (!state.settings.audio || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'en-GB'; speechSynthesis.speak(u);
}

export function notice(text, extra) {
  state.practicing = false;
  show(msg('good', text), extra, h('button', { class: 'primary', onclick: () => state.nav.home() }, 'Home'));
}

export const pause = (nodes, label = 'Continue') => new Promise((res) => {
  state.practicing = true;
  show(...nodes, h('button', { class: 'primary', id: 'next', onclick: res }, label));
  document.getElementById('next').focus();
});

function stopButton(ctx, resolve, cleanup) {
  return ctx.canStop ? h('button', { class: 'quiet', onclick: () => { cleanup(); resolve({ quit: true, result: 'quit', seconds: 0 }); } }, 'Stop') : null;
}

/** Typed task. Resolves { result: 'right'|'partly'|'wrong', seconds } or { quit: true }. */
export function runTyped(task, ctx = {}) {
  state.practicing = true;
  return new Promise((resolve) => {
    const started = Date.now();
    let hints = 0, spellRetry = false, finished = false;
    const input = h('input', { type: 'text', class: 'answer', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'send', 'aria-label': 'Your answer' });
    const hintLine = h('div', { class: 'hintline', 'aria-live': 'polite' });
    const note = h('div');
    const refreshHint = () => { const n = (task.letters || 0) + hints; hintLine.textContent = n > 0 ? maskedHint(task.answers[0], n) : ''; };
    const cleanup = () => document.removeEventListener('keydown', onKey);
    const hintBtn = h('button', { class: 'quiet', onclick: () => { hints++; refreshHint(); input.focus(); } }, 'Hint');
    const idkBtn = h('button', { class: 'quiet', onclick: () => finish('wrong') }, "I don't know");
    const sendBtn = h('button', { class: 'primary', onclick: submit }, 'Check');
    const actions = h('div', { class: 'row' }, hintBtn, idkBtn, sendBtn);
    const feedback = h('div');
    const stopBtn = stopButton(ctx, resolve, cleanup);

    function submit() {
      if (finished) return;
      const c = checkAnswer(input.value, task);
      if (c.result === 'right') return finish(hints > 0 || spellRetry ? 'partly' : 'right');
      if (!input.value.trim()) return input.focus();
      if (spellRetry) return finish('wrong');
      if (c.result === 'spelling') { spellRetry = true; note.replaceChildren(msg('warn', 'Check your spelling. You get one more try.')); return input.focus(); }
      if (c.result === 'synonym') { note.replaceChildren(msg('warn', 'Good word, but we want another one.')); return input.focus(); }
      finish('wrong');
    }
    function finish(result) {
      finished = true;
      const seconds = (Date.now() - started) / 1000;
      input.disabled = true; actions.remove(); stopBtn?.remove(); note.replaceChildren();
      const nice = { right: ['good', 'Correct.'], partly: ['warn', 'Partly right (a hint or a spelling fix was needed).'], wrong: ['bad', 'Not quite.'] }[result];
      const done = (r) => { cleanup(); resolve({ result: r, seconds }); };
      const buttons = [h('button', { class: 'primary', id: 'next', onclick: () => done(result) }, 'Continue')];
      if (result === 'wrong' && task.canClaim) buttons.unshift(h('button', { onclick: () => done('partly') }, 'Mine is also correct'));
      feedback.replaceChildren(
        msg(nice[0], h('div', {}, h('b', {}, nice[1]), h('div', {}, `Answer: ${task.answers.slice(0, 3).join('  /  ')}`), task.reason ? h('div', { class: 'muted' }, task.reason) : null)),
        ...(result === 'right' && ctx.details ? [h('details', { class: 'card' }, h('summary', {}, 'Open the card'), ctx.details())] : []),
        h('div', { class: 'row' }, buttons));
      document.getElementById('next').focus();
    }
    const onKey = (e) => { if (e.isComposing) return; if (e.key === 'Enter' && finished && !e.repeat && e.target !== input && e.target.tagName !== 'SUMMARY') document.getElementById('next')?.click(); };
    document.addEventListener('keydown', onKey);
    input.addEventListener('keydown', (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); submit(); } });

    show(ctx.total ? bar(ctx.step - 1, ctx.total) : null, ctx.title ? h('h2', {}, ctx.title) : null,
      h('div', { class: 'card index' }, ...task.prompt.map((l) => h('p', { class: 'prompt' }, l)), task.text ? h('p', { class: 'sentence' }, task.text) : null, hintLine, input),
      note, actions, feedback, stopBtn);
    refreshHint();
    input.focus();
  });
}

export function runChoice(task, ctx = {}) {
  state.practicing = true;
  return new Promise((resolve) => {
    const started = Date.now();
    const fb = h('div');
    const stopBtn = stopButton(ctx, resolve, () => {});
    const btns = task.options.map((o, i) => h('button', { onclick: () => {
      btns.forEach((b) => (b.disabled = true));
      const ok = i === task.answerIndex;
      const seconds = (Date.now() - started) / 1000;
      stopBtn?.remove();
      fb.replaceChildren(
        msg(ok ? 'good' : 'bad', h('b', {}, ok ? 'Correct.' : 'Not quite.'), ` Answer: ${task.options[task.answerIndex]}. ${task.reason}`),
        h('button', { class: 'primary', id: 'next', onclick: () => resolve({ result: ok ? 'right' : 'wrong', seconds }) }, 'Continue'));
      document.getElementById('next').focus();
    } }, o));
    show(ctx.total ? bar(ctx.step - 1, ctx.total) : null, ctx.title ? h('h2', {}, ctx.title) : null,
      h('div', { class: 'card index' }, h('p', { class: 'prompt' }, 'Choose the best word.'), h('p', { class: 'sentence' }, task.text)), h('div', { class: 'card' }, btns), fb, stopBtn);
  });
}

// ---- Cards (Getting, section 2.1) ------------------------------------------------------
export function wordCard(item) {
  return h('div', { class: 'card index' },
    h('div', { class: 'cardhead' },
      h('div', { class: 'headrow' },
        h('div', { class: 'headword' }, item.headword),
        h('button', { class: 'quiet iconbtn', 'aria-label': 'Play pronunciation', onclick: () => speak(item.headword) }, icon('speak'))),
      h('p', { class: 'pos' }, [item.pos, item.register, item.level].filter(Boolean).join(', '))),
    h('div', { class: 'lines' },
      h('p', { class: 'prompt' }, item.definition),
      h('p', {}, h('b', {}, 'German: '), item.german.join(', ')),
      h('ul', { class: 'clean ex' }, item.examples.map((e) => h('li', {}, e))),
      item.collocations.length ? h('p', {}, h('b', {}, 'Collocations: '), item.collocations.join(', ')) : null,
      item.family.length ? h('p', {}, h('b', {}, 'Family: '), item.family.map((f) => `${f.form} (${f.pos})`).join(', ')) : null));
}
export function grammarCard(t) {
  return h('div', { class: 'card index' },
    h('div', { class: 'cardhead' }, h('div', { class: 'headword' }, t.title)),
    h('div', { class: 'lines' }, h('p', { class: 'prompt' }, t.rule), h('p', { class: 'muted' }, t.german),
      h('ul', { class: 'clean ex' }, t.examples.map((e) => h('li', {}, e)))));
}

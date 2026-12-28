// Cue card screens. Practice only: nothing here changes credits, gaps or the schedule.
import { state, today } from './state.js';
import { h, show, msg, bar, icon, speak } from './ui.js';
import { DECKS, DIRECTIONS, ROUND_SIZES, deckItems, startRound, currentId, roundDone, rate, cardFaces } from './cuecards.js';

const choice = { deck: 'all', direction: 'de-en', size: 20 }; // remembered until the app is closed

const sizeLabel = (n) => (n ? `${n} cards` : 'Whole deck');

/** Resolves when the learner leaves cue cards. */
export function cueCards() {
  return new Promise((leave) => setup(leave));
}

function setup(leave) {
  state.practicing = false;
  const t = today();
  const counts = Object.fromEntries(DECKS.map((d) => [d.id, deckItems(state.items, state.prog, d.id, t).length]));
  const available = counts[choice.deck];
  const pick = (key, value) => () => { choice[key] = value; setup(leave); };
  const seg = (list, key, label) => h('div', { class: 'seg', role: 'group', 'aria-label': label },
    list.map((o) => {
      const id = o.id ?? o, text = o.label ?? sizeLabel(o);
      const extra = key === 'deck' ? ` (${counts[id]})` : '';
      return h('button', { 'aria-pressed': String(choice[key] === id), onclick: pick(key, id) }, text + extra);
    }));
  const round = Math.min(available, choice.size || available);

  show(
    h('h1', {}, 'Cue cards'),
    h('p', { class: 'muted' }, 'Flip through the words and phrases you have met. This does not change your review schedule.'),
    h('div', { class: 'card' }, h('h2', {}, 'Which cards'), seg(DECKS, 'deck', 'Which cards')),
    h('div', { class: 'card' }, h('h2', {}, 'Which way round'), seg(DIRECTIONS, 'direction', 'Which way round')),
    h('div', { class: 'card' }, h('h2', {}, 'Round length'), seg(ROUND_SIZES, 'size', 'Round length')),
    available ? null : msg('warn', 'No cards in this deck yet. Pick another deck, or introduce new items first.'),
    h('button', { class: 'primary', disabled: !available, onclick: () => play(leave) }, available ? `Start with ${round} card${round === 1 ? '' : 's'}` : 'Start'),
    h('button', { class: 'quiet', onclick: () => leave({}) }, 'Back'));
}

function play(leave) {
  state.practicing = true;
  const list = deckItems(state.items, state.prog, choice.deck, today());
  let round = startRound(list, choice.size);
  const finishRound = () => { state.practicing = false; summary(leave, round); };

  const onKey = (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowLeft') document.getElementById('again')?.click();
    if (e.key === 'ArrowRight') document.getElementById('known')?.click();
  };
  const leaveRound = () => { document.removeEventListener('keydown', onKey); };
  document.addEventListener('keydown', onKey);

  const next = (revealed) => {
    if (roundDone(round)) { leaveRound(); return finishRound(); }
    const item = state.itemMap.get(currentId(round));
    const faces = cardFaces(item, choice.direction);
    const left = round.queue.length;
    const head = h('div', { class: 'cuehead' },
      h('span', { class: 'muted' }, `${round.total - round.known} of ${round.total} left`),
      h('button', { class: 'quiet', onclick: () => { leaveRound(); finishRound(); } }, 'Finish round'));

    if (!revealed) {
      if (faces.front.speak) speak(item.headword);
      const flip = () => { next(true); };
      const card = h('div', { class: 'card index cue', role: 'button', tabindex: '-1', onclick: flip },
        h('p', { class: 'cue-main' }, faces.front.main),
        faces.front.note ? h('p', { class: 'cue-note' }, faces.front.note) : null);
      show(bar(round.known, round.total), head, card,
        h('button', { class: 'primary', id: 'reveal', onclick: flip }, 'Show answer'));
      document.getElementById('reveal').focus();
      return;
    }

    if (faces.speakOnReveal) speak(item.headword);
    const lines = faces.details.map((d) => d.kind === 'example'
      ? h('p', { class: 'ex' }, d.text)
      : h('p', {}, h('b', {}, `${d.label}: `), d.text));
    const card = h('div', { class: 'card index cue back flip' },
      h('div', { class: 'cardhead' },
        h('p', { class: 'cue-front muted' }, faces.front.main),
        h('div', { class: 'headrow' }, h('div', { class: 'headword' }, faces.answer),
          h('button', { class: 'quiet iconbtn', 'aria-label': 'Play pronunciation', onclick: () => speak(item.headword) }, icon('speak')))),
      h('div', { class: 'lines' }, lines));
    show(bar(round.known, round.total), head, card,
      h('div', { class: 'row' },
        h('button', { id: 'again', onclick: () => { round = rate(round, 'again'); next(false); } }, 'Again'),
        h('button', { class: 'primary', id: 'known', onclick: () => { round = rate(round, 'known'); next(false); } }, 'Got it')),
      h('p', { class: 'muted small' }, `Again brings the card back in a few cards. ${left} card${left === 1 ? '' : 's'} in the queue.`));
    document.getElementById('known').focus();
  };
  next(false);
}

function summary(leave, round) {
  const again = round.againIds.map((id) => state.itemMap.get(id)).filter(Boolean);
  show(
    h('h1', {}, 'Round finished'),
    msg('good', `${round.known} of ${round.total} cards known${round.again ? `, ${round.again} flipped back for another look` : ''}.`),
    again.length ? h('div', { class: 'card' }, h('h2', {}, 'Cards that needed another look'),
      h('ul', { class: 'clean' }, again.map((it) => h('li', {}, h('b', {}, it.headword), `: ${it.german.join(', ')}`)))) : null,
    h('button', { class: 'primary', onclick: () => play(leave) }, 'Another round'),
    h('button', { onclick: () => setup(leave) }, 'Change cards'),
    h('button', { class: 'quiet', onclick: () => leave({}) }, 'Back'));
}

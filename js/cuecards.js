// Cue cards: free flip-through practice over items the learner has already met.
// Nothing here touches progress, credits or the schedule; this module only picks and orders cards.
import { isDue } from './scheduler.js';

export const DECKS = [
  { id: 'all', label: 'All introduced' },
  { id: 'due', label: 'Due now' },
  { id: 'learning', label: 'Not mastered yet' },
  { id: 'mastered', label: 'Mastered' },
  { id: 'today', label: 'Introduced today' },
];
export const DIRECTIONS = [
  { id: 'de-en', label: 'German to English' },
  { id: 'en-de', label: 'English to German' },
  { id: 'def-en', label: 'Definition to word' },
];
export const ROUND_SIZES = [10, 20, 0]; // 0 means the whole deck
export const AGAIN_GAP = 4; // an "again" card comes back after this many other cards

/** Words and phrases (never grammar topics) that were introduced, filtered by deck. */
export function deckItems(items, progMap, deck, today) {
  return items.filter((it) => {
    if (it.kind === 'grammar') return false;
    const p = progMap.get(it.id);
    if (!p || !p.introducedOn) return false;
    switch (deck) {
      case 'due': return isDue(p, today);
      case 'learning': return !p.mastered;
      case 'mastered': return !!p.mastered;
      case 'today': return p.introducedOn === today;
      default: return true;
    }
  });
}

export function shuffle(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** A round: a shuffled queue of ids, cut to `size` cards (0 = all). */
export function startRound(list, size, rng = Math.random) {
  const ids = shuffle(list.map((i) => i.id), rng);
  const queue = size > 0 ? ids.slice(0, size) : ids;
  return { queue, total: queue.length, known: 0, again: 0, againIds: [] };
}

export const currentId = (r) => r.queue[0] ?? null;
export const roundDone = (r) => r.queue.length === 0;

/** Rate the current card. "known" removes it; "again" brings it back a few cards later. */
export function rate(r, verdict) {
  if (!r.queue.length) return r;
  const [id, ...rest] = r.queue;
  if (verdict === 'known') return { ...r, queue: rest, known: r.known + 1 };
  const at = Math.min(rest.length, AGAIN_GAP);
  const queue = [...rest.slice(0, at), id, ...rest.slice(at)];
  return { ...r, queue, again: r.again + 1, againIds: r.againIds.includes(id) ? r.againIds : [...r.againIds, id] };
}

/** What the front shows and what the back reveals, for one direction. */
export function cardFaces(item, direction) {
  const german = item.german.join(', ');
  const kindNote = [item.pos, item.register].filter(Boolean).join(', ');
  let front, answer;
  if (direction === 'en-de') { front = { main: item.headword, note: kindNote, speak: true }; answer = german; }
  else if (direction === 'def-en') { front = { main: item.definition, note: kindNote }; answer = item.headword; }
  else { front = { main: german, note: kindNote }; answer = item.headword; }

  const details = [];
  if (direction !== 'def-en') details.push({ kind: 'text', label: 'Meaning', text: item.definition });
  if (direction === 'def-en') details.push({ kind: 'text', label: 'German', text: german });
  if (direction === 'de-en') details.push({ kind: 'text', label: 'Level', text: [item.pos, item.register, item.level].filter(Boolean).join(', ') });
  if (item.examples?.length) details.push({ kind: 'example', text: item.examples[0] });
  if (item.collocations?.length) details.push({ kind: 'text', label: 'Collocations', text: item.collocations.join(', ') });
  return { front, answer, speakOnReveal: direction !== 'en-de', details };
}

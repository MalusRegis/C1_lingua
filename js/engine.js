// Gathers what is due and available today. Shared by the app and the simulation, so both behave the same.
import { dueQueue, dueGrammar } from './planner.js';
import { dueSpotChecks } from './spot.js';
import { allowedIds } from './path.js';
import { allowNewItems, nextGrammarTopic, explainQueue } from './exercises.js';

export function gatherDay({ items, prog, today, settings, spot, units }) {
  const spotDue = dueSpotChecks(spot, today, prog);
  const reviews = dueQueue(items, prog, today, spotDue);
  const gDue = dueGrammar(items, prog, today);
  const topic = nextGrammarTopic(items, prog, today);
  const introducedTopics = items.filter((i) => i.kind === 'grammar' && (prog.get(i.id) || {}).introducedOn && (prog.get(i.id) || {}).introducedOn !== today).length;
  const allowNew = allowNewItems(today, settings);
  const unintroduced = allowNew ? items.filter((i) => i.kind !== 'grammar' && !(prog.get(i.id) || {}).introducedOn).length : 0;
  const explain = explainQueue([...prog.values()], today).filter((p) => p.lastExplained !== today);
  return {
    reviews, gDue, topic, explain,
    allowed: allowedIds(units, prog),
    counts: {
      review: reviews.length,
      grammarDue: gDue.length,
      grammarPractice: introducedTopics * 2,
      newAvailable: unintroduced,
      newTopic: !!topic,
      explain: explain.length,
    },
  };
}

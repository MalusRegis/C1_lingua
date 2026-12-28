// Editable rule numbers (sections 2.5 and 2.6 are settings). Pure: parsing, validation and applying.
import { DEFAULT_SETTINGS } from './config.js';

const BLOCK_LABEL = { review: 'review', new: 'new items', grammar: 'grammar', explaining: 'explaining' };
const planFields = () => ['10', '20'].flatMap((m) => Object.keys(BLOCK_LABEL).map((b) => (
  { path: ['plans', m, b], label: `${m}-minute plan: ${BLOCK_LABEL[b]} (minutes)`, min: 0, max: 30, int: true, group: 'Daily session' })));
const secFields = () => Object.keys(BLOCK_LABEL).map((b) => (
  { path: ['startSeconds', b], label: `Start time per ${b === 'new' ? 'new item' : b === 'explaining' ? 'explaining task' : b === 'review' ? 'review' : 'grammar exercise'} (seconds)`, min: 3, max: 300, int: true, group: 'Daily session' }));

export const FIELDS = [
  { path: ['goalMinutes'], label: 'Daily goal (minutes)', min: 5, max: 240, int: true, group: 'Goal' },
  { path: ['dayStartHour'], label: 'A new day starts at (hour, 0 to 12)', min: 0, max: 12, int: true, group: 'Goal' },
  { path: ['gaps'], label: 'Review gaps in days (comma separated; the last repeats)', type: 'gaps', group: 'Reviews' },
  { path: ['masteryCredits'], label: 'Credits to master an item', min: 1, max: 20, int: true, group: 'Reviews' },
  { path: ['firstTryCredits'], label: 'Credits for knowing a new item at first sight', min: 0, max: 20, int: true, group: 'Reviews' },
  { path: ['spotCheckRate'], label: 'Spot checks per month (% of mastered items)', min: 0, max: 100, pct: true, group: 'Reviews' },
  { path: ['spotCheckRestartCredits'], label: 'Credits kept after a failed spot check', min: 0, max: 19, int: true, group: 'Reviews' },
  { path: ['stubbornAfter'], label: 'Stubborn after this many scheduled reviews', min: 5, max: 200, int: true, group: 'Reviews' },
  { path: ['stubbornRestDays'], label: 'Rest days for a stubborn item', min: 0, max: 60, int: true, group: 'Reviews' },
  { path: ['examBufferDays'], label: 'Never schedule later than this many days before the exam', min: 0, max: 30, int: true, group: 'Exam' },
  { path: ['noNewItemsLastDays'], label: 'No new items in the last days before the exam', min: 0, max: 60, int: true, group: 'Exam' },
  { path: ['overdueFactor'], label: 'Pause new items when reviews due exceed this multiple of the review block', min: 1, max: 5, group: 'Daily session' },
  ...planFields(), ...secFields(),
];

export const getPath = (obj, path) => path.reduce((o, k) => (o == null ? o : o[k]), obj);
export function setPath(obj, path, value) {
  const out = structuredClone(obj);
  let o = out;
  path.slice(0, -1).forEach((k) => { o[k] = o[k] ?? {}; o = o[k]; });
  o[path[path.length - 1]] = value;
  return out;
}

/** Value shown in the form. */
export function formatValue(field, settings) {
  const v = getPath(settings, field.path);
  if (field.type === 'gaps') return v.join(', ');
  if (field.pct) return String(Math.round(v * 1000) / 10);
  return String(v);
}

/** Text from the form to a stored value. Returns { ok, value } or { ok: false, error }. */
export function parseField(field, text) {
  const t = String(text).trim();
  if (field.type === 'gaps') {
    const parts = t.split(/[,\s]+/).filter(Boolean).map(Number);
    if (!parts.length || parts.some((n) => !Number.isInteger(n) || n < 1)) return { ok: false, error: 'whole numbers of days, 1 or more' };
    if (parts.some((n, i) => i && n < parts[i - 1])) return { ok: false, error: 'gaps must not get shorter' };
    return { ok: true, value: parts };
  }
  if (t === '' || Number.isNaN(Number(t))) return { ok: false, error: 'enter a number' };
  let n = Number(t);
  if (field.int && !Number.isInteger(n)) return { ok: false, error: 'a whole number' };
  if (n < field.min || n > field.max) return { ok: false, error: `between ${field.min} and ${field.max}` };
  if (field.pct) n = n / 100;
  return { ok: true, value: n };
}

/** Cross-field rules on a complete settings object. Returns [{ label, error }]. */
export function crossCheck(s) {
  const out = [];
  if (s.firstTryCredits > s.masteryCredits) out.push({ label: 'Credits for knowing a new item', error: 'cannot be more than the credits to master' });
  if (s.spotCheckRestartCredits >= s.masteryCredits) out.push({ label: 'Credits kept after a failed spot check', error: 'must be less than the credits to master, so a recall is still needed' });
  for (const b of Object.keys(BLOCK_LABEL)) {
    if (s.plans['20'][b] < s.plans['10'][b]) out.push({ label: `Plans: ${BLOCK_LABEL[b]}`, error: 'the 20-minute plan must have at least as many minutes as the 10-minute plan' });
  }
  return out;
}

/**
 * values: { 'plans.10.review': '6', ... } keyed by path.join('.'). Returns { settings, errors }.
 * Nothing is applied when there is any error.
 */
export function applyForm(current, values) {
  const errors = [];
  let next = structuredClone(current);
  for (const f of FIELDS) {
    const key = f.path.join('.');
    if (!(key in values)) continue;
    const r = parseField(f, values[key]);
    if (!r.ok) errors.push({ label: f.label, error: r.error }); else next = setPath(next, f.path, r.value);
  }
  if (!errors.length) errors.push(...crossCheck(next));
  return errors.length ? { settings: current, errors } : { settings: next, errors: [] };
}

/** Top-level keys that changed, with their new values (nested objects are replaced whole). */
export function changedKeys(before, after) {
  const out = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out[k] = after[k];
  }
  return out;
}

export const defaultsFor = () => structuredClone(DEFAULT_SETTINGS);

// Shared app state. The UI modules import this instead of passing values around.
import { DEFAULT_SETTINGS } from './config.js';
import { dayKey } from './dayclock.js';
import { newProgress } from './scheduler.js';
import { buildUnits } from './path.js';
import { ActivityClock } from './streak.js';
import { updateAvg } from './planner.js';

export const DEFAULTS = { ...DEFAULT_SETTINGS, dayOffset: 0, textUnlock: 1 };

export const state = {
  store: null, settings: null, items: [], itemMap: new Map(), prog: new Map(), batchRank: new Map(),
  texts: [], units: [], avg: { ...DEFAULTS.startSeconds }, active: {}, spot: undefined,
  practicing: false, nav: {}, introducedThisSession: [],
  meta: {}, screen: '', shownDay: '', installPrompt: null,
};
const clock = new ActivityClock();

export const today = () => dayKey(new Date(Date.now() + (state.settings.dayOffset || 0) * 86400000), state.settings.dayStartHour);
export const getProg = (id) => state.prog.get(id) || newProgress(id);

export async function save(p) { state.prog.set(p.id, p); await state.store.putProgress(p); }

export async function reload() {
  const s = state.store;
  state.settings = await s.getSettings(DEFAULTS);
  const imports = (await s.getMeta('imports')) || [];
  state.batchRank = new Map();
  for (const im of imports) { const b = im.batch_id.replace(/-fix$/, ''); if (!state.batchRank.has(b)) state.batchRank.set(b, state.batchRank.size); }
  state.items = await s.allItems();
  state.items.sort((a, b) => (state.batchRank.get(a.batch_id) ?? 1e9) - (state.batchRank.get(b.batch_id) ?? 1e9) || (a.order ?? 0) - (b.order ?? 0));
  state.itemMap = new Map(state.items.map((i) => [i.id, i]));
  state.prog = new Map((await s.allProgress()).map((p) => [p.id, p]));
  state.texts = await s.a.getAll('texts');
  state.units = buildUnits(state.items, state.batchRank);
  state.avg = { ...state.settings.startSeconds, ...((await s.getMeta('avg')) || {}) };
  state.active = (await s.getMeta('active')) || {};
  state.spot = await s.getMeta('spot');
  state.meta = { lastBackup: await s.getMeta('lastBackup'), firstRun: await s.getMeta('firstRun'), firstRunDone: await s.getMeta('firstRunDone') };
}

// ---- Active practice time (streak) -----------------------------------------------------
let saveTimer = null;
export function flushActive() {
  clearTimeout(saveTimer); saveTimer = null;
  return state.store ? state.store.setMeta('active', state.active) : null;
}
export function touch() {
  if (!state.practicing) { clock.reset(); return; }
  const add = clock.touch(Date.now());
  if (add > 0) {
    const t = today();
    state.active[t] = (state.active[t] || 0) + add;
    if (!saveTimer) saveTimer = setTimeout(flushActive, 3000);
  }
}
export const activeToday = () => state.active[today()] || 0;

export async function recordTime(kind, seconds) {
  state.avg = updateAvg(state.avg, kind, seconds);
  await state.store.setMeta('avg', state.avg);
}
export const saveSpot = (spot) => { state.spot = spot; return state.store.setMeta('spot', spot); };

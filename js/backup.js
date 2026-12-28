// Back up and restore one JSON file: progress, settings, own answers, imported content (brief, Prompt 1).
import { STORES } from './store.js';

export const BACKUP_FORMAT = 'c1path-backup';
const EXCLUDED_SETTINGS = new Set(['dayOffset']); // the testing time travel is never saved

export async function createBackup(store, now = new Date()) {
  await store.setMeta('lastBackup', now.toISOString());
  const out = { format: BACKUP_FORMAT, schema: 1, createdAt: now.toISOString() };
  for (const s of STORES) out[s] = await store.a.getAll(s);
  out.settings = out.settings.filter((r) => !EXCLUDED_SETTINGS.has(r.key));
  return out;
}

const KEYS = { items: 'id', texts: 'batch_id', progress: 'id', settings: 'key', meta: 'key', answers: 'id', log: 'id' };

/** Returns [{ store, index, message }]. Empty means the file can be restored. */
export function validateBackup(json) {
  const errors = [];
  const err = (store, index, message) => errors.push({ store, index, message });
  if (!json || typeof json !== 'object') return [{ store: '(file)', index: '-', message: 'not a JSON object' }];
  if (json.format !== BACKUP_FORMAT) err('(file)', '-', `not a C1 Path backup (format must be "${BACKUP_FORMAT}")`);
  if (json.schema !== 1) err('(file)', '-', 'unsupported schema, expected 1');
  for (const s of STORES) {
    if (!Array.isArray(json[s])) { err(s, '-', 'missing or not an array'); continue; }
    json[s].forEach((row, i) => {
      if (!row || typeof row !== 'object') return err(s, i, 'not an object');
      const k = row[KEYS[s]];
      if (typeof k !== 'string' || !k) err(s, i, `missing "${KEYS[s]}"`);
    });
  }
  if (Array.isArray(json.progress)) {
    json.progress.forEach((p, i) => {
      if (p && typeof p === 'object') {
        if (p.due != null && !/^\d{4}-\d{2}-\d{2}$/.test(p.due)) err('progress', i, `bad due date "${p.due}"`);
        if (!Array.isArray(p.creditDays)) err('progress', i, 'creditDays must be an array');
      }
    });
  }
  return errors;
}

/** Replaces everything in the app with the file. Validate first. */
export async function restoreBackup(store, json) {
  for (const s of STORES) await store.a.clear(s);
  for (const s of STORES) await store.a.putMany(s, json[s]);
}

/** Reminder after 14 days without a backup. Counts from the first start if there never was one. */
export function backupStatus(lastBackup, firstRun, now = new Date(), days = 14) {
  const ref = lastBackup || firstRun;
  if (!ref) return { due: false, daysSince: null, never: !lastBackup };
  const since = Math.floor((now.getTime() - new Date(ref).getTime()) / 86400000);
  return { due: since >= days, daysSince: since, never: !lastBackup };
}

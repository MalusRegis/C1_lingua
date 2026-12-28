// Content sync: manifest first from the network, so new batches appear; unchanged files are skipped.
import { importBatch } from './importer.js';
import { validateManifest } from './validate.js';
import { hashString } from './scheduler.js';

/**
 * fetchText(url) returns the file text or throws (offline, 404).
 * Returns { offline, changed, errors, imported: [names] }.
 */
export async function syncBundled(store, fetchText, base = 'data/') {
  let manifest;
  try { manifest = JSON.parse(await fetchText(`${base}manifest.json`)); }
  catch (e) { return { offline: true, changed: false, errors: [], imported: [], reason: e.message }; }
  const bad = validateManifest(manifest);
  if (bad.length) return { offline: false, changed: false, errors: bad, imported: [] };

  const seen = (await store.getMeta('bundled')) || {};
  const next = { ...seen };
  const errors = [], imported = [];
  for (const name of manifest.files) {
    let text;
    try { text = await fetchText(`${base}${name}`); }
    catch (e) { errors.push({ file: name, item: '-', field: '(file)', message: `cannot load: ${e.message}` }); continue; }
    const hash = hashString(text);
    if (seen[name] === hash) continue;
    let json;
    try { json = JSON.parse(text); }
    catch (e) { errors.push({ file: name, item: '-', field: '(file)', message: `not valid JSON: ${e.message}` }); continue; }
    const r = await importBatch(store, json, name);
    if (r.ok) { next[name] = hash; imported.push(name); } else errors.push(...r.errors);
  }
  if (imported.length) await store.setMeta('bundled', next);
  return { offline: false, changed: imported.length > 0, errors, imported };
}

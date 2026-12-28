// Content import: validate, then merge into the store.
// Rules (section 4): a later item with the same id replaces the earlier one and keeps its
// progress (progress lives in its own store, keyed by id). A "-fix" batch replaces items by
// id and, if it contains one, the text of the batch it fixes.
import { validateBatch, validateManifest } from './validate.js';

export async function importBatch(store, json, file = 'import') {
  const errors = validateBatch(json, file);
  if (errors.length) return { ok: false, errors, added: 0, replaced: 0 };

  const isFix = json.batch_id.endsWith('-fix');
  const targetBatch = isFix ? json.batch_id.slice(0, -4) : json.batch_id;
  const existing = new Map((await store.allItems()).map((i) => [i.id, i]));
  let added = 0, replaced = 0;
  const rows = [];
  json.items.forEach((it, order) => {
    const prev = existing.get(it.id);
    prev ? replaced++ : added++;
    rows.push({
      ...it,
      kind: json.kind,
      batch_id: prev ? prev.batch_id : targetBatch,
      order: prev ? prev.order : order,
    });
  });
  await store.a.putMany('items', rows);

  if (json.text) {
    await store.a.put('texts', { ...json.text, batch_id: targetBatch, kind: json.kind });
  }
  const imports = (await store.getMeta('imports')) || [];
  imports.push({ file, batch_id: json.batch_id, at: new Date().toISOString(), added, replaced });
  await store.setMeta('imports', imports);
  return { ok: true, errors: [], added, replaced };
}

/** Import many files in manifest order. fetchJson(name) returns parsed JSON or throws. */
export async function importManifest(store, manifest, fetchJson) {
  const errors = validateManifest(manifest);
  if (errors.length) return { ok: false, errors, files: [] };
  const report = [];
  const all = [];
  for (const name of manifest.files) {
    let json;
    try { json = await fetchJson(name); }
    catch (e) { all.push({ file: name, item: '-', field: '(file)', message: `cannot load: ${e.message}` }); continue; }
    const r = await importBatch(store, json, name);
    report.push({ file: name, ...r });
    all.push(...r.errors);
  }
  return { ok: all.length === 0, errors: all, files: report };
}

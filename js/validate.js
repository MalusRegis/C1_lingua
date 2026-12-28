// Validation of content files (section 4). Every problem names file, item and field.

const KINDS = ['words', 'phrases', 'grammar'];
const LEVELS = ['C1', 'C2'];
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isStrArr = (v, min = 0) => Array.isArray(v) && v.length >= min && v.every(isStr);

export function validateBatch(json, file) {
  const errors = [];
  const err = (item, field, msg) => errors.push({ file, item: item ?? '-', field, message: msg });
  if (!json || typeof json !== 'object') { err(null, '(root)', 'not a JSON object'); return errors; }
  if (json.schema !== 1) err(null, 'schema', 'must be 1');
  if (!isStr(json.batch_id)) err(null, 'batch_id', 'missing');
  if (!KINDS.includes(json.kind)) err(null, 'kind', `must be one of ${KINDS.join(', ')}`);
  if (!Array.isArray(json.items)) { err(null, 'items', 'must be an array'); return errors; }
  const isFix = isStr(json.batch_id) && json.batch_id.endsWith('-fix');
  if (json.items.length === 0 && !json.text) err(null, 'items', 'empty batch');

  const seen = new Set();
  json.items.forEach((it, idx) => {
    const id = it && it.id ? it.id : `#${idx + 1}`;
    if (!it || typeof it !== 'object') { err(id, '(item)', 'not an object'); return; }
    if (!isStr(it.id)) err(id, 'id', 'missing');
    else if (seen.has(it.id)) err(id, 'id', 'duplicate id in this file');
    else seen.add(it.id);
    if (!LEVELS.includes(it.level)) err(id, 'level', 'must be C1 or C2');
    if (json.kind === 'grammar') validateGrammar(it, id, err);
    else validateWord(it, id, err, json.kind);
  });

  if (json.text != null) validateText(json.text, json.kind, err);
  else if (!isFix) err(null, 'text', 'missing exam text');
  return errors;
}

function validateWord(it, id, err, kind) {
  if (!isStr(it.headword)) err(id, 'headword', 'missing');
  if (!isStrArr(it.variants)) err(id, 'variants', 'must be an array of text');
  if (!isStr(it.pos)) err(id, 'pos', 'missing');
  if (!isStr(it.register)) err(id, 'register', 'missing');
  if (!isStr(it.definition)) err(id, 'definition', 'missing');
  else if (isStr(it.headword) && new RegExp(`\\b${escapeRe(it.headword)}\\b`, 'i').test(it.definition)) {
    err(id, 'definition', 'uses the headword');
  }
  if (!isStrArr(it.german, 1)) err(id, 'german', 'needs 1 to 3 translations');
  else if (it.german.length > 3) err(id, 'german', 'more than 3 translations');
  if (!isStrArr(it.examples, 2)) err(id, 'examples', 'needs at least 2 sentences');
  checkGap(it.gap, id, 'gap', err, true);
  if (it.choice != null) {
    const c = it.choice;
    if (!isStr(c.text) || !c.text.includes('_____')) err(id, 'choice.text', 'needs a sentence with _____');
    if (!isStrArr(c.options) || c.options.length !== 4) err(id, 'choice.options', 'needs exactly 4 options');
    else if (new Set(c.options.map((o) => o.toLowerCase())).size !== 4) err(id, 'choice.options', 'duplicate options');
    if (!Number.isInteger(c.answer) || c.answer < 0 || c.answer > 3) err(id, 'choice.answer', 'must be an index 0 to 3');
    if (!isStr(c.why)) err(id, 'choice.why', 'missing');
  }
  if (!isStrArr(it.collocations)) err(id, 'collocations', 'must be an array of strings');
  if (!Array.isArray(it.family)) err(id, 'family', 'must be an array');
  else it.family.forEach((f, i) => {
    if (!isStr(f.form)) err(id, `family[${i}].form`, 'missing');
    if (!isStr(f.pos)) err(id, `family[${i}].pos`, 'missing');
    checkGap(f, id, `family[${i}]`, err, false);
  });
  if (!isStrArr(it.synonyms)) err(id, 'synonyms', 'must be an array of strings');
  if (it.sense_group !== null && !isStr(it.sense_group)) err(id, 'sense_group', 'string or null');
  if (!isStr(it.explain_model)) err(id, 'explain_model', 'missing');
  if (!Array.isArray(it.source_words)) err(id, 'source_words', 'must be an array');
  else if (kind === 'words' && it.source_words.length === 0) err(id, 'source_words', 'empty for a word item');
}

function checkGap(g, id, field, err, requireObj) {
  if (!g || typeof g !== 'object') { if (requireObj) err(id, field, 'missing'); return; }
  if (!isStr(g.text) || !g.text.includes('_____')) err(id, `${field}.text`, 'needs a sentence with _____');
  if (!isStrArr(g.answers, 1)) err(id, `${field}.answers`, 'needs at least one answer');
}

function validateGrammar(it, id, err) {
  if (!isStr(it.title)) err(id, 'title', 'missing');
  if (!isStr(it.rule)) err(id, 'rule', 'missing');
  if (!isStr(it.german)) err(id, 'german', 'missing');
  if (!isStrArr(it.examples, 1)) err(id, 'examples', 'needs at least 1');
  if (!isStr(it.explain_prompt)) err(id, 'explain_prompt', 'missing');
  if (!isStr(it.explain_model)) err(id, 'explain_model', 'missing');
  if (!Array.isArray(it.exercises) || it.exercises.length === 0) { err(id, 'exercises', 'missing'); return; }
  const counts = { gap: 0, correct: 0, transform: 0 };
  it.exercises.forEach((ex, i) => {
    const f = `exercises[${i}]`;
    if (!ex || !(ex.type in counts)) { err(id, `${f}.type`, 'must be gap, correct or transform'); return; }
    counts[ex.type]++;
    if (!isStr(ex.text)) err(id, `${f}.text`, 'missing');
    else if (ex.type !== 'correct' && !ex.text.includes('_____')) err(id, `${f}.text`, 'needs _____');
    if (!isStrArr(ex.answers, 1)) err(id, `${f}.answers`, 'needs at least one answer');
    if (ex.type === 'transform') {
      if (!isStr(ex.original)) err(id, `${f}.original`, 'missing');
      if (!isStr(ex.keyword)) err(id, `${f}.keyword`, 'missing');
    }
  });
  // The real batches have 4 of each; warn through a hard error only for a clearly broken mix.
  for (const k of Object.keys(counts)) if (counts[k] === 0) err(id, 'exercises', `no "${k}" exercise`);
}

function validateText(t, kind, err) {
  const want = kind === 'grammar' ? 'open_cloze' : 'choice_cloze';
  if (t.type !== want) err(null, 'text.type', `must be ${want} for kind ${kind}`);
  if (!isStr(t.title)) err(null, 'text.title', 'missing');
  if (!isStr(t.body)) { err(null, 'text.body', 'missing'); return; }
  if (!Array.isArray(t.gaps)) { err(null, 'text.gaps', 'must be an array'); return; }
  const inBody = [...t.body.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
  t.gaps.forEach((g, i) => {
    const f = `text.gaps[${i}]`;
    if (!inBody.includes(g.n)) err(null, `${f}.n`, `gap [${g.n}] not found in the body`);
    if (want === 'choice_cloze') {
      if (!isStrArr(g.options) || g.options.length !== 4) err(null, `${f}.options`, 'needs exactly 4 options');
      if (!Number.isInteger(g.answer) || g.answer < 0 || g.answer > 3) err(null, `${f}.answer`, 'must be an index 0 to 3');
    } else if (!isStrArr(g.answers, 1)) err(null, `${f}.answers`, 'needs at least one answer');
  });
  for (const n of inBody) if (!t.gaps.some((g) => g.n === n)) err(null, 'text.gaps', `body has [${n}] but no gap entry`);
  if (t.gaps.length !== 8) err(null, 'text.gaps', `expected 8 gaps, found ${t.gaps.length}`);
}

export function validateManifest(json) {
  const errors = [];
  if (!json || json.schema !== 1) errors.push({ file: 'manifest.json', item: '-', field: 'schema', message: 'must be 1' });
  if (!json || !isStrArr(json.files)) errors.push({ file: 'manifest.json', item: '-', field: 'files', message: 'must be an array of file names' });
  return errors;
}

export const formatError = (e) => `${e.file} / ${e.item} / ${e.field}: ${e.message}`;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Answer checking (section 2.8). Pure functions.
//
// Outcomes of checkAnswer:
//   right     matches a listed answer (after normalising)
//   spelling  one letter off in a word of 5+ letters -> "Check your spelling", one retry, partly right at best
//   synonym   a listed synonym -> "Good word, but we want another one", retry without penalty
//   wrong     anything else

const FULL = [
  [/\bcan't\b/g, 'cannot'], [/\bcan not\b/g, 'cannot'],
  [/\bwon't\b/g, 'will not'], [/\bshan't\b/g, 'shall not'], [/\blet's\b/g, 'let us'],
  [/n't\b/g, ' not'], [/'ll\b/g, ' will'], [/'ve\b/g, ' have'], [/'re\b/g, ' are'], [/'m\b/g, ' am'],
];

/** Lower-case, unify apostrophes, drop final and inner (, ; :) punctuation, collapse spaces. */
export function normalize(s) {
  let t = String(s).toLowerCase().normalize('NFC');
  t = t.replace(/[‘’ʼ`´]/g, "'");
  t = t.replace(/[,;:]/g, ' ');
  t = t.replace(/[\s.!?"“”]+$/g, '').replace(/^[\s"“”]+/g, '');
  return t.replace(/\s+/g, ' ').trim();
}

/** All reasonable readings of a string: contractions expanded; 'd and 's are ambiguous. */
export function variants(s) {
  let base = normalize(s);
  for (const [re, rep] of FULL) base = base.replace(re, rep);
  base = base.replace(/\s+/g, ' ').trim();
  let list = [base];
  const expand = (re, reps) => {
    const out = new Set();
    for (const v of list) {
      if (!re.test(v)) { out.add(v); continue; }
      for (const r of reps) out.add(v.replace(re, (m, w) => w + r));
      out.add(v); // keep the original (possessive 's, for instance)
    }
    list = [...out].slice(0, 64);
  };
  expand(/\b(\w+)'d\b/g, [' would', ' had']);
  expand(/\b(\w+)'s\b/g, [' is', ' has']);
  return list;
}

/** Edit distance with adjacent transposition counted as one edit. */
export function distance(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[m][n];
}

// A single-letter slip counts as spelling only inside one word of 5 or more letters,
// so "he walk" for "he walks" or "has" for "have" stays wrong (that is grammar, not spelling).
function isSpellingSlip(input, target) {
  const a = input.split(' '), b = target.split(' ');
  if (a.length !== b.length) return false;
  let diffs = 0, ok = false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    diffs++;
    ok = b[i].length >= 5 && distance(a[i], b[i]) === 1;
  }
  return diffs === 1 && ok;
}

export function checkAnswer(input, { answers = [], synonyms = [] } = {}) {
  const inVars = variants(input);
  if (!normalize(input)) return { result: 'wrong' };
  const answerVars = answers.flatMap((x) => variants(x));
  if (inVars.some((v) => answerVars.includes(v))) return { result: 'right' };
  for (const v of inVars) for (const t of answerVars) if (isSpellingSlip(v, t)) return { result: 'spelling', target: t };
  const synVars = synonyms.flatMap((x) => variants(x));
  if (inVars.some((v) => synVars.includes(v))) return { result: 'synonym' };
  return { result: 'wrong' };
}

/** First n letters of an answer for the Hint button, spaces kept so word shapes show. */
export function maskedHint(answer, revealed) {
  let shown = 0;
  return [...answer].map((ch) => {
    if (ch === ' ' || /[^\p{L}\p{N}]/u.test(ch)) return ch;
    shown++;
    return shown <= revealed ? ch : '_';
  }).join('');
}

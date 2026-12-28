// Home, Progress and Settings screens.
import { state, today, activeToday, flushActive, reload } from './state.js';
import { h, show, msg, icon, bar } from './ui.js';
import { computeStreak, STREAK_SECONDS } from './streak.js';
import { unitStatus } from './path.js';
import { levelCounts, listCoverage, dueForecast, introductionForecast, LIST_TOTALS } from './stats.js';
import { budgetsFor, planSession } from './planner.js';
import { addDays, weekStart } from './dayclock.js';
import { importManifest } from './importer.js';
import { syncBundled } from './sync.js';
import { createBackup, validateBackup, restoreBackup, backupStatus } from './backup.js';
import { FIELDS, formatValue, applyForm, changedKeys } from './rules.js';
import { importBatch } from './importer.js';
import { runSession, keepGoing, gather } from './sessionflow.js';

const stat = (label, v) => h('div', { class: 'stat' }, h('b', {}, String(v)), h('span', { class: 'muted' }, label));

function planLine(minutes) {
  const g = gather();
  const p = planSession({ budgets: budgetsFor(minutes, state.settings), avg: state.avg, counts: g.counts, settings: state.settings });
  const parts = [p.review ? `${p.review} reviews` : null, p.new ? `${p.new} new` : null, p.topic ? 'new topic' : null, p.grammar ? `${p.grammar} grammar` : null, p.explaining ? `${p.explaining} explaining` : null].filter(Boolean);
  return parts.length ? parts.join(', ') : 'nothing due';
}

export function home() {
  state.practicing = false; state.screen = 'home'; state.shownDay = today();
  flushActive();
  const t = today(), s = state.settings;
  const st = computeStreak(state.active, t);
  const active = activeToday();
  const goal = (s.goalMinutes || 20) * 60;
  const path = unitStatus(state.units, state.prog);
  const cur = path.findIndex((u) => !u.done);
  const shown = cur === -1 ? path.slice(-3) : path.slice(Math.max(0, cur), cur + 4);

  show(
    h('h1', {}, 'C1 Path'),
    state.items.length ? null : msg('warn', 'No content yet. Open Settings and load the bundled content.'),
    backupReminder(),
    h('div', { class: 'card' },
      h('div', { class: 'row', style: 'align-items:center' },
        h('div', { class: 'streak' }, icon('flame'), h('span', { class: 'big' }, String(st.streak)), h('span', { class: 'muted' }, 'day streak')),
        h('div', { class: 'muted', style: 'flex:1 1 140px' }, active >= STREAK_SECONDS ? 'Today counts for your streak.' : `${Math.floor(active / 60)} of ${STREAK_SECONDS / 60} active minutes for today's streak.`)),
      bar(active, goal), h('p', { class: 'muted' }, `Today: ${Math.floor(active / 60)} of ${s.goalMinutes} min goal`)),
    h('div', { class: 'row' },
      [10, 20].map((m) => h('button', { class: m === s.goalMinutes ? 'primary session' : 'session', disabled: !state.items.length, onclick: () => runSession(m) },
        h('b', {}, `${m} min`), h('span', { class: 'sub' }, planLine(m))))),
    h('div', { class: 'card' }, h('h2', {}, 'Learning path'),
      shown.length ? shown.map((u) => h('div', { class: 'unit' + (u.done ? ' done' : u.open ? ' open' : ' locked') },
        icon(u.done ? 'good' : u.open ? 'dot' : 'lock'),
        h('div', { class: 'unitbody' }, h('div', {}, h('b', {}, `Unit ${u.index + 1}`), ' ', h('span', { class: 'tag' }, u.level)), u.open && !u.done ? bar(u.introduced, u.total) : null),
        h('span', { class: 'muted' }, `${u.introduced}/${u.total}`))) : h('p', { class: 'muted' }, 'No units yet.'),
      cur > 0 ? h('p', { class: 'muted' }, `${cur} earlier unit${cur === 1 ? '' : 's'} complete.`) : null),
    h('div', { class: 'row' },
      h('button', { onclick: () => keepGoing() }, 'Practice'),
      h('button', { onclick: () => progressScreen() }, 'Progress'),
      h('button', { onclick: () => settingsScreen() }, 'Settings')));
}

// ---- Progress ------------------------------------------------------------------------------------------
export function progressScreen() {
  state.practicing = false; state.screen = 'progress';
  const t = today();
  const st = computeStreak(state.active, t);
  const lc = levelCounts(state.items, state.prog);
  const cov = listCoverage(state.items, state.prog);
  const fc = dueForecast(state.prog, t, 7);
  const total = state.items.length;
  const fi = introductionForecast(state.prog, t, state.settings, total);
  const maxDue = Math.max(1, ...fc.map((d) => d.count));
  const dayLabel = (d) => ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][new Date(`${d}T00:00:00Z`).getUTCDay()];

  const end = addDays(weekStart(t), 6), start = addDays(end, -41);
  const cells = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const state_ = d > t ? 'future' : st.states[d] || 'none';
    const ic = state_ === 'counted' ? icon('good') : state_ === 'covered' ? icon('warn') : state_ === 'missed' ? icon('bad') : null;
    cells.push(h('div', { class: `cell ${state_}`, title: `${d}: ${state_}` }, h('span', {}, String(Number(d.slice(8)))), ic));
  }

  const row = (label, a, b, c) => h('tr', {}, h('th', {}, label), h('td', {}, a), h('td', {}, b), h('td', {}, c));
  show(h('h1', {}, 'Progress'),
    h('div', { class: 'card' }, h('h2', {}, `Streak: ${st.streak} day${st.streak === 1 ? '' : 's'}`),
      h('div', { class: 'cal' }, ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => h('div', { class: 'dow muted' }, d)), cells),
      h('p', { class: 'muted' }, 'Check: counted. Warning sign: missed day covered automatically (one per week, Monday to Sunday). Cross: streak broken.')),
    h('div', { class: 'card' }, h('h2', {}, 'Items by level'),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Introduced'), h('th', {}, 'Mastered'), h('th', {}, 'Loaded'))),
        h('tbody', {}, row('C1', lc.C1.introduced, lc.C1.mastered, lc.C1.total), row('C2', lc.C2.introduced, lc.C2.mastered, lc.C2.total)))),
    h('div', { class: 'card' }, h('h2', {}, 'List entries covered'),
      h('p', {}, `C1: ${cov.C1} of ${LIST_TOTALS.C1}`), bar(cov.C1, LIST_TOTALS.C1),
      h('p', {}, `C2: ${cov.C2} of ${LIST_TOTALS.C2}`), bar(cov.C2, LIST_TOTALS.C2)),
    h('div', { class: 'card' }, h('h2', {}, 'Reviews due in the next 7 days'),
      h('div', { class: 'bars' }, fc.map((d, i) => h('div', { class: 'barcol' }, h('span', {}, String(d.count)), h('div', { class: 'barfill', style: `height:${Math.round((d.count / maxDue) * 80)}px` }), h('span', { class: 'muted' }, i === 0 ? 'Today' : dayLabel(d.day)))))),
    h('div', { class: 'card' }, h('h2', {}, 'Forecast for the exam'),
      fi ? [h('p', {}, `At the pace of the last 14 days (${fi.perDay.toFixed(1)} new items a day) you will have introduced about ${fi.projected} of ${total} loaded items by ${state.settings.examDate}.`),
        h('p', { class: 'muted' }, `New items stop 14 days before the exam; ${fi.daysLeft} days of learning remain.`)]
        : h('p', { class: 'muted' }, 'Set an exam date in Settings to see a forecast.')),
    h('button', { class: 'primary', onclick: home }, 'Home'));
}

// ---- Backup reminder, backup and restore ---------------------------------------------------------------
function backupReminder() {
  const st = backupStatus(state.meta.lastBackup, state.meta.firstRun);
  if (!st.due) return null;
  return h('div', { class: 'card' },
    msg('warn', st.never ? `You have never backed up (${st.daysSince} days since the first start).` : `Your last backup was ${st.daysSince} days ago.`, ' Progress is stored only on this phone.'),
    h('button', { onclick: async () => { await downloadBackup(); home(); } }, 'Back up now'));
}

export async function downloadBackup() {
  const data = await createBackup(state.store);
  state.meta.lastBackup = data.createdAt;
  const text = JSON.stringify(data), name = `c1path-backup-${today()}.json`;
  // Inside the Android app (Capacitor) a normal download does nothing, so hand the file to the share sheet instead.
  const cap = window.Capacitor, plugins = cap?.Plugins;
  if (cap?.isNativePlatform?.() && plugins?.Filesystem && plugins?.Share) {
    const saved = await plugins.Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    await plugins.Share.share({ title: name, url: saved.uri, dialogTitle: 'Save your backup (choose Files or Drive)' });
    return;
  }
  const blob = new Blob([text], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function restoreFrom(file) {
  let json;
  try { json = JSON.parse(await file.text()); } catch (e) { return [{ store: file.name, index: '-', message: `not valid JSON: ${e.message}` }]; }
  const errs = validateBackup(json);
  if (errs.length) return errs;
  const n = json.progress.length, i = json.items.length;
  if (!confirm(`Replace everything in this app with the backup from ${json.createdAt.slice(0, 10)}? It holds ${i} items and progress on ${n}. This cannot be undone.`)) return null;
  await restoreBackup(state.store, json);
  await reload();
  return [];
}

// ---- Content: bundled sync and demo ------------------------------------------------------------------------
const fetchText = async (u) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); };
export async function syncNow() { const r = await syncBundled(state.store, fetchText); if (r.changed) await reload(); return r; }
export async function loadBundled() {
  const r = await syncNow();
  if (r.offline) return [{ file: 'data/manifest.json', item: '-', field: '(fetch)', message: `cannot reach the content (${r.reason})` }];
  return r.errors;
}
async function importDemo() {
  const r = await importManifest(state.store, JSON.parse(await fetchText('demo/manifest.json')), async (n) => JSON.parse(await fetchText(`demo/${n}`)));
  await reload(); return r.errors;
}
export function showErrorsExport(errs) { return showErrors(errs); }
function showErrors(errs) {
  return h('div', { class: 'card' }, h('h2', {}, `${errs.length} problem${errs.length === 1 ? '' : 's'}`),
    h('div', { class: 'err' }, errs.map((e) => (e.file ? `${e.file} / ${e.item} / ${e.field}: ${e.message}` : `${e.store} / ${e.index}: ${e.message}`)).join('\n')));
}
async function importFiles(fileList) {
  const errs = []; let ok = 0;
  for (const f of fileList) {
    let json;
    try { json = JSON.parse(await f.text()); } catch (e) { errs.push({ file: f.name, item: '-', field: '(file)', message: `not valid JSON: ${e.message}` }); continue; }
    if (json && Array.isArray(json.files)) { errs.push({ file: f.name, item: '-', field: '(file)', message: 'a manifest is not imported here; import the batch files' }); continue; }
    const r = await importBatch(state.store, json, f.name);
    r.ok ? ok++ : errs.push(...r.errors);
    if (r.ok) { // so "Check for new content" can bring the bundled version of this file back
      const seen = (await state.store.getMeta('bundled')) || {};
      if (f.name in seen) { delete seen[f.name]; await state.store.setMeta('bundled', seen); }
    }
  }
  await reload(); return { ok, errs };
}

// ---- Install help -------------------------------------------------------------------------------------------------
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
function installCard() {
  const ready = !!state.installPrompt;
  return h('div', { class: 'card' }, h('h2', {}, 'Install on your phone'),
    standalone() ? msg('good', 'This app is installed.') : [
      ready ? h('button', { class: 'primary', onclick: async () => { state.installPrompt.prompt(); await state.installPrompt.userChoice; state.installPrompt = null; settingsScreen(); } }, 'Install now') : null,
      h('ol', { class: 'clean' },
        h('li', {}, 'Open this page in Chrome on Android.'),
        h('li', {}, 'Tap the three dots menu at the top right.'),
        h('li', {}, 'Tap "Install app" or "Add to Home screen", then confirm.'),
        h('li', {}, 'Open C1 Path from the new icon. After the first load it also works without internet.'))]);
}

// ---- First start --------------------------------------------------------------------------------------------------------
export function firstRunScreen() {
  state.practicing = false; state.screen = 'first';
  const date = h('input', { type: 'date', value: state.settings.examDate ?? '', 'aria-label': 'Exam date' });
  show(h('h1', {}, 'Welcome to C1 Path'),
    h('p', { class: 'muted' }, 'A few minutes a day, every day. Words, phrases and grammar for Cambridge C1 Advanced.'),
    h('div', { class: 'card' }, h('h2', {}, '1. Your exam date'), date,
      h('p', { class: 'muted' }, 'You can leave it empty. Confirm the date with your exam centre: Cambridge lists paper-based C1 Advanced sessions on 9 and 19 June 2027, not 12 June. The date sets the forecast, stops new items 14 days before, and keeps reviews from being planned too late.')),
    installCard(),
    h('div', { class: 'card' }, h('h2', {}, '3. Two settings on your phone'),
      h('ul', { class: 'clean' },
        h('li', {}, 'Set a daily alarm as your reminder. This app sends no notifications.'),
        h('li', {}, 'Switch off word suggestions on your keyboard, so they cannot give away answers.')),
      h('p', { class: 'muted' }, 'Your progress is saved on this phone only. Back it up now and then in Settings.')),
    h('button', { class: 'primary', onclick: async () => {
      await state.store.setSetting('examDate', date.value);
      if (!state.meta.firstRun) await state.store.setMeta('firstRun', new Date().toISOString());
      await state.store.setMeta('firstRunDone', true);
      await reload(); home();
    } }, 'Start'));
}

// ---- Settings ------------------------------------------------------------------------------------------------------------------
export function settingsScreen(extra) {
  state.practicing = false; state.screen = 'settings';
  const s = state.settings, st = state.store;
  const saved = async (key, value, text) => { await st.setSetting(key, value); await reload(); settingsScreen(msg('good', text)); };
  const result = h('div');

  // content
  const file = h('input', { type: 'file', accept: '.json,application/json', multiple: true, 'aria-label': 'Choose content files' });
  const content = h('div', { class: 'card' }, h('h2', {}, 'Content'), h('p', { class: 'muted' }, `${state.items.length} items loaded.`),
    h('button', { onclick: async () => { const e = await loadBundled(); e.length ? result.replaceChildren(showErrors(e)) : settingsScreen(msg('good', 'Content is up to date.')); } }, 'Check for new content'),
    file,
    h('button', { onclick: async () => { const { ok, errs } = await importFiles(file.files); errs.length ? result.replaceChildren(showErrors(errs)) : settingsScreen(msg('good', `${ok} file(s) imported.`)); } }, 'Import chosen files'),
    h('button', { class: 'quiet', onclick: async () => { const e = await importDemo(); e.length ? result.replaceChildren(showErrors(e)) : settingsScreen(msg('good', 'Demo batch imported (10 words, 2 phrases, 1 grammar topic).')); } }, 'Import the small demo batch'));

  // exam date
  const date = h('input', { type: 'date', value: s.examDate || '', 'aria-label': 'Exam date' });
  const exam = h('div', { class: 'card' }, h('h2', {}, 'Exam date'), date, h('button', { onclick: () => saved('examDate', date.value, 'Saved.') }, 'Save exam date'));

  // rules
  const inputs = new Map();
  const groups = [...new Set(FIELDS.map((f) => f.group))];
  const rules = h('div', { class: 'card' }, h('h2', {}, 'Rules and numbers'),
    h('p', { class: 'muted' }, 'Gaps and credits apply to future reviews. Items already scheduled keep their dates.'),
    groups.map((g) => h('details', {}, h('summary', {}, g),
      FIELDS.filter((f) => f.group === g).map((f) => {
        const input = h('input', { type: 'text', inputmode: f.type === 'gaps' ? 'text' : 'decimal', value: formatValue(f, s), 'aria-label': f.label, autocomplete: 'off', spellcheck: 'false' });
        inputs.set(f.path.join('.'), input);
        return h('label', { class: 'field' }, h('span', { class: 'muted' }, f.label), input);
      }))),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: async () => {
        const values = Object.fromEntries([...inputs].map(([k, el]) => [k, el.value]));
        const r = applyForm(state.settings, values);
        if (r.errors.length) return result.replaceChildren(h('div', { class: 'card' }, msg('bad', h('b', {}, 'Not saved.')), h('ul', { class: 'clean' }, r.errors.map((e) => h('li', {}, `${e.label}: ${e.error}`)))));
        const ch = changedKeys(state.settings, r.settings);
        for (const [k, v] of Object.entries(ch)) await st.setSetting(k, v);
        await reload(); settingsScreen(msg('good', Object.keys(ch).length ? 'Rules saved.' : 'Nothing changed.'));
      } }, 'Save rules'),
      h('button', { onclick: async () => {
        if (!confirm('Restore all rule numbers to their defaults?')) return;
        for (const k of new Set(FIELDS.map((f) => f.path[0]))) await st.a.delete('settings', k);
        await reload(); settingsScreen(msg('good', 'Defaults restored.'));
      } }, 'Restore defaults')));

  // sound
  const toggle = (key, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!s[key], onchange: (e) => saved(key, e.target.checked, 'Saved.') }), label);
  const sound = h('div', { class: 'card' }, h('h2', {}, 'Sound and voice'), toggle('audio', 'Pronunciation audio (browser voice, British English)'), toggle('microphone', 'Dictation for Explaining answers, where the browser supports it'));

  // backup
  const bfile = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Choose a backup file' });
  const bs = backupStatus(state.meta.lastBackup, state.meta.firstRun);
  const backup = h('div', { class: 'card' }, h('h2', {}, 'Back up and restore'),
    h('p', { class: 'muted' }, state.meta.lastBackup ? `Last backup: ${state.meta.lastBackup.slice(0, 10)} (${bs.daysSince} days ago).` : 'No backup yet.'),
    h('p', { class: 'muted' }, 'One file holds progress, settings, your own answers and imported content. Keep it somewhere safe, such as your cloud storage.'),
    h('button', { class: 'primary', onclick: async () => { await downloadBackup(); settingsScreen(msg('good', 'Backup file created. Check your Downloads folder.')); } }, 'Back up now'),
    bfile,
    h('button', { onclick: async () => {
      if (!bfile.files.length) return result.replaceChildren(msg('warn', 'Choose a backup file first.'));
      const errs = await restoreFrom(bfile.files[0]);
      if (errs === null) return;
      errs.length ? result.replaceChildren(showErrors(errs)) : settingsScreen(msg('good', 'Backup restored.'));
    } }, 'Restore from file'));

  // storage
  const persist = h('p', { class: 'muted' }, 'Checking storage protection...');
  navigator.storage?.persisted?.().then((p) => { persist.textContent = p ? 'Storage protection: granted, so the browser should not clear your progress.' : 'Storage protection: not granted. Back up regularly.'; }).catch(() => { persist.textContent = ''; });

  const testing = h('details', { class: 'card' }, h('summary', {}, 'Testing tools'),
    h('p', { class: 'muted' }, `Today in the app: ${today()} (offset ${s.dayOffset || 0} days). Move forward to try reviews without waiting. Not saved in backups.`),
    h('div', { class: 'row' }, [1, 3, 7, 14, 30].map((d) => h('button', { onclick: () => saved('dayOffset', (s.dayOffset || 0) + d, `Moved ${d} day(s) ahead.`) }, `+${d} d`)),
      h('button', { class: 'quiet', onclick: () => saved('dayOffset', 0, 'Back to real time.') }, 'Reset')));

  const reset = h('div', { class: 'card' }, h('h2', {}, 'Reset progress'), h('p', { class: 'muted' }, 'Deletes progress, answers, streak and averages. Content and settings stay.'),
    h('button', { onclick: async () => {
      if (!confirm('Delete all progress and answers? Content stays.')) return;
      await st.resetProgress();
      for (const k of ['active', 'avg', 'spot']) await st.setMeta(k, undefined);
      await reload(); settingsScreen(msg('good', 'Progress cleared.'));
    } }, 'Reset progress'));

  show(h('h1', {}, 'Settings'), extra, content, exam, rules, sound, backup, installCard(), h('div', { class: 'card' }, h('h2', {}, 'Storage'), persist), testing, reset, result,
    h('button', { class: 'primary', onclick: home }, 'Home'));
}

// C1 Path: start-up. Screens live in screens.js, flows in flows.js and sessionflow.js.
import { IndexedDBAdapter, Store, requestPersistence } from './store.js';
import { state, reload, touch, flushActive, today } from './state.js';
import { show, msg } from './ui.js';
import { home, settingsScreen, loadBundled, syncNow, showErrorsExport, firstRunScreen } from './screens.js';

state.nav.home = home;

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.installPrompt = e; });
window.addEventListener('appinstalled', () => { state.installPrompt = null; });

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// A new day starts at 04:00: refresh the home screen if the app was left open overnight.
function dayCheck() { if (state.screen === 'home' && state.shownDay && state.shownDay !== today()) home(); }

(async function start() {
  try {
    state.store = new Store(await new IndexedDBAdapter().open());
    requestPersistence();
    await reload();
    if (!state.meta.firstRun) { state.meta.firstRun = new Date().toISOString(); await state.store.setMeta('firstRun', state.meta.firstRun); }
    for (const ev of ['keydown', 'pointerdown', 'input']) document.addEventListener(ev, touch, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushActive(); else dayCheck(); });
    setInterval(dayCheck, 60000);

    if (!state.items.length) { // first load: wait for the content
      const e = await loadBundled();
      if (e.length) { home(); return settingsScreen(showErrorsExport(e)); }
    }
    if (!state.meta.firstRunDone) firstRunScreen(); else home();

    // new batches appear without blocking start-up (silently skipped when offline)
    syncNow().then((r) => { if (r.changed && state.screen === 'home') home(); }).catch(() => {});
  } catch (e) {
    show(msg('bad', `Could not start: ${e.message}`));
  }
})();

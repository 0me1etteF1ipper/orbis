/**
 * Boot: theme → data → shell → routes → global celebrations.
 */
import { h } from './core/dom.js';
import { icon } from './core/icons.js';
import { loadData } from './core/data.js';
import * as store from './core/store.js';
import { route, startRouter } from './core/router.js';
import { toast } from './core/fx.js';
import { sfx } from './core/sound.js';
import { mountShell } from './views/shell.js';
import { mountHome } from './views/home.js';
import { mountPlay } from './views/play.js';
import { applyTheme, applyMotion } from './views/settings.js';

applyTheme();
applyMotion();

const lazy = (path) => async (root, params, query) => {
  const mod = await import(path);
  return mod.mount(root, params, query);
};

function fatal(view, title, detail) {
  view.replaceChildren(h('div.page', h('div.empty-state',
    icon('info', { size: 36 }),
    h('h2', title),
    h('p.muted', detail),
    h('pre.code', 'cd "Geography game"\npython3 -m http.server 8000\n# then open http://localhost:8000'))));
}

async function boot() {
  const view = document.getElementById('view');
  if (location.protocol === 'file:' && !window.__ORBIS_DATA__) {
    fatal(view, 'Start Orbis from a local server', 'Browsers block loading the map data from a file:// page. Run a tiny local server instead:');
    return;
  }
  if (!window.d3 || !window.topojson) {
    fatal(view, 'Map libraries did not load', 'The files in the vendor/ folder (d3 and topojson) are missing. Re-download Orbis and try again.');
    return;
  }
  try {
    await loadData();
  } catch (e) {
    console.error(e);
    fatal(view, 'Could not load geography data', String(e.message || e));
    return;
  }

  mountShell(document.getElementById('topbar'));
  route('/', mountHome);
  route('/play/:id', mountPlay);
  route('/atlas', lazy('./views/atlas.js'));
  route('/atlas/:id', lazy('./views/atlas.js'));
  route('/progress', lazy('./views/progress.js'));
  route('/community', lazy('./views/community.js'));
  route('/create', lazy('./views/create.js'));
  route('/create/:id', lazy('./views/create.js'));
  route('/quiz/:id', lazy('./views/userquiz.js'));
  route('/social', lazy('./views/social.js'));
  route('/social/:tab', lazy('./views/social.js'));
  route('/social/:tab/:id', lazy('./views/social.js'));

  store.on('achievement', (a) => {
    toast({ title: 'Achievement unlocked', msg: `${a.title}: ${a.desc}`, icon: a.icon, kind: 'gold', timeout: 4800 });
    sfx.achievement();
  });

  startRouter(view);
}

boot();

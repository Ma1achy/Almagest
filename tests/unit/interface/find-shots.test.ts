import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { serveSearch, type FromSearch, type Port, type ToSearch } from '../../../src/search/worker';
import { SearchPage } from '../../../src/ui/search-page';
import { heldStars } from './held-stars';
import { png, rig } from './rig';

/** The worker's side in the same thread, its answers a moment later. */
function port(): Port { const p: Port = { postMessage: m => { void answer(structuredClone(m) as ToSearch); }, onmessage: null }, answer = serveSearch((m: FromSearch) => setTimeout(() => p.onmessage?.({ data: structuredClone(m) }), 0)); return p; }
// SHEETS=<folder>: Find at the three sizes, to be looked at.
it.runIf(!!process.env.SHEETS)('draws Find at the three sizes', async () => {
  const dir = process.env.SHEETS!; mkdirSync(dir, { recursive: true });
  for (const [w, h, size] of [[756, 473, 'wide'], [260, 563, 'phone'], [563, 260, 'low']] as const) {
    const r = rig(w, h), { m, engine } = r; m.attach(engine); const stars = heldStars(r); Object.assign(r.session.renderer, { heldStars: () => stars }); m.search = new SearchPage(m, port); m.settings.first = false; if (size !== 'wide') m.hands.use('touch'); engine.loadScene('system:1719'); r.run(20); m.pictures = [{ ...engine.saved('Two suns'), id: 2, when: 1.7e12, system: 'two-suns' }, { ...engine.saved('End of the bar'), id: 1, when: 1.69e12, system: undefined, scene: 'barred/1', bookmark: true }]; m.wake(); m.act('find');
    for (const [name, q] of [['start', ''], ['ringed', 'ringed planet'], ['slip', 'rigned plante'], ['camera', 'cam'], ['none', 'zzzzqqq']] as const) {
      if (q) m.typed(q); else m.touch(); m.rows(); await new Promise(done => setTimeout(done, 900)); m.touch(); r.draw(); writeFileSync(`${dir}/${size}-${name}.png`, png(r.dots));
    }
  }
}, 120000);

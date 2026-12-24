import { expect, it } from 'vitest';
// @ts-expect-error a plain script for the browser
import { STEPS, perform } from '../../../tools/interface/look.mjs';
import { rig } from './rig';
import { SearchPage } from '../../../src/ui/search-page';
import { serveSearch, type FromSearch, type Port, type ToSearch } from '../../../src/search/worker';
import { heldStars } from './held-stars';

type Step = { name: string; do: [string, (string | number)?][] };
it('leads through every pose of the list for the real engine', async () => {
  const r = rig(720, 450, 'spiral'); r.m.attach(r.engine); r.m.search = new SearchPage(r.m, () => { const p: Port = { postMessage: m => { void answer(structuredClone(m) as ToSearch); }, onmessage: null }, answer = serveSearch((m: FromSearch) => setTimeout(() => p.onmessage?.({ data: structuredClone(m) }), 0)); return p; });
  Object.assign(r.session.renderer, { heldStars: () => heldStars(r) }); r.m.wake();
  const seen: Record<string, string> = {}, run = perform as (m: unknown, d: Step['do'], pause: (ms: number) => Promise<void>) => Promise<void>;
  for (const s of STEPS as Step[]) {
    await run(r.m, s.do, async ms => { r.run(ms / 1000); await new Promise(done => setTimeout(done, 1)); }).catch((e: unknown) => { throw Error(s.name + ': ' + String(e)); });
    r.draw(); seen[s.name] = [r.m.page?.id, r.m.page?.tab, r.engine.mapped && 'map', r.engine.trip && 'flies', r.m.photos!.dropped && 'dropped'].filter(x => x || x === 0).join(' ');
    if (s.name === '09-giant') expect(r.engine.kind()).toBe('Gas giant');
  }
  expect(seen).toMatchObject({ '01-date': 'date 0', '02-map-world': 'map', '03-map-system': 'map', '04-find-near': 'find 0', '05-find-planets': 'find 2', '06-find-galaxies': 'find 1', '07-find-place': 'find 1', '08-stars': 'find 0', '09-giant': '', '10-sky': '', '12-strip': 'strip 0', '13-when': 'when 0', '14-jump': '', '16-going': 'flies', '17-dropped': 'dropped', '18-found': '' });
}, 120000);

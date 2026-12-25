import { expect, it } from 'vitest';
// @ts-expect-error a plain script for the browser
import { STEPS, perform } from '../../../tools/interface/look.mjs';
import { rig } from './rig';
import { SearchPage } from '../../../src/ui/search-page';
import { serveSearch, type FromSearch, type Port, type ToSearch } from '../../../src/search/worker';
import { heldStars } from './held-stars';
import { embedViewportMetadata } from '../../../src/photometric/export';

const DOT = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);

type Step = { name: string; do: [string, (string | number)?][] };
it('leads through every pose of the list for the real engine', async () => {
  const r = rig(720, 450, 'spiral'); r.m.attach(r.engine); r.m.search = new SearchPage(r.m, () => { const p: Port = { postMessage: m => { void answer(structuredClone(m) as ToSearch); }, onmessage: null }, answer = serveSearch((m: FromSearch) => setTimeout(() => p.onmessage?.({ data: structuredClone(m) }), 0)); return p; });
  Object.assign(r.session.renderer, { heldStars: () => heldStars(r) }); r.m.wake();
  const seen: Record<string, string> = {}, run = perform as (m: unknown, d: Step['do'], pause: (ms: number) => Promise<void>) => Promise<void>;
  for (const s of STEPS as Step[]) {
    // The real page has whole files; here the picture is one dot, with its place written in it.
    if (s.name === '17-dropped') { const { file: _, small: __, ...place } = r.m.pictures[2]!; r.m.pictures[2]!.file = await embedViewportMetadata(new Blob([DOT]), JSON.stringify({ place })); }
    await run(r.m, s.do, async ms => { r.run(ms / 1000); await new Promise(done => setTimeout(done, 1)); }).catch((e: unknown) => { throw Error(s.name + ': ' + String(e)); });
    r.draw(); seen[s.name] = [r.m.page?.id, r.m.page?.tab, r.engine.mapped && 'map', r.engine.trip && 'flies', r.m.photos!.dropped && 'dropped'].filter(x => x || x === 0).join(' ');
    if (s.name === '09-giant') expect(r.engine.kind()).toBe('Gas giant');
  }
  expect(r.engine.record).not.toBeNull(); expect(r.m.rows().some(x => x.id === 'result-year')).toBe(true);
  expect(seen).toMatchObject({ '01-date': 'date 0', '02-map-world': 'map', '03-map-system': 'map', '04-find-near': 'find 0', '05-find-planets': 'find 2', '06-find-galaxies': 'find 1', '07-find-place': 'find 1', '08-stars': 'find 0', '09-giant': '', '10-sky': '', '12-strip': 'strip 0', '13-when': 'when 0', '14-jump': '', '16-going': 'flies', '17-dropped': 'dropped', '18-found': '' });
}, 120000);

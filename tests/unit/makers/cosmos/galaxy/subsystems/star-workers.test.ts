import { afterEach, expect, it, vi } from 'vitest';
import { broken } from '../../../../../../src/core/result';
import { FarStars } from '../../../../../../src/search/distance/far';
import type { AskFar } from '../../../../../../src/search/distance/far.worker';
import { catalogueAges } from '../../../../../../src/session/ages/catalogue';
import { NONE } from '../../../../../../src/universe/common';
import { openCatalogue } from '../../../../../../src/universe/catalogue';
import { valueOf } from '../../../../names/value';

const galaxy = { level: 10, cell: [263, 248, 270] as [number, number, number], path: [0] };
const universe = 11, how = NONE;

function dispatch(ask: AskFar) {
  const receive: (event: MessageEvent<AskFar>) => void = globalThis.onmessage!;
  receive(new MessageEvent('message', { data: ask }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('surfaces a broken worker to its owner instead of reporting a missing star', async () => {
  const send = vi.fn();
  vi.stubGlobal('postMessage', send);
  vi.stubGlobal('onmessage', null);
  await import('../../../../../../src/search/distance/far.worker');
  vi.spyOn(FarStars.prototype, 'ring').mockImplementationOnce(() => broken('Planted cell failure'));
  const ask: AskFar = { universe, how, galaxy, ring: { at: [.5, 0, 0], k: 0 } };
  expect(() => dispatch(ask)).toThrow('Planted cell failure');
  expect(send).not.toHaveBeenCalled();
});

it('passes worker launch failures through the age face', async () => {
  vi.stubGlobal('Worker', class { constructor() { broken('Planted worker launch failure'); } });
  const ages = catalogueAges({ seed: universe, how });
  expect(await ages.of({ address: '10/263/248/270/0>0/0/0/0/24222', moment: 0n })).toMatchObject({
    ok: false, error: { kind: 'not-loaded', face: 'ages', why: expect.stringContaining('Planted worker launch failure') },
  });
});

it('delivers the same cluster member by the far worker at the exact tick within a galaxy epoch', async () => {
  const send = vi.fn();
  vi.stubGlobal('postMessage', send);
  vi.stubGlobal('onmessage', null);
  vi.resetModules();
  await import('../../../../../../src/search/distance/far.worker');
  const { YEAR_STEPS } = await import('../../../../../../src/universe/time/clock');
  const { nowIn } = await import('../../../../../../src/universe/time/now');
  const moment = YEAR_STEPS, now = nowIn(how, moment);
  const field = valueOf(new FarStars(openCatalogue({ seed: universe }), universe, how, now, moment).open(galaxy));
  const group = valueOf(field.branches()).clusters.find(g => g.kind === 'young-cluster')!;
  const star = valueOf(group.member(0)).place;
  const ask = { universe, how, galaxy, now, moment, star };
  dispatch(ask);
  expect(send.mock.calls[0]![0]).toEqual(valueOf(field.lookup(star)));
});

it('passes actual ring addresses through an opened search service', async () => {
  const { serveSearch } = await import('../../../../../../src/search/service');
  const { Finder } = await import('../../../../../../src/search/find/match');
  const move = vi.spyOn(Finder.prototype, 'move');
  const field = valueOf(new FarStars(openCatalogue({ seed: universe }), universe).open(galaxy));
  const at: [number, number, number] = [.5, 0, 0];
  const ring = field.ring(at, 0);
  const to = { galaxy, how, at, stars: ring, unitPc: field.unitPc };
  for (const ordered of [false, true]) {
    const hits: import('../../../../../../src/search/tagged').Found[] = [];
    const serve = serveSearch(answer => {
      if (answer.found) hits.push(...answer.found);
      expect(answer.error).toBeUndefined();
    });
    const opened = serve({ do: 'open', seed: universe });
    if (ordered) await opened;
    const moved = serve({ do: 'move', to });
    const found = serve({ do: 'find', id: 1, question: { tags: [{ id: 'planet' }] }, max: 30 });
    await Promise.all([opened, moved, found]);
    const movedBy = move.mock.contexts.at(-1);
    console.log('Search opened before move', ordered, 'sky present', movedBy instanceof Finder && !!movedBy.sky, 'hits', hits.length);
    if (ordered) {
      expect(hits).toHaveLength(30);
      for (const hit of hits) {
        const star = hit.where!.star!;
        expect(valueOf(field.lookup(star.in!))).toEqual(star);
      }
    }
  }
});

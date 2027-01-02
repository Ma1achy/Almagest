import { expect, it } from 'vitest';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import type { OpenWorld, WorldAsk } from '../../../../src/engine/render/level/open-world';
import { OpenWorlds } from '../../../../src/session/plug/worlds';

const level = { here: () => [], size: () => ({ distanceM: 1, radiusM: 1, errorM: 0 }), children: () => [], flat: () => {} };

it.each(['begin', 'levels', 'news', 'drawView', 'drawPicture'] as const)('keeps every other kind in the picture when one throws in %s, and tells of it', where => {
  const drew: string[] = [], request = { debug: { system: 'cells/ladder' } } as unknown as BareRequest;
  const kind = (id: string, broken: boolean): OpenWorld => {
    const may = (name: string) => { if (broken && name === where) throw Error('planted in ' + name); };
    return { roots: [id], begin: () => may('begin'), news: () => { may('news'); return false; }, levels: () => { may('levels'); return { [id]: level }; },
      drawView: () => may('drawView'), drawPicture: () => { may('drawPicture'); drew.push(id); } };
  };
  const worlds = new OpenWorlds({ cells: kind('cells', true), grass: kind('grass', false), meadow: kind('meadow', false) });
  const out = new FlatScene(), reading = { faults: [] as string[] };
  expect(worlds.news(request)).toBe(where === 'news');
  worlds.begin(request);
  const made = worlds.levels({ request } as unknown as WorldAsk);
  expect(made.roots).toEqual(expect.arrayContaining(['grass', 'meadow']));
  worlds.draw(out, request, reading as never);
  expect(drew).toEqual(expect.arrayContaining(['grass', 'meadow']));
  expect([...worlds.faults, ...reading.faults].join()).toContain('cells: Error: planted in ' + where);
  expect(worlds.news(request), 'the same fault again is no news').toBe(false);
  expect(worlds.onlyThrew(worlds.faults.join('\n'))).toBe(true);
  expect(worlds.onlyThrew([...worlds.faults, 'the star did not load'].join('\n'))).toBe(false);
});

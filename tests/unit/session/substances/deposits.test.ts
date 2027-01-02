import { expect, it } from 'vitest';
import { findPlace } from '../../../../src/app/measure/routes/places.dev';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { placeKey } from '../../../../src/universe/address/place-key';
import { keyOf } from '../../../../src/universe/catalogue';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

it('reports the source of material over a generated world', async () => {
  for (const id of ['ground','planet'] as const) {
    const { seed, where, moment } = valueOf(findPlace(id));
    const address = placeKey({ galaxy: keyOf(where.galaxy), star: where.star!.in, body: where.body });
    const owner = plugs.find(p => p.id === 'surface')!;
    const take = facesFor(plugs, { seed, how: NONE })(owner);
    const result = valueOf(await owner.verbs![0]!.answer({ args: ['1','0','0','1',address], flags: { why: 'true' }, address, seed, how: NONE, moment, take }));
    expect(result).toMatchObject({ why: { evidence: {
      minerals: { ok: true, value: { weathering: expect.any(Number), why: expect.any(String), cellM: 1 } },
      climate: { ok: true, value: { soilWetness: expect.any(Number), windMS: expect.any(Array) } },
    } } });
    expect(result).toMatchObject({ why: {
      layers: expect.anything(),
      contributors: expect.arrayContaining([expect.objectContaining({ recipe: expect.objectContaining({ layers: expect.anything() }) })]),
      deposition: { kind: 'part-not-in-yet' },
    } });
    // source: 5469a5be99, this world is rusty, and its ground is of the soils that Pancam measured on Mars
    if (id === 'ground') expect(result).toMatchObject({ why: { contributors: expect.arrayContaining([
      expect.objectContaining({ name: 'pebbles',
        sections: expect.arrayContaining([expect.objectContaining({ design: 'basalt' }), expect.objectContaining({ design: 'shale' }), expect.objectContaining({ design: 'sandstone' })]),
        recipe: expect.objectContaining({ design: 'pebbles' }) }),
      expect.objectContaining({ name: 'rusty sand', recipe: expect.objectContaining({ design: 'rusty sand' }) }),
    ]) } });
  }
});

import { describe, expect, it } from 'vitest';
import plug from '../../../../src/session/waters/plug';
import { waterAsked } from '../../../../src/session/waters/ask';
import { fields } from '../../../../src/search/fields';
import { formSystem } from '../../../../src/universe/systems/make';
import { NONE } from '../../../../src/universe/common';
import { failed } from '../../../../src/core/result';
import type { WaterPlaceQuery, WatersFace } from '../../../../src/makers/land/waters/face';
import { watersAsked } from '../../../../src/makers/land/waters/verb';
import type { VerbAsk } from '../../../../src/session/plug/contract';

describe('water on the plug', () => {
  const system = formSystem({ seed: 11, mass: 1, age: 4.5, metals: 0 });

  it('lists the worlds of the visited star with their liquid, and asks which world before it answers about a place', async () => {
    const ask: VerbAsk = {
      system, seed: 11, address: null, how: NONE, args: ['worlds'], flags: {}, moment: 0n,
      take: async face => failed({ kind: 'not-in-yet', face, asker: 'test' }),
    };
    const told = await waterAsked(ask);
    expect(told.ok && (told.value as { worlds: unknown[] }).worlds.length).toBe(system.bodies.filter(b => b.kind !== 'star').length);
    expect(await waterAsked({ ...ask, args: ['at'] })).toMatchObject({ ok: false, error: { kind: 'usage' } });
    expect(await waterAsked({ ...ask, system: undefined })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  });

  it('brings its verb and its fields through the register alone', () => {
    expect(plug.verbs[0]!.name).toBe('water');
    for (const id of ['planet.currents', 'planet.tides', 'planet.iceSheet', 'planet.waveHeight']) {
      const found = fields.filter(f => f.id === id);
      expect(found.map(f => f.state), id).toEqual(['used']);
    }
  });
});

it('uses the requested mesh footprint for the floating hull', () => {
  const seen: WaterPlaceQuery[] = [];
  const face = { float: (_body: unknown, query: WaterPlaceQuery) => {
    seen.push(query);
    return failed({ kind: 'no-liquid-present', id: 'probe-vessel' });
  } } as unknown as WatersFace;
  expect(watersAsked({ args: ['float', '0', '0'], flags: { distance: '12.5' }, face })).toMatchObject({ ok: false, error: { kind: 'no-liquid-present' } });
  expect(seen).toEqual([{ dir: [1, 0, 0], footprintM: 12.5 }]);
});

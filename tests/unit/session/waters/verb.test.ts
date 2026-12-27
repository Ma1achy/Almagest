import { describe, expect, it } from 'vitest';
import plug from '../../../../src/session/waters/plug';
import { waterAsked } from '../../../../src/session/waters/ask';
import { fields } from '../../../../src/search/fields';
import { formSystem } from '../../../../src/universe/systems/make';

describe('water on the plug', () => {
  const system = formSystem({ seed: 11, mass: 1, age: 4.5, metals: 0 });

  it('lists the worlds of the visited star with their liquid, and asks which world before it answers about a place', () => {
    const told = waterAsked(system, 0n, ['worlds'], {});
    expect(told.ok && (told.value as { worlds: unknown[] }).worlds.length).toBe(system.bodies.filter(b => b.kind !== 'star').length);
    expect(waterAsked(system, 0n, ['at'], {})).toMatchObject({ ok: false, error: { kind: 'usage' } });
    expect(waterAsked(undefined, 0n, [], {})).toMatchObject({ ok: false, error: { kind: 'usage' } });
  });

  it('brings its verb and its fields through the register alone', () => {
    expect(plug.verbs[0]!.name).toBe('water');
    for (const id of ['planet.currents', 'planet.tides', 'planet.iceSheet', 'planet.waveHeight']) {
      const found = fields.filter(f => f.id === id);
      expect(found.map(f => f.state), id).toEqual(['used']);
    }
  });
});

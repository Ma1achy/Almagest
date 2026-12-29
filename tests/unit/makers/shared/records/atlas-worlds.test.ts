import { describe, expect, it } from 'vitest';
import { blend } from '../../../../../src/makers/shared/records/design/blend';
import { descentOf } from '../../../../../src/makers/shared/records/design/descent';
import { designs } from '../../../../../src/makers/shared/records/design/designs';
import { buildOf } from '../../../../../src/makers/shared/records/design/grown';
import { lend } from '../../../../../src/makers/shared/records/design/lend';
import { read, written } from '../../../../../src/makers/shared/records/design/recipe';
import type { AtlasWorldBuilt } from '../../../../../src/makers/shared/records/families/atlas-world';
import { placesIn, systemsOf } from '../../../../../src/makers/shared/records/reach';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import { NONE } from '../../../../../src/universe/common';

const bases = designs();

describe('256 atlas worlds as shared design records', () => {
  it('registers all 256 atlas worlds as owner bases under the atlas world family', async () => {
    const reader: Plug = { id: 'atlas-reader', name: 'Atlas reader', ticket: 'test', reads: ['records'] };
    const opened = await facesFor([...plugs, reader], { seed: 7, how: NONE })(reader)('records');
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const face = await opened.value.of({ address: '10/273/448/247/0', moment: 0n });
    expect(face.ok).toBe(true);
    if (!face.ok) return;
    const atlas = face.value.family('atlas world');
    expect(atlas).toHaveLength(256);
    expect(atlas.every(record => record.author === 'owner' && record.kind === 'world')).toBe(true);
    const ambry = face.value.design('world:ambry');
    expect(ambry.ok && ambry.value.name).toBe('Ambry');
  });

  it('meets an atlas world relative by chance on a generated seeded system with imagined life and peoples off', async () => {
    const reader: Plug = { id: 'chance-reader', name: 'Chance reader', ticket: 'test', reads: ['records'] };
    const opened = await facesFor([...plugs, reader], { seed: 42, how: NONE })(reader)('records');
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const face = await opened.value.of({ address: '10/273/448/247/0', moment: 0n });
    expect(face.ok).toBe(true);
    if (!face.ok) return;

    const quietPlaces = systemsOf(24).flatMap(system => placesIn(system))
      .filter(place => !place.where)
      .map(place => ({ ...place, imagined: [] as const }));
    const met: { base: string; name: string; built: AtlasWorldBuilt }[] = [];
    for (let i = 0; i < quietPlaces.length && met.length < 12; i++) {
      const drawn = face.value.draw('world', quietPlaces[i]!, 100 + i);
      if (!drawn.ok) continue;
      expect(drawn.value.author).toBe('grown');
      expect(drawn.value.imagined).toBeUndefined();
      if (drawn.value.family === 'atlas world') {
        const built = buildOf(drawn.value, bases) as AtlasWorldBuilt;
        expect(built.life).toBeNull();
        expect(built.people).toBeNull();
        expect(built.land.radiusM).toBeGreaterThan(0);
        expect(built.land.gravityMS2).toBeGreaterThan(0);
        expect(built.climate.bareK).toBeGreaterThan(0);
        met.push({ base: drawn.value.recipe.base, name: drawn.value.name, built });
      }
    }
    expect(met.length).toBeGreaterThan(0);
  });

  it('builds land, climate, life and peoples profiles, and lends and blends parts through the shared mixer', () => {
    const haar = bases.original('world:haar');
    const ambry = bases.original('world:ambry');
    expect(haar.ok && ambry.ok).toBe(true);
    if (!haar.ok || !ambry.ok) return;

    const lent = lend(haar.value, 'ground', ambry.value.id, 'ground', bases);
    expect(lent.ok).toBe(true);
    if (!lent.ok) return;
    expect(read(written(lent.value), bases)).toEqual(lent);
    expect(descentOf(lent.value, bases).lent).toEqual([{ slot: 'ground', from: 'world:ambry', fromSlot: 'ground' }]);

    const blended = blend('world:haar', 'world:ambry', 0.45, 9, bases);
    expect(blended.ok).toBe(true);
    if (!blended.ok) return;
    const built = buildOf(blended.value, bases) as AtlasWorldBuilt;
    expect(built.land.radiusM).toBeGreaterThan(0);
    expect(built.life).not.toBeNull();
    expect(built.sky.stars.length).toBeGreaterThan(0);

    const peopled = bases.originals.find(record => record.family === 'atlas world' && record.imagined === 'peoples');
    expect(peopled).toBeDefined();
    const peopledBuilt = buildOf(peopled!, bases) as AtlasWorldBuilt;
    expect(peopledBuilt.people).not.toBeNull();
    expect(peopledBuilt.people!.powerW).toBeGreaterThan(0);
  });
});

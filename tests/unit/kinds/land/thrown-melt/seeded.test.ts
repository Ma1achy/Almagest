import { add, sub, len } from '../../../../../src/core/math/vec';
import { inFrame } from '../../../../../src/core/physics/frames/stand';
import { describe, expect, it } from 'vitest';
import type { Cell, PlaceContext } from '../../../../../src/engine/run/things/kind';
import { isSeededMelt, JET, meltsOf, streaks, thrownMelt, WORDS } from '../../../../../src/kinds/land/thrown-melt/world';
import { seededMeltClotPoints, seededMeltFromVent } from '../../../../../src/kinds/land/thrown-melt/seeded';

describe('seeded thrown-melt volcanic vents and light-picture points', () => {
  it('rejects invalid vent parameters with outside-law fault', () => {
    const bad = seededMeltFromVent({
      seed: 11,
      address: '10/1/2/3/0>1/2/3/0/1>A1',
      gravityMS2: -1,
      heatWm2: 0.3,
      jetHeightM: 12,
      clotCount: 200,
      timeS: 2,
      shutterS: 1 / 30,
      ventOriginM: [6_371_000, 0, 0],
      upright: [1, 0, 0],
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.kind).toBe('outside-law');
  });

  it('builds deterministic ballistic melt streaks and light-picture clot points from physical vent state', () => {
    const spec = {
      seed: 77,
      address: '10/1/2/3/0>1/2/3/0/1>A1',
      gravityMS2: 9.81,
      heatWm2: 0.28,
      jetHeightM: 14,
      clotCount: 240,
      timeS: 2.5,
      shutterS: 1 / 30,
      ventOriginM: [0, 0, 6_371_000] as [number, number, number],
      upright: [0, 0, 1] as [number, number, number],
    };
    const built = seededMeltFromVent(spec);
    const repeat = seededMeltFromVent(spec);
    expect(built.ok).toBe(true);
    expect(repeat).toEqual(built);
    if (!built.ok) return;

    expect(isSeededMelt(built.value)).toBe(true);
    expect(built.value.kelvin).toBeGreaterThan(800);
    expect(built.value.kelvin).toBeLessThan(1600);
    expect(built.value.share).toBeGreaterThan(0);

    const made = streaks(built.value);
    expect(made.words.length).toBe(built.value.count * WORDS);
    expect(made.index.length).toBe(6 * (built.value.count + built.value.wide));

    const points = seededMeltClotPoints(built.value);
    expect(points.length).toBe(built.value.count);
    const local = new Float32Array(made.words.buffer);
    expect(points[0]!.positionM[0]).toBeCloseTo(-local[1]! - built.value.mid[1], 5);
    expect(points[0]!.positionM[1]).toBeCloseTo(local[0]! + built.value.mid[0], 5);
    expect(points[0]!.kelvin).toBeGreaterThan(600);
    expect(points[0]!.radiusM).toBeGreaterThan(0);
    expect(Number.isFinite(points[0]!.positionM[2])).toBe(true);
  });

  it('activates on volcanically active generated worlds and places seeded vents while preserving JET', () => {
    const activeScene = { spheres: [{ land: { seed: 9, gravity: 9.81, oldestGyr: 3.5, inside: 0.85 } }] } as never;
    const coldScene = { spheres: [{ land: { seed: 9, gravity: 9.81, oldestGyr: 4.5, inside: 0.1 } }] } as never;
    expect(thrownMelt.wanted!(activeScene)).toEqual({});
    expect(thrownMelt.wanted!(coldScene)).toBeNull();

    let placed = 0;
    for (let cellX = 0; cellX < 40; cellX++) {
      const cell: Cell = { frame: 'body:A1', level: 12, at: [0, cellX, 5], layer: 0 };
      const ctx: PlaceContext<Record<never, never>> = {
        seed: 19,
        settings: {},
        body: { id: '10/1/2/3/0>1/2/3/0/1>A1', radiusM: 6_371_000, gravity: 9.81, land: { seed: 19, gravity: 9.81, oldestGyr: 3.5, inside: 0.9 } },
        fields: { at: () => 250 } as never,
        chance: () => 0.5,
        chanceIn: () => () => 0.5,
      };
      const items = [...thrownMelt.place!.items(ctx, cell)];
      for (const { data, place } of items) {
        if (!isSeededMelt(data)) return expect.fail('Expected a generated vent');
        const local = new Float32Array(streaks(data).words.buffer);
        const point = inFrame(place.turn, [local[0]!, local[1]!, local[2]!]);
        const drawn = add(place.offset, point);
        expect(len(sub(drawn, seededMeltClotPoints(data)[0]!.positionM))).toBeLessThan(1e-5);
      }
      placed += items.length;
    }
    expect(placed).toBeGreaterThan(0);
    expect(meltsOf(JET).length).toBe(1);
  });
});

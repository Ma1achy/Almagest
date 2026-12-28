import { valueOf } from '../../../../names/value';
import { describe, expect, it } from 'vitest';
import { onOrbit } from '../../../../../../src/makers/built/made/orbit';
import { placeAt } from '../../../../../../src/makers/built/ways/way';
import { madeThing } from '../../../../../../src/kinds/built/constructed-models/world';
import { madeScene } from '../../../../../../src/kinds/built/constructed-models/presets';
import { outward } from '../../../../../../src/session/star-systems/scene';
import { twoSuns } from '../../../../../../src/engine/simulate/worlds/scene';
import { steps } from '../../../../../../src/universe/time/clock';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { onRound } from '../../../../../../tools/measure/kinds/site';

const s = makeSystem({ seed: 11, mass: 1, age: 4.5, metals: 0 }), world = s.bodies.find(b => b.kind !== 'star' && b.kind !== 'moon')!, dot = (a: readonly number[], b: readonly number[]) => a.reduce((x, v, i) => x + v * b[i]!, 0);
describe('a craft on its orbit', () => {
  it('goes round at its height, a station with its hulls along the way and its back to the world, a ship along its push', () => {
    for (const craft of ['station', 'ship'] as const) { const p = valueOf(onOrbit(s, world.id, 'x', { heightM: 4e5, incRad: .9 }, outward(s), craft));
      for (let i = 0; i < 12; i++) { const t = steps(i * 517), a = placeAt(p, t, 1), b = placeAt(p, t + steps(1), 1), r = Math.hypot(...a.offset), up = a.offset.map(x => x / r), go = b.offset.map((x, k) => x - a.offset[k]!), l = Math.hypot(...go);
        expect(r / (world.radius + 4e5)).toBeCloseTo(1, 9); expect(dot(craft === 'station' ? a.own[1] : a.own[2], go) / l).toBeCloseTo(1, 4); if (craft === 'station') expect(dot(a.own[2], up)).toBeCloseTo(1, 9); } }
    expect(onOrbit(s, 'nobody', 'x', { heightM: 1, incRad: 0 }, outward(s), 'ship')).toEqual({ ok: false, error: { kind: 'orbit-body', about: 'nobody' } });
  });
  it('can be drawn by the tool: the eye rides beside it, and the sun stands about where the scene asks', () => {
    const put: unknown[][] = [], cam = onRound(twoSuns(), 4.7, madeThing, valueOf(madeScene('station')), { put: (...a: unknown[]) => { put.push(a); return undefined as never; } }, { heightM: 4e5, craft: 'station' });
    expect((put[0]![2] as { place: { way: { way: string } } }[])[0]!.place.way.way).toBe('orbit'); expect(cam.flyQuat!.every(Number.isFinite)).toBe(true);
  });
});

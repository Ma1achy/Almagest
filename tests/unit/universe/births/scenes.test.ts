import { describe, expect, it, test } from 'vitest';
import { birthScene, isDisc, starOf, starRadius, youngDisc } from '../../../../src/engine/simulate/worlds/scene';
import { placed, systemFrame } from '../../../../src/session/star-systems/scene';
import { systemOf } from '../../../../src/engine/run/worlds/work';
import { birthAt, cellsOf, birthOf } from '../../../../src/makers/cosmos/discs/planet-forming-disc';
import { waves, white } from '../../../../src/kinds/cosmos/planet-forming-disc/bands';
import { keptOf } from '../../../../src/kinds/cosmos/planet-forming-disc/belts/packets';
import { MILKY_WAY_KPC_PER_UNIT } from '../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { readSystem } from '../../../../src/session/star-systems/system';
import { written } from '../../../../src/universe/time/clock';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { YOUNG_DISCS } from '../../../../src/universe/systems/stars/young';
import { DISC_PLACES } from '../../../../src/ui/place/index';

test('the record of a star with a disc has the light and heat its picture is made with', () => {
  for (const [id, [, light, kelvin]] of Object.entries(YOUNG_DISCS)) { expect(isDisc(id)).toBe(true); const s = starOf(youngDisc(id as 'heavy')); expect([light, kelvin]).toEqual([s.lum, s.teff]); }
});
describe('ready scenes of discs', () => {
  it.each(DISC_PLACES.map(p => [p.id, p] as const))('%s', (_, p) => {
    const saved = readSystem({ ...p.system, since: written(0n) })!;
    const sys = systemOf(saved), frame = systemFrame(sys, sceneFrame(MILKY_WAY_KPC_PER_UNIT), saved.at);
    const s = placed(sys, frame, 0n, null).spheres[0]!, a = s.birth!.axes;
    const hand = (m: readonly number[]) => m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) - m[1]! * (m[3]! * m[8]! - m[5]! * m[6]!) + m[2]! * (m[3]! * m[7]! - m[4]! * m[6]!);
    expect(hand(a)).toBeCloseTo(hand(birthScene('heavy').spheres[0]!.birth!.axes), 9);
    expect(s.radiusM / starRadius(...(({ lum, teff }) => [lum, teff] as const)(starOf(s.birth!.disc)))).toBeCloseTo(1, 9);
    expect(YOUNG_DISCS[p.system.birth!]![0]).toBeTruthy();
    expect(readSystem(JSON.parse(JSON.stringify(saved)))!.since).toBe(written(s.birth!.since));
  });
});
test('a disc stands as its record says until years go by, then turns with its planets', () => {
  const b = birthOf('main'); expect(birthAt(b, .2)).toBe(b); const later = birthAt(b, 60).params; expect(later.time).toBeCloseTo(2 * Math.PI * 60, 9); expect(later.rot).toBeCloseTo(60 * 2 * Math.PI * 52 ** -1.5, 9);
});
test('only cells that can hold dust are kept', () => {
  const b = birthOf('heavy'), c = cellsOf(b, 'whole'), k = keptOf(b, c); expect(k.radii).toBeLessThan(c.shape[0]); expect(k.rows).toBeLessThan(.7 * c.shape[1]); expect(k.from * 2 + k.rows).toBe(c.shape[1]);
  const y = birthOf('young'); expect(keptOf(y, cellsOf(y, 'whole'))).toEqual({ radii: 648, from: 0, rows: 160 });
});
test('a channel of many wavelengths is seen at their mean, with all their light', () => {
  const one = { channels: [[[.66, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, two = { channels: [[[.6, .5], [.72, .5]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 };
  expect(waves(two)).toEqual(waves(one)); expect(white(two)[0]! / white(one)[0]!).toBeCloseTo(1, 1);
});

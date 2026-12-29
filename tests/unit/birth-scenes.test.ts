import { describe, expect, it, test } from 'vitest';
import { convert } from '../../src/core/frames';
import { cameraPlace } from '../../src/core/camera';
import { AU_M, birthScene, isDisc, starOf, starRadius, youngDisc } from '../../src/photometric/body/scene';
import { birthAt, waves, white } from '../../src/photometric/body/birth/layer';
import { cellsOf, birthOf } from '../../src/photometric/body/birth/record';
import { keptOf } from '../../src/photometric/body/birth/made';
import { YOUNG_DISCS } from '../../src/universe/systems/young';
import { DISC_PLACES } from '../../src/ui/places';
import { len, type V3 } from '../../src/ui/travel';
import { rig } from './interface/rig';

test('the record of a star with a disc has the light and heat its picture is made with', () => {
  for (const [id, [, light, kelvin]] of Object.entries(YOUNG_DISCS)) { expect(isDisc(id)).toBe(true); const s = starOf(youngDisc(id as 'heavy')); expect([light, kelvin]).toEqual([s.lum, s.teff]); }
});
describe('ready scenes of discs', () => {
  it.each(DISC_PLACES.map(p => [p.id, p] as const))('%s', (_, p) => {
    const r = rig(); r.engine.loadScene(p.id); const s = r.engine.system!.spheres[0]!, eye = convert(cameraPlace(r.session.camera, r.session.flightFrames()), r.engine.system!.frame).offset as V3, a = s.birth!.axes;
    // The eye on the disc's own axes is that of the old picture.
    p.view!.eye.forEach((x, i) => expect(Math.abs((eye[0] * a[3 * i]! + eye[1] * a[3 * i + 1]! + eye[2] * a[3 * i + 2]!) / AU_M - x)).toBeLessThan(1e-5 * len(p.view!.eye)));
    // Not in a mirror: the axes have the hand of those the pictures were compared with (tools/birth/page.ts).
    const hand = (m: readonly number[]) => m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) - m[1]! * (m[3]! * m[8]! - m[5]! * m[6]!) + m[2]! * (m[3]! * m[7]! - m[4]! * m[6]!);
    expect(hand(a)).toBeCloseTo(hand(birthScene('heavy').spheres[0]!.birth!.axes), 9);
    expect(s.radiusM / starRadius(...(({ lum, teff }) => [lum, teff] as const)(starOf(s.birth!.disc)))).toBeCloseTo(1, 9);
    expect(r.engine.name()).toBe(YOUNG_DISCS[p.system.birth!]![0]); expect(r.engine.kind()).toBe(p.kind === 'Debris' ? 'Star with debris' : 'Young star');
    // A link keeps it, with the moment its record holds for.
    const kept = JSON.parse(JSON.stringify(r.engine.saved())); r.engine.loadScene('spiral'); expect(r.engine.restore(kept)).toBe(true); expect(r.engine.system!.spheres[0]!.birth!.since).toBe(s.birth!.since);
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

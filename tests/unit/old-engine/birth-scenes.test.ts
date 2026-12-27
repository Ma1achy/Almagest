import { describe, expect, it } from 'vitest';
import { convert } from '../../../src/core/frames';
import { cameraPlace } from '../../../src/core/camera';
import { AU_M, birthScene, starOf, starRadius } from '../../../src/engine/body/scene';
import { YOUNG_DISCS } from '../../../src/universe/systems/young';
import { DISC_PLACES } from '../../../src/ui/places';
import { len, type V3 } from '../../../src/ui/travel';
import { rig } from '../interface/rig';

describe('ready scenes of discs', () => {
  it.each(DISC_PLACES.map(p => [p.id, p] as const))('%s', (_, p) => {
    const r = rig(); r.engine.loadScene(p.id); const s = r.engine.system!.spheres[0]!, eye = convert(cameraPlace(r.session.camera, r.session.flightFrames()), r.engine.system!.frame).offset as V3, a = s.birth!.axes;
    p.view!.eye.forEach((x, i) => expect(Math.abs((eye[0] * a[3 * i]! + eye[1] * a[3 * i + 1]! + eye[2] * a[3 * i + 2]!) / AU_M - x)).toBeLessThan(1e-5 * len(p.view!.eye)));
    const hand = (m: readonly number[]) => m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) - m[1]! * (m[3]! * m[8]! - m[5]! * m[6]!) + m[2]! * (m[3]! * m[7]! - m[4]! * m[6]!);
    expect(hand(a)).toBeCloseTo(hand(birthScene('heavy').spheres[0]!.birth!.axes), 9);
    expect(s.radiusM / starRadius(...(({ lum, teff }) => [lum, teff] as const)(starOf(s.birth!.disc)))).toBeCloseTo(1, 9);
    expect(r.engine.name()).toBe(YOUNG_DISCS[p.system.birth!]![0]); expect(r.engine.kind()).toBe(p.kind === 'Debris' ? 'Star with debris' : 'Young star');
    const kept = JSON.parse(JSON.stringify(r.engine.saved())); r.engine.loadScene('spiral'); expect(r.engine.restore(kept)).toBe(true); expect(r.engine.system!.spheres[0]!.birth!.since).toBe(s.birth!.since);
  });
});

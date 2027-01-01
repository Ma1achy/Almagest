import { describe, expect, it } from 'vitest';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { placed, systemFrame } from '../../../../../../src/session/star-systems/scene';
import { outward } from '../../../../../../src/universe/systems/orbits/outward';
import { places } from '../../../../../../src/universe/systems/orbits/orbit';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { wet } from '../../../../../../src/makers/land/planet-sites/living/record';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';

describe('living planets in the systems of stars', () => {
  it('stand at every ball from its own record, near or far', () => {
    let seas = 0, giants = 0, plain = 0;
    for (let seed = 1; seed < 150; seed++) {
      const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 }), frame = systemFrame(s, sceneFrame(1), [1, 1, 1]), where = places(s, 0n), flip = outward(s);
      for (const b of s.bodies.filter(x => x.kind === 'planet')) {
        const p = flip(where.get(b.id)!), eye: Vector3 = [p[0] + 4 * b.radius, p[1], p[2]], scene = placed(s, frame, 0n, eye), again = placed(s, frame, 0n, eye);
        const ball = scene.spheres.find(x => x.id === b.id)!;
        expect(again.spheres.find(x => x.id === b.id)!.planet).toBe(ball.planet);
        if (b.make === 'giant') { giants++; expect(ball.planet!.giant).toBe(true); expect(ball.land).toBeUndefined(); }
        else if (b.make === 'sea' && ball.planet) { seas++; expect(wet(ball.planet)).toBe(true); expect(ball.land!.planet).toBe(ball.planet); expect(ball.planet.gravity).toBeCloseTo(ball.gravity!, 6); }
        else if (!ball.planet) plain++;
        const far = placed(s, frame, 0n, [p[0] + 3e5 * b.radius, p[1], p[2]]).spheres.find(x => x.id === b.id);
        if (far) expect(far.planet).toBe(ball.planet);
      }
    }
    expect(giants).toBeGreaterThan(5); expect(seas).toBeGreaterThan(2); expect(plain).toBeGreaterThan(20);
  });
});

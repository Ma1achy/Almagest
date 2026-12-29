import { describe, expect, it } from 'vitest';
import { makeSystem } from '../../../src/universe/systems/make';
import { outward, placed, systemFrame } from '../../../src/photometric/body/system';
import { places } from '../../../src/universe/systems/orbit';
import { sceneFrame } from '../../../src/photometric/scene/frames';
import { wet } from '../../../src/photometric/body/living/record';
import type { V3 } from '../../../src/photometric/body/light';

describe('living planets in the systems of stars', () => {
  it('wake at the ball one is at, from its own record, and only there', () => {
    let seas = 0, giants = 0, plain = 0;
    for (let seed = 1; seed < 150; seed++) {
      const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 }), frame = systemFrame(s, sceneFrame(1), [1, 1, 1]), where = places(s, 0n), flip = outward(s);
      for (const b of s.bodies.filter(x => x.kind === 'planet')) {
        const p = flip(where.get(b.id)!), eye: V3 = [p[0] + 4 * b.radius, p[1], p[2]], scene = placed(s, frame, 0n, eye), again = placed(s, frame, 0n, eye), alive = scene.spheres.filter(x => x.planet);
        expect(alive.length).toBeLessThanOrEqual(1);
        const ball = scene.spheres.find(x => x.id === b.id)!;
        if (alive[0]) { expect(alive[0].id).toBe(b.id); expect(again.spheres.find(x => x.planet)!.planet).toBe(alive[0].planet); }
        if (b.make === 'giant') { giants++; expect(ball.planet!.giant).toBe(true); expect(ball.land).toBeUndefined(); }
        else if (b.make === 'sea' && ball.planet) { seas++; expect(wet(ball.planet)).toBe(true); expect(ball.land!.planet).toBe(ball.planet); expect(ball.planet.gravity).toBeCloseTo(ball.gravity!, 6); }
        else if (!ball.planet) plain++;
        // From far off nothing of it is asked for.
        expect(placed(s, frame, 0n, [p[0] + 3e5 * b.radius, p[1], p[2]]).spheres.find(x => x.id === b.id)?.planet).toBeUndefined();
      }
    }
    expect(giants).toBeGreaterThan(5); expect(seas).toBeGreaterThan(2); expect(plain).toBeGreaterThan(20);
  });
});

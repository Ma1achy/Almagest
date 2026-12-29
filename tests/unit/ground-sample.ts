import { outward, placed, systemFrame } from '../../src/engine/body/system';
import { sceneFrame } from '../../src/universe/scene-frames';
import { makeSystem } from '../../src/universe/systems/make';
import { places } from '../../src/universe/systems/orbit';
import type { Land } from '../../src/kinds/planet/land/relief';

export interface Sample { system: number; body: string; kind: string; land: Land; radiusM: number }

export function sampleWorlds(count: number): Sample[] {
  const sample: Sample[] = [];
  for (let i = 0; sample.length < count; i++) {
    const s = makeSystem({ seed: 1000 + 7 * i, mass: .6 + (i % 9) * .1, age: .5 + i % 11, metals: 0 });
    const positions = places(s, 0n), frame = systemFrame(s, sceneFrame(3), [0, 0, 0]);
    for (const b of s.bodies) {
      if (!['rock', 'ice', 'sea', 'cloud'].includes(b.make) || b.radius <= 2.5e5) continue;
      const eye = outward(s)(positions.get(b.id)!);
      eye[0] += b.radius + 2;
      const land = placed(s, frame, 0n, eye).spheres.find(x => x.id === b.id)!.land;
      if (!land) continue;
      const kind = typeof land.made === 'object' && 'grown' in land.made ? land.made.grown
        : land.planet ? (land.planet.water > 0 ? 'wet' : 'thick') : 'dry';
      sample.push({ system: s.spec.seed, body: b.id, kind, land, radiusM: b.radius });
      if (sample.length === count) break;
    }
  }
  return sample;
}

import { across, cross, dot, type Vector3 } from '../../../core/math/vec';
import { byName } from '../../../core/random/chain';
import { placeKey, type PlaceParts } from '../../../universe/address/place-key';
import { sourceFromDesignInCell } from './cells';
import type { ParticleDesign, ParticleSourceRecord, ParticleSurfacePatch, ParticleWindField, Vector3M } from './types';

export interface BirthSite {
  readonly place: PlaceParts;
  readonly anchor: { readonly direction: Vector3; readonly radiusM: number };
  // source: weather/columns/brick.ts, the towers of a sky are laid out on the ball of a world, which its own figure lies over by this much
  readonly figureRiseM?: number;
  readonly seed: number;
  readonly widthM: number;
  readonly gravityMS2: number;
  readonly fluidDensityKgM3: number;
  readonly wind: ParticleWindField;
  readonly surface: ParticleSurfacePatch;
}

export function particleAxes(up: Vector3): [Vector3, Vector3, Vector3] {
  const first = across(up);
  return [first, cross(up, first), up];
}

export function inParticleFrame(up: Vector3, vector: Vector3M): Vector3 {
  const [first, second] = particleAxes(up);
  return [dot(vector, first), dot(vector, second), dot(vector, up)];
}

export function bornIn(site: BirthSite, design: ParticleDesign, lowM: number, depthM: number, rainMmH: number, share: number): ParticleSourceRecord | undefined {
  const { place, anchor, gravityMS2, fluidDensityKgM3, widthM, wind, surface } = site;
  const parentAddress = placeKey(place);
  const made = sourceFromDesignInCell({
    parentAddress, parentSeed: byName(site.seed, 'stand', parentAddress),
    level: place.ground?.level ?? 0, cellX: 0, cellY: 0, cellZ: 0, cellWidthM: widthM, cellHeightM: depthM,
  }, design, { fluidDensityKgM3, gravityMps2: [0, 0, -gravityMS2], rainMmPerHour: rainMmH }, wind, {
    ...surface, groundHeightAtOriginM: surface.groundHeightAtOriginM - lowM,
    waterLevelM: surface.waterLevelM === null ? null : surface.waterLevelM - lowM,
  }, share);
  if (!made) return;
  const thing = [place.thing, design.id, String(lowM)].filter(Boolean).join(' ');
  return { ...made, address: placeKey({ ...place, thing }), seed: byName(made.seed, 'part', thing),
    originM: [0, 0, lowM + made.originM[2]], anchor, surface };
}

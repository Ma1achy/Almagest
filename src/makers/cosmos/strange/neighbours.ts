import { byName } from '../../../core/random/chain';
import { bodyOf, type Body, type Ring, type StarSystem } from '../../../universe/systems/record';
import type { CompanionSpec, StrangeWorldRecord } from './record';

export function companionOf(system: StarSystem, body: Body): CompanionSpec | null {
  const host = body.about && bodyOf(system, body.about);
  const other = host && host.kind !== 'star' ? host : system.bodies
    .filter(candidate => candidate.about === body.id && candidate.orbit)
    .sort((a, b) => b.mass - a.mass)[0];
  const distanceM = (other === host ? body : other)?.orbit?.a;
  if (!other || !distanceM) return null;
  const ring = other.ring;
  return {
    name: other.name, massKg: other.mass, radiusM: other.radius, distanceM,
    hasRings: !!ring?.depth, ringInnerRadius: ring ? ring.inner / other.radius : 0,
    ringOuterRadius: ring ? ring.outer / other.radius : 0, ring, bodyId: other.id,
  };
}

// source: ESTIMATE, design annuli without measured opacity use the median bright depth in systems/make and its 0–0.95 ice range.
function annulus(seed: number, radiusM: number, inner: number, outer: number, ice: number): Ring {
  return { inner: inner * radiusM, outer: outer * radiusM, seed, ice, depth: 10 ** -0.1 };
}

export function orbitParts(record: StrangeWorldRecord) {
  const { companion, landforms, shape, seed } = record;
  const ring = record.ring ?? (landforms.ringOuterRatio > landforms.ringInnerRatio
    ? annulus(seed, shape.meanRadiusM, landforms.ringInnerRatio, landforms.ringOuterRatio, landforms.ringIce ?? 0)
    : undefined);
  const otherRing = companion?.ring ?? (companion?.hasRings
    ? annulus(byName(seed, 'body', companion.name), companion.radiusM, companion.ringInnerRadius, companion.ringOuterRadius, companion.ringIce ?? 0)
    : undefined);
  return { ring, companion: companion && { ...companion, ring: otherRing } };
}

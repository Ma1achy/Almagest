import { STRIPS, lightAt, type CoverSeen } from '../../../core/physics/light/sunlight';
import { type Moment } from '../../../universe/time/clock';
import type { Vec3 } from './records';
import { add, scale } from '../../../core/math/vec';
import { subVec, normVec, dotVec } from './sources/vector';

export interface OccluderSphere {
  readonly id: string;
  readonly positionM: Vec3;
  readonly radiusM: number;
  readonly stretch?: Vec3;
}

// source: OURS, straight rays stay straight when lengths along a pole are drawn out, and in the space where a flattened body is a ball its shade is a ball's; v goes to v + g (g · v), with |g|² the equator over the pole less one
export const drawnOut = (v: Vec3, stretch: Vec3 | undefined): Vec3 => stretch ? add(v, stretch, dotVec(stretch, v)) : v;

export interface ContactOcclusionQuery {
  readonly observerPositionM: Vec3;
  readonly offsetFromEyeM?: Vec3;
  readonly observerNormal?: Vec3;
  readonly observerBodyRadiusM?: number;
  readonly horizonSine?: number;
  readonly sourceId: string;
  readonly sourcePositionM: Vec3;
  readonly sourceRadiusM: number;
  readonly occluders: readonly OccluderSphere[];
  readonly moment: Moment;
}

export interface ContactOcclusionAnswer {
  readonly visibleShare: number;
  readonly effectiveDirection: Vec3;
  readonly angularHalfWidthRad: number;
  readonly incomplete?: 'unmade' | 'cut short';
  readonly hiddenBehind?: string;
}

// source: core/physics/light/sunlight.ts lightAt (eclipse and horizon) for round bodies; engine/simulate/light/contact-shade.ts adds what stands on the ground.
export interface ContactOcclusionFace {
  visibility(query: ContactOcclusionQuery): ContactOcclusionAnswer;
}

export const defaultContactOcclusion: ContactOcclusionFace = {
  visibility(query: ContactOcclusionQuery): ContactOcclusionAnswer {
    const rel = subVec(query.sourcePositionM, query.observerPositionM);
    const { dir, length: distM } = normVec(rel);
    if (!(distM > 0)) {
      return { visibleShare: 1, effectiveDirection: dir, angularHalfWidthRad: Math.PI / 2 };
    }
    const halfWidth = Math.asin(Math.min(1, Math.max(0, query.sourceRadiusM) / distM));

    const up = (query.observerBodyRadiusM ?? 0) > 0 ? query.observerNormal : undefined;
    const horizon = up ? query.horizonSine ?? 0 : 0;
    const hidden = (hiddenBehind: string): ContactOcclusionAnswer =>
      ({ visibleShare: 0, effectiveDirection: dir, angularHalfWidthRad: halfWidth, hiddenBehind });
    if (!halfWidth && up && dotVec(up, dir) <= horizon) return hidden('observer-horizon');

    const covers: CoverSeen[] = [];
    const blockers: string[] = [];
    for (const occ of query.occluders) {
      if (occ.id === query.sourceId || !(occ.radiusM > 0)) continue;
      const toOcc = subVec(occ.positionM, query.observerPositionM);
      if (dotVec(toOcc, dir) <= 0 || dotVec(toOcc, dir) >= distM) continue;
      const atOcc = drawnOut(toOcc, occ.stretch), along = dotVec(atOcc, normVec(drawnOut(rel, occ.stretch)).dir);
      const perp = Math.sqrt(Math.max(0, dotVec(atOcc, atOcc) - along * along));
      const distanceM = Math.hypot(along, perp);
      const occAng = Math.asin(Math.min(1, occ.radiusM / distanceM));
      const sepAng = Math.atan2(perp, along);
      if (sepAng >= halfWidth + occAng) continue;
      if (occAng >= halfWidth + sepAng) return hidden(occ.id);
      // source: Project each silhouette to the distance of closest approach, preserving radius/distance and sky direction.
      const factorKm = along / distanceM / 1e3;
      const aside = normVec(subVec(toOcc, scale(dir, dotVec(toOcc, dir)))).dir;
      covers.push({ at: add(scale(dir, along * factorKm), aside, perp * factorKm), radiusKm: occ.radiusM * factorKm });
      blockers.push(occ.id);
    }
    if (!halfWidth || !up && !covers.length)
      return { visibleShare: 1, effectiveDirection: dir, angularHalfWidthRad: halfWidth };

    // source: lightAt in the observer frame. A cut perpendicular to the source direction leaves its entire disc above the cut.
    const lit = lightAt(up ? [...up] : [...dir], 0, {
      at: scale(rel, 1 / 1e3), radiusKm: query.sourceRadiusM / 1e3, flux: [1, 1, 1],
      limb: up ? [0.45, 0.45, 0.45] : [0, 0, 0], strips: STRIPS,
    }, covers, horizon);
    const visibleShare = Math.min(1, Math.max(0, lit.share[0]));
    if (!visibleShare) return hidden(up && dotVec(up, dir) <= horizon ? 'observer-horizon' : blockers.join(', '));
    return { visibleShare, effectiveDirection: lit.dir, angularHalfWidthRad: lit.width };
  },
};

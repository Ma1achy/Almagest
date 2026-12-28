import { COARSE_STRIPS, STRIPS, lightAt, type CoverSeen } from '../../../core/physics/light/sunlight';
import { type Moment } from '../../../universe/time/clock';
import type { Vec3 } from './records';
import { subVec, normVec, dotVec } from './sources/vector';

export interface OccluderSphere {
  readonly id: string;
  readonly positionM: Vec3;
  readonly radiusM: number;
}

export interface ContactOcclusionQuery {
  readonly observerPositionM: Vec3;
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

    if (query.observerNormal && (query.observerBodyRadiusM ?? 0) > 0) {
      const bodyRadiusKm = query.observerBodyRadiusM! / 1e3;
      const bodyCenterM = subVec(
        query.observerPositionM,
        [
          query.observerNormal[0] * query.observerBodyRadiusM!,
          query.observerNormal[1] * query.observerBodyRadiusM!,
          query.observerNormal[2] * query.observerBodyRadiusM!,
        ],
      );
      const srcFromCenterKm: [number, number, number] = [
        (query.sourcePositionM[0] - bodyCenterM[0]) / 1e3,
        (query.sourcePositionM[1] - bodyCenterM[1]) / 1e3,
        (query.sourcePositionM[2] - bodyCenterM[2]) / 1e3,
      ];
      const covers: CoverSeen[] = query.occluders
        .filter(o => o.id !== query.sourceId)
        .map(o => ({
          at: [
            (o.positionM[0] - bodyCenterM[0]) / 1e3,
            (o.positionM[1] - bodyCenterM[1]) / 1e3,
            (o.positionM[2] - bodyCenterM[2]) / 1e3,
          ],
          radiusKm: o.radiusM / 1e3,
        }));
      const lit = lightAt(
        [query.observerNormal[0], query.observerNormal[1], query.observerNormal[2]],
        bodyRadiusKm,
        {
          at: srcFromCenterKm,
          radiusKm: Math.max(1e-6, query.sourceRadiusM / 1e3),
          flux: [1, 1, 1],
          limb: [0.45, 0.45, 0.45],
          strips: query.occluders.length <= 4 ? STRIPS : COARSE_STRIPS,
        },
        covers,
        query.horizonSine ?? 0,
      );
      const share = Math.min(1, Math.max(0, lit.share[0]));
      let hiddenBehind: string | undefined;
      if (share <= 0) {
        const upSin = dotVec(query.observerNormal, dir);
        if (upSin <= (query.horizonSine ?? 0)) {
          hiddenBehind = 'observer-horizon';
        } else {
          hiddenBehind = query.occluders.find(o => o.id !== query.sourceId)?.id ?? 'occluder';
        }
      }
      return {
        visibleShare: share,
        effectiveDirection: lit.dir,
        angularHalfWidthRad: lit.width,
        ...(hiddenBehind ? { hiddenBehind } : {}),
      };
    }

    let visible = 1;
    let mainBlocker: string | undefined;
    for (const occ of query.occluders) {
      if (occ.id === query.sourceId) continue;
      const toOcc = subVec(occ.positionM, query.observerPositionM);
      const along = dotVec(toOcc, dir);
      if (along <= 0 || along >= distM) continue;
      const perp2 = Math.max(0, dotVec(toOcc, toOcc) - along * along);
      const perp = Math.sqrt(perp2);
      const occAng = Math.asin(Math.min(1, occ.radiusM / Math.hypot(along, perp)));
      const sepAng = Math.atan2(perp, along);
      if (sepAng >= halfWidth + occAng) continue;
      if (occAng >= halfWidth + sepAng) {
        visible = 0;
        mainBlocker = occ.id;
        break;
      }
      const srcSolid = Math.max(1e-18, halfWidth * halfWidth);
      const blocked = Math.min(1, (occAng * occAng) / srcSolid);
      visible = Math.max(0, visible - blocked);
      if (visible <= 0) mainBlocker = occ.id;
    }
    return {
      visibleShare: visible,
      effectiveDirection: dir,
      angularHalfWidthRad: halfWidth,
      ...(visible <= 0 && mainBlocker ? { hiddenBehind: mainBlocker } : {}),
    };
  },
};

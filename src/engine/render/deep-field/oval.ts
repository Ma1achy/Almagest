import type { Vector3 } from '../../../core/physics/light/sunlight';
import { FlatScene, type FlatPoint, Shape } from '../debug-picture/scene';
import type { AuroralOval } from '../../../makers/cosmos/magnetism/face';
import { basisAround, unit3, addOffset } from './basis';

export interface OvalDrawOptions {
  readonly centerM?: Vector3;
  readonly starDirection?: Vector3;
  readonly segments?: number;
}

export interface OvalDrawCounts {
  readonly triangles: number;
  readonly lines: number;
  readonly marks: number;
}

export function drawAuroralOval(
  out: Pick<FlatScene, 'line' | 'triangle' | 'mark'>,
  frame: number,
  oval: AuroralOval,
  radiusM: number,
  options: OvalDrawOptions = {},
): OvalDrawCounts {
  if (!oval.present) return { triangles: 0, lines: 0, marks: 0 };
  const center: Vector3 = options.centerM ?? [0, 0, 0];
  const segs = Math.max(16, options.segments ?? 48);
  const altR = radiusM + oval.peakAltitudeKm * 1e3;

  const ribbonColour = oval.airSpecies === 'hydrogen'
    ? 0x8ce058ff
    : oval.airSpecies === 'air'
      ? 0x8c68f542
      : 0x8cff9254;
  const edgeColour = oval.airSpecies === 'hydrogen'
    ? 0xffe878ff
    : oval.airSpecies === 'air'
      ? 0xff78ff52
      : 0xffffa868;

  let triangles = 0;
  let lines = 0;
  let marks = 0;

  if (oval.kind === 'global-oval') {
    const [e1, e2, axis] = basisAround(oval.magneticAxis);
    const sunDir = unit3(options.starDirection ?? [1, 0, 0]);
    const antiSun: Vector3 = [-sunDir[0], -sunDir[1], -sunDir[2]];
    const antiX = antiSun[0] * e1[0] + antiSun[1] * e1[1] + antiSun[2] * e1[2];
    const antiY = antiSun[0] * e2[0] + antiSun[1] * e2[1] + antiSun[2] * e2[2];
    const antiLen = Math.hypot(antiX, antiY);
    const shiftX = antiLen > 1e-6 ? (antiX / antiLen) * ((oval.antisunwardShiftDeg * Math.PI) / 180) : 0;
    const shiftY = antiLen > 1e-6 ? (antiY / antiLen) * ((oval.antisunwardShiftDeg * Math.PI) / 180) : 0;

    const inRad = (oval.polewardColatitudeDeg * Math.PI) / 180;
    const midRad = (oval.centerColatitudeDeg * Math.PI) / 180;
    const outRad = (oval.equatorwardColatitudeDeg * Math.PI) / 180;

    for (const hemi of [1, -1] as const) {
      const ringPoint = (colatRad: number, az: number): FlatPoint => {
        const xLocal = Math.sin(colatRad) * Math.cos(az) + shiftX;
        const yLocal = Math.sin(colatRad) * Math.sin(az) + shiftY;
        const zLocal = hemi * Math.cos(colatRad);
        const d = unit3([
          xLocal * e1[0] + yLocal * e2[0] + zLocal * axis[0],
          xLocal * e1[1] + yLocal * e2[1] + zLocal * axis[1],
          xLocal * e1[2] + yLocal * e2[2] + zLocal * axis[2],
        ]);
        return addOffset(center, d[0] * altR, d[1] * altR, d[2] * altR);
      };

      for (let i = 0; i < segs; i++) {
        const az0 = (2 * Math.PI * i) / segs;
        const az1 = (2 * Math.PI * (i + 1)) / segs;
        const pIn0 = ringPoint(inRad, az0);
        const pIn1 = ringPoint(inRad, az1);
        const pMid0 = ringPoint(midRad, az0);
        const pMid1 = ringPoint(midRad, az1);
        const pOut0 = ringPoint(outRad, az0);
        const pOut1 = ringPoint(outRad, az1);

        out.triangle(frame, pIn0, pOut0, pOut1, ribbonColour);
        out.triangle(frame, pIn0, pOut1, pIn1, ribbonColour);
        triangles += 2;

        out.line(frame, pIn0, pIn1, edgeColour);
        out.line(frame, pMid0, pMid1, 0xffffffff);
        out.line(frame, pOut0, pOut1, edgeColour);
        lines += 3;
      }
    }
  } else if (oval.kind === 'crustal-patches') {
    const patchSegs = 16;
    for (const patch of oval.crustalPatches) {
      const [p1, p2, pAxis] = basisAround(patch.centerDir);
      const rAng = patch.angularRadiusRad;
      for (let i = 0; i < patchSegs; i++) {
        const a0 = (2 * Math.PI * i) / patchSegs;
        const a1 = (2 * Math.PI * (i + 1)) / patchSegs;
        const pt = (ang: number, az: number): FlatPoint => {
          const s = Math.sin(ang);
          const c = Math.cos(ang);
          const d: Vector3 = [
            s * (Math.cos(az) * p1[0] + Math.sin(az) * p2[0]) + c * pAxis[0],
            s * (Math.cos(az) * p1[1] + Math.sin(az) * p2[1]) + c * pAxis[1],
            s * (Math.cos(az) * p1[2] + Math.sin(az) * p2[2]) + c * pAxis[2],
          ];
          return addOffset(center, d[0] * altR, d[1] * altR, d[2] * altR);
        };
        const cPt = pt(0, 0);
        const e0 = pt(rAng, a0);
        const e1Pt = pt(rAng, a1);
        out.triangle(frame, cPt, e0, e1Pt, ribbonColour);
        out.line(frame, e0, e1Pt, edgeColour);
        triangles++;
        lines++;
      }
    }
  }

  for (const fp of oval.moonFootprints) {
    for (const footDir of [fp.northFootDir, fp.southFootDir]) {
      if (!footDir) continue;
      const p = addOffset(center, footDir[0] * altR, footDir[1] * altR, footDir[2] * altR);
      out.mark(frame, p[0], p[1], p[2], 0xffff78ff, 8, 4, Shape.diamond, 0.03 * radiusM);
      marks++;
    }
  }

  return { triangles, lines, marks };
}

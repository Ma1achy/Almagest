import type { Vector3 } from '../../core/light/sunlight';
import { rotateZ } from '../../makers/field/harmonics';
import {
  traceFieldLine,
  type AuroralOval,
  type FieldLevel,
  type FieldModel,
  type MoonCouplingInput,
} from '../../makers/field/face';
import type { InsideProfile, MatterKind } from '../../makers/inside/face';
import { FlatScene, Shape, type FlatPoint } from '../debug-picture/scene';

// source: ABGR 32-bit packed flat colours (0xAABBGGRR) per physical interior substance
export const MATTER_FLAT_COLOUR: Readonly<Record<MatterKind, number>> = {
  'iron-nickel': 0xffb8d4e8,
  'iron-alloy': 0xff5ca0f0,
  'silicate-perovskite': 0xff3658c4,
  'silicate-rock': 0xff447a9e,
  'basalt-granite': 0xff6e7682,
  'water-ocean': 0xffd4781c,
  'ice-ih': 0xfff8ebd2,
  'high-pressure-ice': 0xffe0b878,
  'metallic-hydrogen': 0xffd088b4,
  'molecular-hydrogen': 0xff88b4e8,
  'cloud-deck': 0xffb6dcf5,
  'hydrogen-plasma': 0xff48b8ff,
  'helium-core': 0xff70ecff,
  'carbon-oxygen-degenerate': 0xfff5e6c8,
  'neutron-crust': 0xffd8c4b0,
  'nuclear-pasta': 0xffb078e0,
  'neutron-superfluid': 0xffff68a8,
  'vacuum-horizon': 0xff18141c,
};

export interface CoreCutOptions {
  readonly centerM?: Vector3;
  readonly arcSegments?: number;
  readonly showWireGlobe?: boolean;
}

export interface CoreCutCounts {
  readonly triangles: number;
  readonly lines: number;
  readonly zonesDrawn: number;
}

function addOffset(center: Vector3, x: number, y: number, z: number): FlatPoint {
  return [center[0] + x, center[1] + y, center[2] + z];
}

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
}

function cross3(a: Vector3, b: Vector3): Vector3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function basisAround(axis: Vector3): readonly [Vector3, Vector3, Vector3] {
  const n = unit3(axis);
  const ref: Vector3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = unit3(cross3(ref, n));
  const e2 = cross3(n, e1);
  return [e1, e2, n];
}

export function drawCoreCut(
  out: FlatScene,
  frame: number,
  profile: InsideProfile,
  options: CoreCutOptions = {},
): CoreCutCounts {
  const center: Vector3 = options.centerM ?? [0, 0, 0];
  const segs = Math.max(8, options.arcSegments ?? 24);
  const meanR = Math.max(1e-3, profile.shape.meanRadiusM);
  const eqScale = profile.shape.equatorialRadiusM / meanR;
  const polScale = profile.shape.polarRadiusM / meanR;

  let triangles = 0;
  let lines = 0;
  let zonesDrawn = 0;

  const pointOnMeridian = (r: number, thetaFromNorth: number, azimuthRad: number): FlatPoint => {
    const sinT = Math.sin(thetaFromNorth);
    const cosT = Math.cos(thetaFromNorth);
    const rho = r * eqScale * sinT;
    return addOffset(center, rho * Math.cos(azimuthRad), rho * Math.sin(azimuthRad), r * polScale * cosT);
  };

  const pointOnEquator = (r: number, azimuthRad: number): FlatPoint =>
    addOffset(center, r * eqScale * Math.cos(azimuthRad), r * eqScale * Math.sin(azimuthRad), 0);

  for (const zone of profile.zones) {
    const rIn = Math.max(0, zone.innerRadiusM);
    const rOut = zone.outerRadiusM;
    if (rOut <= rIn) continue;
    zonesDrawn++;
    const colour = MATTER_FLAT_COLOUR[zone.matter];

    for (const cutAzimuth of [0, 0.5 * Math.PI]) {
      for (let i = 0; i < segs; i++) {
        const th0 = (Math.PI * i) / segs;
        const th1 = (Math.PI * (i + 1)) / segs;
        const out0 = pointOnMeridian(rOut, th0, cutAzimuth);
        const out1 = pointOnMeridian(rOut, th1, cutAzimuth);
        if (rIn <= 1e-6 * meanR) {
          out.triangle(frame, center, out0, out1, colour);
          triangles++;
        } else {
          const in0 = pointOnMeridian(rIn, th0, cutAzimuth);
          const in1 = pointOnMeridian(rIn, th1, cutAzimuth);
          out.triangle(frame, in0, out0, out1, colour);
          out.triangle(frame, in0, out1, in1, colour);
          triangles += 2;
        }
        out.line(frame, out0, out1, 0xb8ffffff);
        lines++;
      }
    }

    const eqSegs = Math.max(6, Math.floor(segs / 2));
    for (let i = 0; i < eqSegs; i++) {
      const az0 = (0.5 * Math.PI * i) / eqSegs;
      const az1 = (0.5 * Math.PI * (i + 1)) / eqSegs;
      const out0 = pointOnEquator(rOut, az0);
      const out1 = pointOnEquator(rOut, az1);
      if (rIn <= 1e-6 * meanR) {
        out.triangle(frame, center, out0, out1, colour);
        triangles++;
      } else {
        const in0 = pointOnEquator(rIn, az0);
        const in1 = pointOnEquator(rIn, az1);
        out.triangle(frame, in0, out0, out1, colour);
        out.triangle(frame, in0, out1, in1, colour);
        triangles += 2;
      }
      out.line(frame, out0, out1, 0xb8ffffff);
      lines++;
    }
  }

  if (options.showWireGlobe !== false) {
    const wireColour = 0x58e2e8f0;
    const latRings = [-0.35 * Math.PI, 0, 0.35 * Math.PI];
    for (const lat of latRings) {
      const th = 0.5 * Math.PI - lat;
      const spanSteps = segs * 2;
      for (let i = 0; i < spanSteps; i++) {
        const az0 = 0.5 * Math.PI + (1.5 * Math.PI * i) / spanSteps;
        const az1 = 0.5 * Math.PI + (1.5 * Math.PI * (i + 1)) / spanSteps;
        out.line(frame, pointOnMeridian(meanR, th, az0), pointOnMeridian(meanR, th, az1), wireColour);
        lines++;
      }
    }
  }

  return { triangles, lines, zonesDrawn };
}

export interface FieldLinesDrawOptions {
  readonly centerM?: Vector3;
  readonly level?: FieldLevel;
  readonly azimuthCount?: number;
  readonly lShells?: readonly number[];
  readonly maxRadiusM?: number;
  readonly moons?: readonly MoonCouplingInput[];
}

export interface FieldLinesDrawCounts {
  readonly lineCount: number;
  readonly segmentCount: number;
  readonly closedCount: number;
  readonly openCount: number;
}

export function drawFieldLines(
  out: FlatScene,
  frame: number,
  model: FieldModel,
  options: FieldLinesDrawOptions = {},
): FieldLinesDrawCounts {
  if (model.regime === 'none') {
    return { lineCount: 0, segmentCount: 0, closedCount: 0, openCount: 0 };
  }
  const center: Vector3 = options.centerM ?? [0, 0, 0];
  const level: FieldLevel = options.level ?? 'all-poles';
  const rM = model.radiusM;
  const seeds: { readonly pt: Vector3; readonly colourOverride?: number }[] = [];

  if (model.regime === 'crustal-patches') {
    for (const patch of model.subsurfaceDipoles.slice(0, 16)) {
      const dir = rotateZ(unit3(patch.positionM), model.rotationAngleRad);
      seeds.push({ pt: [dir[0] * rM * 1.03, dir[1] * rM * 1.03, dir[2] * rM * 1.03], colourOverride: 0xffe8a838 });
    }
  } else {
    const [e1, e2, axis] = basisAround(model.dipoleAxis);
    const azCount = Math.max(4, options.azimuthCount ?? 8);
    const shells = options.lShells ?? [1.8, 3.6];

    for (const lShell of shells) {
      const rStart = lShell * rM;
      if (rStart >= model.outerBoundaryRadiusM * 0.96) continue;
      for (let k = 0; k < azCount; k++) {
        const az = (2 * Math.PI * k) / azCount;
        seeds.push({
          pt: [
            rStart * (Math.cos(az) * e1[0] + Math.sin(az) * e2[0]),
            rStart * (Math.cos(az) * e1[1] + Math.sin(az) * e2[1]),
            rStart * (Math.cos(az) * e1[2] + Math.sin(az) * e2[2]),
          ],
        });
      }
    }

    for (const poleSign of [1, -1] as const) {
      const colat = 0.20;
      const sinC = Math.sin(colat);
      const cosC = Math.cos(colat) * poleSign;
      const polarAz = Math.max(4, Math.floor(azCount / 2));
      for (let k = 0; k < polarAz; k++) {
        const az = (2 * Math.PI * k) / polarAz;
        const dir: Vector3 = [
          sinC * (Math.cos(az) * e1[0] + Math.sin(az) * e2[0]) + cosC * axis[0],
          sinC * (Math.cos(az) * e1[1] + Math.sin(az) * e2[1]) + cosC * axis[1],
          sinC * (Math.cos(az) * e1[2] + Math.sin(az) * e2[2]) + cosC * axis[2],
        ];
        seeds.push({ pt: [dir[0] * rM * 1.04, dir[1] * rM * 1.04, dir[2] * rM * 1.04] });
      }
    }
    const buried = (model.star?.poles ?? []).filter(pole => Math.hypot(...pole.at) < 1);
    for (const pole of [...buried].sort((a, b) => Math.abs(b.q) - Math.abs(a.q)).slice(0, 10)) {
      const dir = rotateZ(unit3(pole.at), model.rotationAngleRad);
      seeds.push({ pt: [dir[0] * rM * 1.04, dir[1] * rM * 1.04, dir[2] * rM * 1.04], colourOverride: 0xff50d8ff });
    }
  }

  for (const moon of options.moons ?? []) {
    seeds.push({ pt: moon.positionM, colourOverride: 0xffff58f0 });
  }

  let lineCount = 0;
  let segmentCount = 0;
  let closedCount = 0;
  let openCount = 0;

  for (const seed of seeds) {
    const traced = traceFieldLine(model, seed.pt, {
      level,
      maxRadiusM: options.maxRadiusM,
      sampleCount: 48,
      maxSteps: 360,
    });
    if (!traced.ok || traced.value.pointsM.length < 2) continue;
    lineCount++;
    const line = traced.value;
    if (line.topology === 'closed') closedCount++;
    else openCount++;

    const colour = seed.colourOverride
      ?? (line.topology === 'closed'
        ? 0xfffae048
        : line.topology === 'open-north'
          ? 0xff5c8aff
          : 0xffff9848);

    for (let i = 0; i < line.pointsM.length - 1; i++) {
      const a = line.pointsM[i]!;
      const b = line.pointsM[i + 1]!;
      out.line(
        frame,
        addOffset(center, a[0], a[1], a[2]),
        addOffset(center, b[0], b[1], b[2]),
        colour,
      );
      segmentCount++;
    }
  }

  return { lineCount, segmentCount, closedCount, openCount };
}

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
  out: FlatScene,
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

export function drawDeepFieldDebug(
  out: FlatScene,
  frame: number,
  view: 'cut' | 'lines' | 'oval' | 'all',
  data: {
    readonly profile: InsideProfile;
    readonly field: FieldModel;
    readonly oval?: AuroralOval;
    readonly centerM?: Vector3;
    readonly starDirection?: Vector3;
    readonly moons?: readonly MoonCouplingInput[];
  },
) {
  const cut = view === 'cut' || view === 'all'
    ? drawCoreCut(out, frame, data.profile, { centerM: data.centerM })
    : { triangles: 0, lines: 0, zonesDrawn: 0 };
  const fieldLines = view === 'lines' || view === 'all'
    ? drawFieldLines(out, frame, data.field, { centerM: data.centerM, moons: data.moons })
    : { lineCount: 0, segmentCount: 0, closedCount: 0, openCount: 0 };
  const oval = (view === 'oval' || view === 'all') && data.oval
    ? drawAuroralOval(out, frame, data.oval, data.profile.shape.meanRadiusM, {
        centerM: data.centerM,
        starDirection: data.starDirection,
      })
    : { triangles: 0, lines: 0, marks: 0 };
  return { cut, fieldLines, oval };
}

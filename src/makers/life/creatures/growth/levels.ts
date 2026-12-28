import { cos, sin } from '../../../../core/math/det';
import type { Skeleton } from '../../../shared/skeleton/index';
import type { BoneSegment, FleshMass, GrownBody, Vec3 } from './types';

export type BodyLevelName = 'mark' | 'axes' | 'coarse' | 'fine';

export interface BodyMarkLevel {
  readonly level: 'mark';
  readonly speciesId: string;
  readonly individualId: string;
  readonly playerVisible: boolean;
  readonly centerM: Vec3;
  readonly radiusM: number;
  readonly colorRgb: Vec3;
  readonly errorM: number;
}

export interface BodyAxesLevel {
  readonly level: 'axes';
  readonly speciesId: string;
  readonly individualId: string;
  readonly skeleton: Skeleton;
  readonly segmentEndsM: Float32Array;
  readonly segmentRadiiM: Float32Array;
  readonly errorM: number;
}

export interface BodyMeshLevel {
  readonly level: 'coarse' | 'fine';
  readonly speciesId: string;
  readonly individualId: string;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly positionsM: Float32Array;
  readonly normals: Float32Array;
  readonly colorsRgb: Float32Array;
  readonly jointIndices: Uint16Array;
  readonly indices: Uint32Array;
  readonly inwardBiasM: number;
  readonly errorM: number;
}

export type BodyLevelOutput = BodyMarkLevel | BodyAxesLevel | BodyMeshLevel;

export interface BodyLevelsBundle {
  readonly speciesId: string;
  readonly individualId: string;
  readonly mark: BodyMarkLevel;
  readonly axes: BodyAxesLevel;
  readonly coarse: BodyMeshLevel;
  readonly fine: BodyMeshLevel;
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm3(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1];
}

function basisAround(axisDir: Vec3): readonly [Vec3, Vec3] {
  const upRef: Vec3 = Math.abs(axisDir[2]) < 0.88 ? [0, 0, 1] : [1, 0, 0];
  const u = norm3(cross3(upRef, axisDir));
  const v = norm3(cross3(axisDir, u));
  return [u, v];
}

interface MeshBuilder {
  readonly pos: number[];
  readonly nrm: number[];
  readonly col: number[];
  readonly jnt: number[];
  readonly idx: number[];
}

function addTaperedCapsule(
  mb: MeshBuilder,
  startM: Vec3,
  endM: Vec3,
  rStartM: number,
  rEndM: number,
  radialSides: number,
  lengthRings: number,
  inwardScale: number,
  colorRgb: Vec3,
  jointIndex: number,
): void {
  const delta = sub3(endM, startM);
  const segLen = Math.hypot(delta[0], delta[1], delta[2]);
  const dir: Vec3 = segLen > 1e-7 ? [delta[0] / segLen, delta[1] / segLen, delta[2] / segLen] : [0, 0, 1];
  const [u, v] = basisAround(dir);
  const baseVert = mb.pos.length / 3;

  const pushVertex = (p: Vec3, n: Vec3) => {
    mb.pos.push(p[0], p[1], p[2]);
    mb.nrm.push(n[0], n[1], n[2]);
    mb.col.push(colorRgb[0], colorRgb[1], colorRgb[2]);
    mb.jnt.push(jointIndex);
  };

  const r0 = Math.max(1e-4, rStartM * inwardScale);
  const r1 = Math.max(1e-4, rEndM * inwardScale);

  pushVertex(
    [startM[0] - dir[0] * r0 * 0.45, startM[1] - dir[1] * r0 * 0.45, startM[2] - dir[2] * r0 * 0.45],
    [-dir[0], -dir[1], -dir[2]],
  );

  for (let ring = 0; ring <= lengthRings; ring++) {
    const t = ring / lengthRings;
    const cx = startM[0] + delta[0] * t;
    const cy = startM[1] + delta[1] * t;
    const cz = startM[2] + delta[2] * t;
    const belly = 1 + 0.10 * sin(Math.PI * t);
    const r = (r0 + (r1 - r0) * t) * belly;
    for (let s = 0; s < radialSides; s++) {
      const ang = (2 * Math.PI * s) / radialSides;
      const ca = cos(ang);
      const sa = sin(ang);
      const nx = u[0] * ca + v[0] * sa;
      const ny = u[1] * ca + v[1] * sa;
      const nz = u[2] * ca + v[2] * sa;
      pushVertex([cx + nx * r, cy + ny * r, cz + nz * r], [nx, ny, nz]);
    }
  }

  const tipCapIdx = mb.pos.length / 3;
  pushVertex(
    [endM[0] + dir[0] * r1 * 0.45, endM[1] + dir[1] * r1 * 0.45, endM[2] + dir[2] * r1 * 0.45],
    dir,
  );

  const firstRingStart = baseVert + 1;
  for (let s = 0; s < radialSides; s++) {
    const nextS = (s + 1) % radialSides;
    mb.idx.push(baseVert, firstRingStart + nextS, firstRingStart + s);
  }

  for (let ring = 0; ring < lengthRings; ring++) {
    const rowA = firstRingStart + ring * radialSides;
    const rowB = rowA + radialSides;
    for (let s = 0; s < radialSides; s++) {
      const nextS = (s + 1) % radialSides;
      mb.idx.push(rowA + s, rowA + nextS, rowB + nextS);
      mb.idx.push(rowA + s, rowB + nextS, rowB + s);
    }
  }

  const lastRingStart = firstRingStart + lengthRings * radialSides;
  for (let s = 0; s < radialSides; s++) {
    const nextS = (s + 1) % radialSides;
    mb.idx.push(tipCapIdx, lastRingStart + s, lastRingStart + nextS);
  }
}

function addEllipsoidMass(
  mb: MeshBuilder,
  flesh: FleshMass,
  latBands: number,
  lonSides: number,
  inwardScale: number,
  colorRgb: Vec3,
  jointIndex: number,
): void {
  const rx = Math.max(1e-4, flesh.radiiM[0] * inwardScale);
  const ry = Math.max(1e-4, flesh.radiiM[1] * inwardScale);
  const rz = Math.max(1e-4, flesh.radiiM[2] * inwardScale);
  const cx = flesh.centerM[0];
  const cy = flesh.centerM[1];
  const cz = flesh.centerM[2];

  const southIdx = mb.pos.length / 3;
  mb.pos.push(cx, cy, cz - rz);
  mb.nrm.push(0, 0, -1);
  mb.col.push(colorRgb[0], colorRgb[1], colorRgb[2]);
  mb.jnt.push(jointIndex);

  for (let b = 1; b < latBands; b++) {
    const phi = -0.5 * Math.PI + (Math.PI * b) / latBands;
    const cp = cos(phi);
    const sp = sin(phi);
    for (let s = 0; s < lonSides; s++) {
      const theta = (2 * Math.PI * s) / lonSides;
      const ct = cos(theta);
      const st = sin(theta);
      const n = norm3([(cp * ct) / rx, (cp * st) / ry, sp / rz]);
      mb.pos.push(cx + rx * cp * ct, cy + ry * cp * st, cz + rz * sp);
      mb.nrm.push(n[0], n[1], n[2]);
      mb.col.push(colorRgb[0], colorRgb[1], colorRgb[2]);
      mb.jnt.push(jointIndex);
    }
  }

  const northIdx = mb.pos.length / 3;
  mb.pos.push(cx, cy, cz + rz);
  mb.nrm.push(0, 0, 1);
  mb.col.push(colorRgb[0], colorRgb[1], colorRgb[2]);
  mb.jnt.push(jointIndex);

  const firstBand = southIdx + 1;
  for (let s = 0; s < lonSides; s++) {
    const nextS = (s + 1) % lonSides;
    mb.idx.push(southIdx, firstBand + nextS, firstBand + s);
  }
  for (let b = 0; b < latBands - 2; b++) {
    const rowA = firstBand + b * lonSides;
    const rowB = rowA + lonSides;
    for (let s = 0; s < lonSides; s++) {
      const nextS = (s + 1) % lonSides;
      mb.idx.push(rowA + s, rowA + nextS, rowB + nextS);
      mb.idx.push(rowA + s, rowB + nextS, rowB + s);
    }
  }
  const lastBand = firstBand + (latBands - 2) * lonSides;
  for (let s = 0; s < lonSides; s++) {
    const nextS = (s + 1) % lonSides;
    mb.idx.push(northIdx, lastBand + s, lastBand + nextS);
  }
}

function buildBodyMeshAtRung(body: GrownBody, level: 'coarse' | 'fine', errorM: number): BodyMeshLevel {
  const mb: MeshBuilder = { pos: [], nrm: [], col: [], jnt: [], idx: [] };
  const jointIdxById = new Map<string, number>();
  body.joints.forEach((j, idx) => jointIdxById.set(j.id, idx));

  const isCoarse = level === 'coarse';
  const radialSides = isCoarse ? 6 : 14;
  const lengthRings = isCoarse ? 2 : 5;
  // source: SEAMLESS.md "Coarse lies under fine": inscribed polygon chord cos(pi / N_coarse) = cos(pi/6) = 0.866; scaling coarse radii by 0.85 guarantees every coarse solid point lies strictly inside the fine 14-gon envelope
  const inwardScale = isCoarse ? 0.84 : 1.0;
  const meanRadiusM = body.bones.reduce((s, b) => s + 0.5 * (b.radiusStartM + b.radiusEndM), 0) / Math.max(1, body.bones.length);
  const inwardBiasM = isCoarse ? meanRadiusM * (1 - inwardScale) : 0;

  const minBoneLenForCoarse = body.boundingRadiusM * 0.05;
  const activeBones: readonly BoneSegment[] = isCoarse
    ? body.bones.filter((b, i) => i === 0 || b.lengthM >= minBoneLenForCoarse || b.role === 'trunk' || b.role === 'leg' || b.role === 'stem')
    : body.bones;

  for (const bone of activeBones) {
    const jIdx = jointIdxById.get(bone.jointFromId) ?? 0;
    const inflate = bone.role === 'trunk' ? 1.32 : bone.role === 'leg' || bone.role === 'arm' ? 1.15 : 1.04;
    const color = bone.role === 'bough' && body.kind === 'plant' ? body.coat.primaryRgb : body.coat.primaryRgb;
    addTaperedCapsule(
      mb,
      bone.startM,
      bone.endM,
      bone.radiusStartM * inflate,
      bone.radiusEndM * inflate,
      radialSides,
      lengthRings,
      inwardScale,
      color,
      jIdx,
    );
  }

  for (const fl of body.flesh) {
    if (fl.role !== 'foliage' && fl.role !== 'fat' && fl.role !== 'float-gas') continue;
    const jIdx = jointIdxById.get(fl.attachedJointId) ?? 0;
    const col = fl.role === 'foliage' ? body.coat.secondaryRgb : body.coat.primaryRgb;
    addEllipsoidMass(
      mb,
      fl,
      isCoarse ? 4 : 8,
      isCoarse ? 6 : 12,
      inwardScale,
      col,
      jIdx,
    );
  }

  if (!isCoarse) {
    for (const sense of body.senses) {
      if (sense.kind !== 'eye' || sense.apertureRadiusM <= 0) continue;
      const hostIdx = jointIdxById.get(sense.jointId) ?? 0;
      const hostBone = body.bones.find(b => b.jointToId === sense.jointId || b.jointFromId === sense.jointId);
      const anchor = hostBone ? hostBone.endM : [0, 0, body.heightM * 0.75] as Vec3;
      const eyeCenter: Vec3 = [anchor[0] + sense.offsetM[0], anchor[1] + sense.offsetM[1], anchor[2] + sense.offsetM[2]];
      addEllipsoidMass(
        mb,
        {
          id: sense.id,
          attachedJointId: sense.jointId,
          centerM: eyeCenter,
          radiiM: [sense.apertureRadiusM, sense.apertureRadiusM, sense.apertureRadiusM],
          massKg: 0,
          densityKgM3: body.material.densityKgM3,
          role: 'organ',
          cause: sense.cause,
        },
        6,
        8,
        1.0,
        [0.06, 0.06, 0.07],
        hostIdx,
      );
    }
  }

  return {
    level,
    speciesId: body.speciesId,
    individualId: body.individualId,
    vertexCount: mb.pos.length / 3,
    triangleCount: mb.idx.length / 3,
    positionsM: Float32Array.from(mb.pos),
    normals: Float32Array.from(mb.nrm),
    colorsRgb: Float32Array.from(mb.col),
    jointIndices: Uint16Array.from(mb.jnt),
    indices: Uint32Array.from(mb.idx),
    inwardBiasM,
    errorM,
  };
}

export function bodyLevelsOf(body: GrownBody): BodyLevelsBundle {
  const markErrorM = Math.max(0.04, body.boundingRadiusM);
  const axesLine = body.axes.levels[Math.min(1, body.axes.levels.length - 1)] ?? body.axes.levels[0]!;
  const axesErrorM = Math.min(markErrorM * 0.55, Math.max(0.015, axesLine.errorM || markErrorM * 0.4));
  const coarseErrorM = Math.min(axesErrorM * 0.45, Math.max(0.004, markErrorM * 0.12));

  const mark: BodyMarkLevel = {
    level: 'mark',
    speciesId: body.speciesId,
    individualId: body.individualId,
    playerVisible: body.playerVisible,
    centerM: [0, 0, body.heightM * 0.5],
    radiusM: body.boundingRadiusM,
    colorRgb: body.coat.primaryRgb,
    errorM: markErrorM,
  };

  const axes: BodyAxesLevel = {
    level: 'axes',
    speciesId: body.speciesId,
    individualId: body.individualId,
    skeleton: body.axes,
    segmentEndsM: axesLine.ends,
    segmentRadiiM: axesLine.radiiM,
    errorM: axesErrorM,
  };

  const coarse = buildBodyMeshAtRung(body, 'coarse', coarseErrorM);
  const fine = buildBodyMeshAtRung(body, 'fine', 0);

  return {
    speciesId: body.speciesId,
    individualId: body.individualId,
    mark,
    axes,
    coarse,
    fine,
  };
}

export interface ThingLevelFormRecipe {
  readonly kind: 'grown-body';
  readonly levels: readonly BodyLevelName[];
  radiusOf(body: GrownBody): number;
  buildLevel(body: GrownBody, level: BodyLevelName): BodyLevelOutput;
}

export const BODY_THING_LEVEL_RECIPE: ThingLevelFormRecipe = {
  kind: 'grown-body',
  levels: ['mark', 'axes', 'coarse', 'fine'],
  radiusOf: body => body.boundingRadiusM,
  buildLevel: (body, level) => {
    const all = bodyLevelsOf(body);
    return all[level];
  },
};

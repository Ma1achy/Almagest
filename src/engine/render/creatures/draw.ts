import type { Frame } from '../../../core/physics/frames/coordinates';
import { FlatScene, Shape as MarkShape } from '../debug-picture/scene';
import { gap as solidGap, type Shape as EngineContactShape } from '../../simulate/solid/geometry/shapes';
import type {
  BoneSegment,
  ContactSolid,
  FleshMass,
  GrownBody,
  UnpickedBodySheet,
  Vec3,
} from '../../../makers/life/creatures';

export interface DebugBoneLine {
  readonly boneId: string;
  readonly role: BoneSegment['role'];
  readonly startM: Vec3;
  readonly endM: Vec3;
  readonly colourRgba: number;
  readonly cause: string;
}

export interface DebugMassBall {
  readonly massId: string;
  readonly role: FleshMass['role'] | 'sense';
  readonly centerM: Vec3;
  readonly diameterM: number;
  readonly massKg: number;
  readonly colourRgba: number;
  readonly cause: string;
}

export interface BodyDebugDrawing {
  readonly speciesId: string;
  readonly individualId: string;
  readonly drawn: boolean;
  readonly boneLines: readonly DebugBoneLine[];
  readonly massBalls: readonly DebugMassBall[];
}

function packRgba(r: number, g: number, b: number, a = 1): number {
  const clampByte = (v: number) => Math.min(255, Math.max(0, Math.round(v * 255)));
  return ((clampByte(r) | (clampByte(g) << 8) | (clampByte(b) << 16) | (clampByte(a) << 24)) >>> 0);
}

const BONE_ROLE_COLOUR: Readonly<Record<BoneSegment['role'], number>> = {
  trunk: packRgba(0.92, 0.88, 0.72),
  neck: packRgba(0.86, 0.78, 0.56),
  head: packRgba(0.96, 0.92, 0.82),
  leg: packRgba(0.38, 0.82, 0.95),
  arm: packRgba(0.45, 0.92, 0.65),
  wing: packRgba(0.62, 0.76, 0.98),
  fin: packRgba(0.28, 0.74, 0.88),
  tail: packRgba(0.76, 0.66, 0.52),
  horn: packRgba(0.96, 0.68, 0.34),
  stem: packRgba(0.66, 0.48, 0.28),
  bough: packRgba(0.46, 0.74, 0.34),
  root: packRgba(0.52, 0.36, 0.24),
  rib: packRgba(0.78, 0.74, 0.68),
  digit: packRgba(0.32, 0.66, 0.78),
};

const FLESH_ROLE_COLOUR: Readonly<Record<FleshMass['role'], number>> = {
  trunk: packRgba(0.84, 0.38, 0.34, 0.85),
  muscle: packRgba(0.90, 0.28, 0.26, 0.85),
  organ: packRgba(0.76, 0.32, 0.78, 0.9),
  fat: packRgba(0.92, 0.82, 0.36, 0.8),
  'float-gas': packRgba(0.42, 0.86, 0.92, 0.7),
  wood: packRgba(0.58, 0.40, 0.24, 0.85),
  foliage: packRgba(0.24, 0.68, 0.26, 0.85),
  shell: packRgba(0.82, 0.76, 0.66, 0.9),
  stone: packRgba(0.45, 0.44, 0.42, 0.9),
};

function addOffset(p: Vec3, off: Vec3): Vec3 {
  return [p[0] + off[0], p[1] + off[1], p[2] + off[2]];
}

export function drawBodyDebugIntoFlatScene(
  scene: FlatScene,
  body: GrownBody,
  options: {
    readonly space?: number | Frame;
    readonly offsetM?: Vec3;
    readonly includeSenses?: boolean;
  } = {},
): BodyDebugDrawing {
  if (!body.playerVisible) {
    return {
      speciesId: '',
      individualId: '',
      drawn: false,
      boneLines: [],
      massBalls: [],
    };
  }

  const frameIdx = typeof options.space === 'number'
    ? options.space
    : options.space
      ? scene.space(options.space)
      : 0;
  const offset = options.offsetM ?? [0, 0, 0];
  const boneLines: DebugBoneLine[] = [];
  const massBalls: DebugMassBall[] = [];

  for (const bone of body.bones) {
    const startM = addOffset(bone.startM, offset);
    const endM = addOffset(bone.endM, offset);
    const colour = BONE_ROLE_COLOUR[bone.role];
    scene.line(frameIdx, startM, endM, colour);
    boneLines.push({
      boneId: bone.id,
      role: bone.role,
      startM,
      endM,
      colourRgba: colour,
      cause: bone.cause,
    });
  }

  for (const fl of body.flesh) {
    const centerM = addOffset(fl.centerM, offset);
    const meanRadiusM = (fl.radiiM[0] + fl.radiiM[1] + fl.radiiM[2]) / 3;
    const diameterM = Math.max(0.008, meanRadiusM * 2);
    const colour = FLESH_ROLE_COLOUR[fl.role];
    scene.mark(frameIdx, centerM[0], centerM[1], centerM[2], colour, 6, 2, MarkShape.disc, diameterM);
    massBalls.push({
      massId: fl.id,
      role: fl.role,
      centerM,
      diameterM,
      massKg: fl.massKg,
      colourRgba: colour,
      cause: fl.cause,
    });
  }

  if (options.includeSenses ?? true) {
    const senseColour = packRgba(0.98, 0.92, 0.24, 0.95);
    for (const s of body.senses) {
      const hostBone = body.bones.find(b => b.jointToId === s.jointId || b.jointFromId === s.jointId);
      const anchor = hostBone ? hostBone.endM : [0, 0, body.heightM * 0.8] as Vec3;
      const centerM = addOffset([anchor[0] + s.offsetM[0], anchor[1] + s.offsetM[1], anchor[2] + s.offsetM[2]], offset);
      const diameterM = Math.max(0.006, s.apertureRadiusM * 2);
      scene.mark(frameIdx, centerM[0], centerM[1], centerM[2], senseColour, 5, 2, MarkShape.diamond, diameterM);
      massBalls.push({
        massId: s.id,
        role: 'sense',
        centerM,
        diameterM,
        massKg: 0,
        colourRgba: senseColour,
        cause: s.cause,
      });
    }
  }

  return {
    speciesId: body.speciesId,
    individualId: body.individualId,
    drawn: true,
    boneLines,
    massBalls,
  };
}

export function drawSheetIntoFlatScene(
  scene: FlatScene,
  sheet: UnpickedBodySheet,
  space: number | Frame = 0,
): readonly BodyDebugDrawing[] {
  const frameIdx = typeof space === 'number' ? space : scene.space(space);
  const gridColour = packRgba(0.32, 0.35, 0.40, 0.5);
  const out: BodyDebugDrawing[] = [];

  for (const cell of sheet.cells) {
    if (!cell.body.playerVisible) continue;
    const half = sheet.cellSpacingM * 0.45;
    const cx = cell.offsetM[0];
    const cy = cell.offsetM[1];
    scene.line(frameIdx, [cx - half, cy - half, 0], [cx + half, cy - half, 0], gridColour);
    scene.line(frameIdx, [cx + half, cy - half, 0], [cx + half, cy + half, 0], gridColour);
    scene.line(frameIdx, [cx + half, cy + half, 0], [cx - half, cy + half, 0], gridColour);
    scene.line(frameIdx, [cx - half, cy + half, 0], [cx - half, cy - half, 0], gridColour);
    out.push(drawBodyDebugIntoFlatScene(scene, cell.body, { space: frameIdx, offsetM: cell.offsetM }));
  }
  return out;
}

export function toEngineContactShapes(solids: readonly ContactSolid[]): readonly EngineContactShape[] {
  return solids;
}

export function contactDistanceAtM(solids: readonly ContactSolid[], pointM: [number, number, number]): number {
  let nearest = Infinity;
  for (const s of solids) {
    const d = solidGap(s, pointM);
    if (d < nearest) nearest = d;
  }
  return nearest;
}

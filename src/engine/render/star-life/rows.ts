import { Table } from '../../../core/memory/table';
import { PHYSICS } from '../../../makers/life/star-life/constants';
import { SHADOW } from '../../../makers/life/star-life/flight/arc';
import { SPARK, SparkRows, sparkStateAt } from '../../../makers/life/star-life/flight/spark';
import {
  ArcRows,
  CLOTH_LOOK,
  CLOTHS_FROM,
  HIGH_CHROMOSPHERE_SHARE,
  PETROVA_FILTER,
  QUARRY_CLEAN_CLOUD_K,
  arcUniformFloats,
  cellThermalInFilter,
  inFilter,
  spreads,
  type LineFilter,
  type PetrovaEye,
  type PetrovaScene,
} from '../../../makers/life/star-life/growth/filter';
import { POINTS } from '../../../makers/life/star-life/growth/strand';
import type { Vec3 } from '../../../makers/life/star-life/growth/surface-noise';
import { CLOTH, NET, VEIL } from '../../../makers/life/star-life/growth/veil';
import type { Moment } from '../../../universe/time/clock';

export { ArcRows, SparkRows };

// source: cloud/star-life petrova.ts BLUR = 0.72 px and SPARKS = 32768 cap.
export const STRAND_BLUR_PX = 0.72;
export const MAX_SPARKS = 32768;

export const StrandRows = new Table('STRAND', {
  right: ['x', 'y', 'z', 'focal'],
  up: ['x', 'y', 'z', 'points'],
  ahead: ['x', 'y', 'z', 'pad'],
  eye: ['x', 'y', 'z', 'pad'],
  size: ['width', 'height', 'blur', 'pad'],
} as const);

export const SkyRows = new Table('SKY', {
  right: ['x', 'y', 'z', 'focal'],
  up: ['x', 'y', 'z', 'pad'],
  ahead: ['x', 'y', 'z', 'pad'],
  size: ['width', 'height', 'pad0', 'pad1'],
} as const);

export const VeilRows = new Table('VEIL', {
  right: ['x', 'y', 'z', 'focal'],
  up: ['x', 'y', 'z', 'wide'],
  ahead: ['x', 'y', 'z', 'high'],
  eye: ['x', 'y', 'z', 'near'],
  shine: ['out', 'back', 'days', 'points'],
  hour: ['a', 'b', 'c', 'pad'],
  share: ['a', 'b', 'c', 'mean'],
  net: ['rows', 'cols', 'cloths', 'numbers'],
  flow: ['way', 'blaze', 'out', 'back'],
} as const);

export const PetrovaRows = new Table('PETROVA', {
  right: ['x', 'y', 'z', 'focal'],
  up: ['x', 'y', 'z', 'levels'],
  ahead: ['x', 'y', 'z', 'core'],
  world: ['x', 'y', 'z', 'radius'],
  sunward: ['x', 'y', 'z', 'hides'],
  star: ['x', 'y', 'z', 'radius'],
  heat: ['star', 'cloud', 'crowd', 'exposure'],
  size: ['width', 'height', 'share', 'key'],
  glare: 3,
  glow: 3,
  colour: ['green', 'blue', 'core', 'exposure'],
  halo: ['green', 'blue', 'blendAt', 'strength'],
  cold: ['r', 'g', 'b', 'grain'],
  cloth: ['near', 'key', 'share', 'most'],
  layer: ['floor', 'toe', 'glow', 'exposure'],
  over: ['lineOnly', 'pad1', 'pad2', 'behind'],
  many: ['pad3', 'pad4', 'pad5', 'sparks'],
  clothGlow: 3,
  cloud: 3,
  sparkGlow: ['a', 'b', 'c', 'ground'],
} as const);

export function veilBlendAt(nearRadii: number): number {
  return 1 - Math.min(1, Math.max(0, (nearRadii - CLOTHS_FROM[0]) / (CLOTHS_FROM[1] - CLOTHS_FROM[0])));
}

export function arcRows(
  eye: PetrovaEye,
  scene: PetrovaScene,
  made: { readonly shine: ArrayLike<number> },
  now: Moment,
  epoch: Moment,
  clothBlend = 0,
  lineFilter: LineFilter = PETROVA_FILTER,
): Float32Array<ArrayBuffer> {
  return arcUniformFloats(eye, scene, made, now, epoch, clothBlend, lineFilter);
}

export function strandRows(eye: PetrovaEye, blurPx: number = STRAND_BLUR_PX): Float32Array<ArrayBuffer> {
  const [right, up, ahead] = eye.rows;
  return StrandRows.write({
    right: { x: right[0], y: right[1], z: right[2], focal: eye.focal },
    up: { x: up[0], y: up[1], z: up[2], points: POINTS },
    ahead: { x: ahead[0], y: ahead[1], z: ahead[2], pad: 0 },
    eye: { x: eye.eye[0], y: eye.eye[1], z: eye.eye[2], pad: 0 },
    size: { width: eye.width, height: eye.height, blur: blurPx, pad: 0 },
  });
}

export function skyRows(
  axes: readonly [Vec3, Vec3, Vec3],
  focalPx: number,
  widthPx: number,
  heightPx: number,
): Float32Array<ArrayBuffer> {
  const [right, up, ahead] = axes;
  return SkyRows.write({
    right: { x: right[0], y: right[1], z: right[2], focal: focalPx },
    up: { x: up[0], y: up[1], z: up[2], pad: 0 },
    ahead: { x: ahead[0], y: ahead[1], z: ahead[2], pad: 0 },
    size: { width: widthPx, height: heightPx, pad0: 0, pad1: 0 },
  });
}

export function veilRows(
  eye: PetrovaEye,
  arcFloats: Float32Array,
  nearBlend: number,
  wayLengthRadii: number,
  flowParams: { readonly out: number; readonly back: number; readonly days: number; readonly radiusM: number },
  clothCount: number,
): Float32Array<ArrayBuffer> {
  // source: cloud/star-life petrova.ts veilRows: cloth spans 2 radii across less thin borders (1.65).
  const [right, up, ahead] = eye.rows;
  const meanSpeedMps = wayLengthRadii * flowParams.radiusM / (flowParams.days * PHYSICS.dayS);
  const flowScale = (cellsPerS: number): number =>
    cellsPerS * SHADOW / (2 * meanSpeedMps * flowParams.radiusM * 1.65);
  const buf = new Float32Array(4 * VeilRows.rows);
  VeilRows.writeSome({
    right: { x: right[0], y: right[1], z: right[2], focal: eye.focal },
    up: { x: up[0], y: up[1], z: up[2], wide: eye.width / 2 },
    ahead: { x: ahead[0], y: ahead[1], z: ahead[2], high: eye.height / 2 },
    eye: { x: eye.eye[0], y: eye.eye[1], z: eye.eye[2], near: nearBlend },
    net: { rows: NET.rows, cols: NET.cols, cloths: clothCount, numbers: CLOTH.rows },
    flow: { way: wayLengthRadii, blaze: VEIL.blaze, out: flowScale(flowParams.out), back: flowScale(flowParams.back) },
  }, buf);
  buf.set(arcFloats.subarray(ArcRows.float('shine'), 4 * ArcRows.rows), VeilRows.float('shine'));
  return buf;
}

export function sparkRows(
  eyeM: Vec3,
  axes: readonly [Vec3, Vec3, Vec3],
  focalPx: number,
  widthPx: number,
  heightPx: number,
  flowDir: Vec3,
  inside01: number,
  elapsed: Moment,
  stepS = 0,
): Float32Array<ArrayBuffer> {
  return sparkStateAt(eyeM, axes, focalPx, widthPx, heightPx, flowDir, inside01, elapsed, stepS).packedFloats;
}

export function petrovaRows(
  eye: PetrovaEye,
  scene: PetrovaScene,
  nearBlend = 0,
  inside01 = 0,
  lineFilter: LineFilter = PETROVA_FILTER,
): Float32Array<ArrayBuffer> {
  const [right, up, ahead] = eye.rows;
  const offset = (pt: Vec3): Vec3 => [pt[0] - eye.eye[0], pt[1] - eye.eye[1], pt[2] - eye.eye[2]];
  const worldRel = offset(scene.world);
  const starRel = offset([0, 0, 0]);
  const worldDist = Math.hypot(scene.world[0], scene.world[1], scene.world[2]);
  const spread = spreads(eye.width, eye.height, eye.focal, lineFilter);
  const clothGlow = spreads(eye.width, eye.height, eye.focal, { ...lineFilter, blurs: CLOTH_LOOK.blurs }).glow;
  const cloudGlow = spreads(eye.width, eye.height, eye.focal, { ...lineFilter, blurs: CLOTH_LOOK.within.cloud }).glow;
  const scaledCloud = Float32Array.from(cloudGlow, weight => weight * inside01);
  const crowdHeat = cellThermalInFilter(lineFilter);
  const worldRelDist = Math.hypot(worldRel[0], worldRel[1], worldRel[2]);
  const xyz = (v: Vec3) => ({ x: v[0], y: v[1], z: v[2] });
  return PetrovaRows.write({
    right: { ...xyz(right), focal: eye.focal },
    up: { ...xyz(up), levels: spread.levels },
    ahead: { ...xyz(ahead), core: spread.core },
    world: { ...xyz(worldRel), radius: scene.worldRadius },
    sunward: {
      x: -scene.world[0] / Math.max(worldDist, 1e-12),
      y: -scene.world[1] / Math.max(worldDist, 1e-12),
      z: -scene.world[2] / Math.max(worldDist, 1e-12),
      hides: Number(worldRelDist < worldDist),
    },
    star: { ...xyz(starRel), radius: 1 },
    heat: {
      star: inFilter(scene.kelvin * HIGH_CHROMOSPHERE_SHARE, lineFilter) * (1 - scene.cover) + scene.cover * crowdHeat,
      cloud: inFilter(QUARRY_CLEAN_CLOUD_K, lineFilter),
      crowd: crowdHeat,
      exposure: lineFilter.heat,
    },
    size: { width: eye.width, height: eye.height, share: lineFilter.share, key: lineFilter.key },
    glare: spread.glare,
    glow: spread.glow,
    colour: { green: lineFilter.hue.thin[0], blue: lineFilter.hue.thin[1], core: lineFilter.core, exposure: lineFilter.exposure },
    halo: { green: lineFilter.hue.thick[0], blue: lineFilter.hue.thick[1], blendAt: lineFilter.hue.from, strength: lineFilter.glow },
    cold: { r: lineFilter.rest[0], g: lineFilter.rest[1], b: lineFilter.rest[2], grain: lineFilter.grain },
    cloth: {
      near: nearBlend,
      key: CLOTH_LOOK.key + (CLOTH_LOOK.within.key - CLOTH_LOOK.key) * inside01,
      share: CLOTH_LOOK.share,
      most: CLOTH_LOOK.most,
    },
    layer: {
      floor: CLOTH_LOOK.floor + (CLOTH_LOOK.within.floor - CLOTH_LOOK.floor) * inside01,
      toe: CLOTH_LOOK.toe,
      glow: CLOTH_LOOK.glow,
      exposure: CLOTH_LOOK.exposure,
    },
    over: {
      lineOnly: lineFilter.lineOnly ? 1 : 0,
      pad1: 0,
      pad2: 0,
      behind: 1 + (CLOTH_LOOK.within.behind - 1) * inside01,
    },
    many: { pad3: 0, pad4: 0, pad5: 0, sparks: SPARK.most },
    clothGlow,
    cloud: scaledCloud,
    // source: cloud/star-life petrova.ts sparkGlow mip shares (.10, .08, .06).
    sparkGlow: { a: 0.10, b: 0.08, c: 0.06, ground: CLOTH_LOOK.within.ground * inside01 },
  });
}

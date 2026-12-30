import { failed, succeeded, type Result } from '../../../core/result';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import {
  PI,
  TAU,
  chance01,
  clamp,
  dcos,
  dsin,
  dtanh,
  qEulerZyx,
  qTurn,
  vAdd,
  vCross,
  vDot,
  vLen,
  vScale,
  vSub,
  vUnit,
  type Vec3,
} from '../../../makers/shared/motion/det';
import { oscillatorResponse, vogelWindPush } from '../../../makers/shared/motion/law.twin';
import type { EnvironmentSpec } from '../../../makers/shared/motion/record';
import type { WindField } from '../../../makers/shared/motion/wind';
import type { MotionLevel, SurfaceGridState } from './reach';

export type ClothPinMode = 'top' | 'left' | 'corners' | 'rim';

export interface ClothSpec {
  readonly id: string;
  readonly originM: Vec3;
  readonly yawRad: number;
  readonly pitchRad?: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly cols: number;
  readonly rows: number;
  readonly pinMode: ClothPinMode;
  readonly arealMassKgM2: number;
  readonly bendingStiffnessNm: number;
  readonly dampingRatio: number;
  readonly seed: number;
}

export interface ClothLevelChoice {
  readonly level: MotionLevel;
  readonly cols: number;
  readonly rows: number;
  readonly waveCount: number;
  readonly errorM: number;
}

export interface ClothMeshState extends SurfaceGridState {
  readonly uvs: Float32Array;
  readonly oscillatorModes: number;
}

export interface ClothOptions {
  readonly level?: MotionLevel;
  readonly distanceM?: number;
  readonly focalPx?: number;
  readonly maxErrorPx?: number;
}

export type ClothFault = { readonly kind: 'outside-law'; readonly law: 'cloth'; readonly says: string };

export function chooseClothLevel(
  spec: ClothSpec,
  distanceM: number,
  focalPx: number,
  maxErrorPx = 1.0,
): ClothLevelChoice {
  const dist = Math.max(0.05, distanceM);
  const spanM = Math.max(spec.widthM, spec.heightM);
  const rippleM = 0.08 * spanM;
  const fullPx = (0.015 * spanM * focalPx) / dist;
  const coarsePx = (rippleM * focalPx) / dist;
  if (coarsePx <= maxErrorPx) {
    return {
      level: 'mark',
      cols: Math.max(2, Math.min(spec.cols, 4)),
      rows: Math.max(2, Math.min(spec.rows, 4)),
      waveCount: 2,
      errorM: rippleM,
    };
  }
  if (fullPx <= maxErrorPx) {
    return {
      level: 'coarse',
      cols: Math.max(3, Math.ceil(spec.cols * 0.5)),
      rows: Math.max(3, Math.ceil(spec.rows * 0.5)),
      waveCount: 6,
      errorM: 0.025 * spanM,
    };
  }
  return {
    level: 'full',
    cols: spec.cols,
    rows: spec.rows,
    waveCount: 16,
    errorM: 0,
  };
}

function pinFreedom(pinMode: ClothPinMode, u: number, v: number): number {
  switch (pinMode) {
    case 'top': return v;
    case 'left': return u;
    case 'corners': return 16 * u * (1 - u) * v * (1 - v);
    case 'rim': return clamp(4 * Math.min(u, 1 - u) * Math.min(v, 1 - v), 0, 1);
  }
}

// source: Shelley & Zhang 2011, Annu. Rev. Fluid Mech. 43:449; Vogel 1989, J. Exp. Bot. 40:941.
export function evaluateClothVertex(
  spec: ClothSpec,
  wind: WindField,
  gravityMps2: number,
  airDensityKgM3: number,
  t: Moment,
  u: number,
  v: number,
  maxWaves = 16,
): [number, number, number] {
  const rot = qEulerZyx(spec.yawRad, spec.pitchRad ?? 0, 0);
  const free = pinFreedom(spec.pinMode, u, v);
  const restLocal: Vec3 = spec.pinMode === 'left'
    ? [u * spec.widthM, 0, (0.5 - v) * spec.heightM]
    : [(u - 0.5) * spec.widthM, 0, -v * spec.heightM];
  const restWorld = vAdd(spec.originM, qTurn(restLocal, rot));
  if (free <= 1e-6) return [restWorld[0], restWorld[1], restWorld[2]];

  const spanM = spec.pinMode === 'left' ? spec.widthM : spec.heightM;
  const weightNPerM2 = Math.max(1e-3, spec.arealMassKgM2 * Math.max(0.05, gravityMps2));
  const meanPush = vogelWindPush(wind.meanMps);
  const windForceNPerM2: Vec3 = [
    0.5 * airDensityKgM3 * meanPush[0]!,
    0.5 * airDensityKgM3 * meanPush[1]!,
    0.5 * airDensityKgM3 * meanPush[2]!,
  ];
  const gravityForceNPerM2: Vec3 = [0, 0, -weightNPerM2];
  const totalForce = vAdd(windForceNPerM2, gravityForceNPerM2);
  const forceMag = Math.max(1e-4, vLen(totalForce));
  const drapeDir = vUnit(totalForce, [0, 0, -1]);

  const pinLocal: Vec3 = spec.pinMode === 'left'
    ? [0, 0, (0.5 - v) * spec.heightM]
    : spec.pinMode === 'top'
      ? [(u - 0.5) * spec.widthM, 0, 0]
      : restLocal;
  const pinWorld = vAdd(spec.originM, qTurn(pinLocal, rot));
  const sheetNormal = qTurn([0, 1, 0], rot);

  let basePos: [number, number, number];
  if (spec.pinMode === 'left' || spec.pinMode === 'top') {
    const reachM = free * spanM;
    basePos = vAdd(pinWorld, drapeDir, reachM);
  } else {
    const billowM = 0.28 * spanM * dtanh((vLen(windForceNPerM2) / weightNPerM2) * 0.45) * free;
    const windDir = vUnit(windForceNPerM2, sheetNormal);
    basePos = vAdd(restWorld, windDir, billowM);
  }

  const tensionNPerM = Math.max(0.05, forceMag * spanM * 0.5 + spec.bendingStiffnessNm * 12);
  const waveSpeedMps = Math.sqrt(tensionNPerM / Math.max(1e-3, spec.arealMassKgM2));
  const fundamentalHz = clamp(waveSpeedMps / Math.max(0.15, 2 * spanM), 0.35, 14);

  const transverseAxis = vUnit(
    vCross(drapeDir, [0, 0, 1]),
    vUnit(vCross(drapeDir, [1, 0, 0]), sheetNormal),
  );
  const activeWaves = Math.min(wind.waves.length, Math.max(1, maxWaves));
  const travelCoord = spec.pinMode === 'left' ? u * spec.widthM : v * spec.heightM;
  const crossCoord = spec.pinMode === 'left' ? v * spec.heightM : u * spec.widthM;

  let flapM = 0;
  let liftM = 0;
  const windRatio = clamp(vLen(windForceNPerM2) / (weightNPerM2 + 0.5 * vLen(windForceNPerM2)), 0, 1);

  for (let wIdx = 0; wIdx < activeWaves; wIdx++) {
    const wave = wind.waves[wIdx]!;
    const modeN = (wIdx % 3) + 1;
    const resp = oscillatorResponse(wave.omegaRadPerS, fundamentalHz * modeN, spec.dampingRatio);
    const gain = Math.min(resp[0]!, 8);
    const delay = resp[1]!;
    const waveNum = (TAU * modeN) / Math.max(0.2, 1.35 * spanM);
    const timeAng = TAU * phase(t, wave.turnRate);
    const spatial = wave.waveVecRadPerM[0] * pinWorld[0] + wave.waveVecRadPerM[1] * pinWorld[1];
    const ampSpeed = vLen([wave.amplitudeMps[0], wave.amplitudeMps[1], 0]);
    const modeAmpM = (0.085 * spanM * gain * ampSpeed) / (Math.max(1, wind.speedMps) * modeN * modeN);
    const arg = spatial + waveNum * travelCoord - timeAng + wave.phase0Rad + delay;
    flapM += modeAmpM * dsin(arg) * (0.85 + 0.15 * dcos(PI * (crossCoord / Math.max(0.1, spanM)) + wIdx));
    liftM += 0.25 * modeAmpM * dcos(arg + 0.7);
  }

  const selfHz = clamp((0.28 * Math.max(0.5, wind.speedMps)) / Math.max(0.15, spanM), 0.6, 12);
  const selfPh = TAU * (phase(t, rate(1 / selfHz)) + chance01(spec.seed, 'motion.cloth-ph', 0));
  const selfWave = (TAU * travelCoord) / Math.max(0.15, 0.85 * spanM);
  const selfAmpM = 0.115 * spanM * windRatio * free * free;
  flapM += selfAmpM * dsin(selfWave - selfPh);

  const bendScale = free * free;
  const maxDeflectM = 0.52 * spanM * free;
  const clampedFlap = maxDeflectM * dtanh((flapM * bendScale) / Math.max(1e-5, maxDeflectM));
  const clampedLift = 0.5 * maxDeflectM * dtanh((liftM * bendScale) / Math.max(1e-5, maxDeflectM));

  let out = vAdd(vAdd(basePos, transverseAxis, clampedFlap), [0, 0, 1], clampedLift);
  if (spec.pinMode === 'left' || spec.pinMode === 'top') {
    const reachM = free * spanM;
    const fromPin = vSub(out, pinWorld);
    const dist = vLen(fromPin);
    if (dist > 1e-6) {
      out = vAdd(pinWorld, vScale(fromPin, reachM / dist));
    }
  }
  return [out[0], out[1], out[2]];
}

export function evaluateClothAt(
  spec: ClothSpec,
  wind: WindField,
  env: EnvironmentSpec,
  t: Moment,
  options: ClothOptions = {},
): Result<ClothMeshState, ClothFault> {
  if (!(spec.widthM > 0 && spec.heightM > 0 && spec.cols >= 2 && spec.rows >= 2 && spec.arealMassKgM2 > 0)) {
    return failed({ kind: 'outside-law', law: 'cloth', says: 'Supply positive cloth dimensions, grid >= 2x2 and positive areal mass.' });
  }
  const choice: ClothLevelChoice = options.level
    ? {
        level: options.level,
        cols: options.level === 'mark' ? Math.max(2, Math.min(spec.cols, 4)) : options.level === 'coarse' ? Math.max(3, Math.ceil(spec.cols * 0.5)) : spec.cols,
        rows: options.level === 'mark' ? Math.max(2, Math.min(spec.rows, 4)) : options.level === 'coarse' ? Math.max(3, Math.ceil(spec.rows * 0.5)) : spec.rows,
        waveCount: options.level === 'mark' ? 2 : options.level === 'coarse' ? 6 : 16,
        errorM: options.level === 'full' ? 0 : (options.level === 'coarse' ? 0.025 : 0.08) * Math.max(spec.widthM, spec.heightM),
      }
    : options.distanceM !== undefined && options.focalPx !== undefined
      ? chooseClothLevel(spec, options.distanceM, options.focalPx, options.maxErrorPx)
      : { level: 'full', cols: spec.cols, rows: spec.rows, waveCount: 16, errorM: 0 };

  const { cols, rows, waveCount, level, errorM } = choice;
  const g = Math.max(0.05, env.gravityMps2);
  const rho = Math.max(0, env.airDensityKgM3 ?? 1.225);
  const vertexCount = cols * rows;
  const positionsM = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const idx = r * cols + c;
      const pos = evaluateClothVertex(spec, wind, g, rho, t, u, v, waveCount);
      positionsM[3 * idx] = pos[0];
      positionsM[3 * idx + 1] = pos[1];
      positionsM[3 * idx + 2] = pos[2];
      uvs[2 * idx] = u;
      uvs[2 * idx + 1] = v;
    }
  }

  const readPos = (c: number, r: number): Vec3 => {
    const i = 3 * (r * cols + c);
    return [positionsM[i]!, positionsM[i + 1]!, positionsM[i + 2]!];
  };
  for (let r = 0; r < rows; r++) {
    const r0 = Math.max(0, r - 1), r1 = Math.min(rows - 1, r + 1);
    for (let c = 0; c < cols; c++) {
      const c0 = Math.max(0, c - 1), c1 = Math.min(cols - 1, c + 1);
      const du = vSub(readPos(c1, r), readPos(c0, r));
      const dv = vSub(readPos(c, r1), readPos(c, r0));
      const nrm = vUnit(vCross(dv, du), [0, 1, 0]);
      const o = 3 * (r * cols + c);
      normals[o] = nrm[0];
      normals[o + 1] = nrm[1];
      normals[o + 2] = nrm[2];
    }
  }

  const usedModes = Math.min(wind.waves.length, waveCount);
  const dotCheck = vDot([normals[0]!, normals[1]!, normals[2]!], [normals[0]!, normals[1]!, normals[2]!]);
  if (!(dotCheck > 0)) {
    return failed({ kind: 'outside-law', law: 'cloth', says: 'Cloth surface collapsed to a degenerate normal.' });
  }
  return succeeded({
    id: spec.id,
    level,
    cols,
    rows,
    positionsM,
    normals,
    uvs,
    workVertices: vertexCount,
    oscillatorModes: usedModes,
    errorM,
  });
}

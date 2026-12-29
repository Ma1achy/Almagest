import {
  cameraPlace,
  defaultCamera,
  flyBy,
  mat3ToQuat,
  ride,
  type CameraState,
  type FlightFrames,
} from '../core/camera';
import { PC_PER_KM, convert, convertVector, settle, type Frame, type FramePosition } from '../core/frames';
import { TOP_SCALES, gasScaleM } from '../photometric/body/air';
import { AU_M, systemFrames, twoSuns, type BodyScene, type Sphere } from '../photometric/body/scene';
import type { V3 } from '../photometric/body/light';
import { MILKY_WAY_KPC_PER_UNIT } from '../photometric/milky-way';
import { flightFrames } from '../photometric/scene/frames';
import { filmMoment, seconds, type Moment } from '../universe/clock';

import { cross, dot } from '../photometric/body/land/noise';

const M_PER_PC = 1e3 / PC_PER_KM;
const START_HEIGHT_M = 38e3 * M_PER_PC;

export type FlightStage =
  | 'galaxy outside'
  | 'into disc'
  | 'star system'
  | 'planet orbit'
  | 'atmosphere'
  | 'ground'
  | 'walk';

export interface FlightOptions {
  start?: Moment;
  fps?: number;
  descentFrames?: number;
  walkFrames?: number;
  walkMetres?: number;
  eyeHeightM?: number;
  width?: number;
  height?: number;
  fovYDeg?: number;
  kpcPerUnit?: number;
}

export interface FlightStep {
  index: number;
  totalFrames: number;
  moment: Moment;
  elapsedS: number;
  stage: FlightStage;
  frameId: string;
  distanceToGroundM: number;
  walkedM: number;
  underGround: V3;
  terrainM: number;
}

const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const mix = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function smooth5(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (10 + t * (-15 + 6 * t));
}

function easeFlight(u: number): number {
  const t = Math.min(1, Math.max(0, u));
  return 0.35 * t + 0.65 * t * t * (3 - 2 * t);
}

export function overHorizon(eye: V3, radiusM: number, ahead: V3, below: number): [V3, V3, V3] {
  const up = unit(eye), d = Math.hypot(...eye);
  const level = unit(add(ahead, up, -dot(ahead, up)));
  const a = below - Math.acos(Math.min(1, radiusM / d));
  const look = add(level.map(x => x * Math.cos(a)) as V3, up, Math.sin(a));
  const upTilt = add(up.map(x => x * Math.cos(a)) as V3, level, -Math.sin(a));
  const back = look.map(x => -x) as V3;
  const right = unit(cross(back, upTilt));
  return [right, cross(back, right), back];
}

function lookRows(look: V3, upHint: V3): [V3, V3, V3] {
  const back = unit(look).map(x => -x) as V3;
  const up = add(upHint, back, -dot(upHint, back));
  const right = unit(cross(back, unit(up)));
  return [right, cross(back, right), back];
}

function stageForFlight(heightM: number, walkedM: number, aboveAir: boolean): FlightStage {
  if (walkedM > 0) return 'walk';
  if (heightM > 12e3 * M_PER_PC) return 'galaxy outside';
  if (heightM > 5 * M_PER_PC) return 'into disc';
  if (heightM > 0.05 * AU_M) return 'star system';
  if (aboveAir) return 'planet orbit';
  if (heightM > 25) return 'atmosphere';
  return 'ground';
}

export interface FlightPath {
  readonly scene: BodyScene;
  readonly world: Sphere;
  readonly totalFrames: number;
  readonly fps: number;
  readonly descentFrames: number;
  readonly walkFrames: number;
  readonly walkMetres: number;
  readonly eyeHeightM: number;
  frames(): FlightFrames;
  groundFrame(): Frame;
  step(camera: CameraState, index: number): FlightStep;
  createCamera(): CameraState;
}

export function createFlightPath(options: FlightOptions = {}): FlightPath {
  const start = options.start ?? 0n;
  const fps = options.fps ?? 30;
  const descentFrames = options.descentFrames ?? 180;
  const walkFrames = options.walkFrames ?? 180;
  const totalFrames = descentFrames + walkFrames;
  const walkMetres = options.walkMetres ?? 100;
  const eyeHeightM = options.eyeHeightM ?? 1.7;
  const width = options.width ?? 1920;
  const height = options.height ?? 1080;
  const fovYDeg = options.fovYDeg ?? 60;
  const kpcPerUnit = options.kpcPerUnit ?? MILKY_WAY_KPC_PER_UNIT;
  const scene = twoSuns();
  const world = scene.spheres.find(s => s.id === 'world')!;
  const sunA = scene.spheres.find(s => s.id === 'sun a')!;
  const R = world.radiusM, airTop = R + TOP_SCALES * gasScaleM(world.air!, world.gravity!);

  const up0: V3 = unit([-1, 1, 0.5]);
  const toSun0 = unit(add(sunA.position, world.position, -1));
  const sunTangent = unit(add(toSun0, up0, -dot(toSun0, up0)));
  const sideTangent = unit(cross(up0, sunTangent));

  const walkDir: V3 = unit(add(sunTangent, sideTangent, 0.35));

  const outerDirScene: V3 = unit([-0.42, -0.71, 0.565]);

  let currentFrames = flightFrames(kpcPerUnit, systemFrames(scene));
  const solidOf = (fr: FlightFrames) => fr.solid!.find(s => s.frame.id === `${scene.frame.id}/${world.id}`)!;

  const touchdown = filmMoment(start, descentFrames, 1 / fps);
  const end = filmMoment(start, totalFrames, 1 / fps);
  const logNear = Math.log10(5e7);
  const logFar = Math.log10(5e10);
  const logGalLo = Math.log10(4e3 * M_PER_PC);
  const logGalHi = Math.log10(START_HEIGHT_M);

  function plannedAt(moment: Moment, fr: FlightFrames) {
    const elapsedS = Math.max(0, seconds(moment - start));
    const onGroundWalk = moment >= touchdown;
    const u = Math.min(1, elapsedS / seconds(touchdown - start));
    const heightM = onGroundWalk
      ? eyeHeightM
      : START_HEIGHT_M * (eyeHeightM / START_HEIGHT_M) ** easeFlight(u);
    const walkedM = onGroundWalk && walkFrames > 0
      ? walkMetres * easeFlight(seconds(moment - touchdown) / seconds(end - touchdown))
      : 0;

    const solid = solidOf(fr), ground = solid.ground;
    const leadM = onGroundWalk ? 0 : Math.min(0.32 * (heightM - eyeHeightM), 0.42 * R);
    const arcRad = (walkedM - walkMetres / 2 - leadM) / R;
    const uGround = unit(add(up0.map(x => x * Math.cos(arcRad)) as V3, walkDir, Math.sin(arcRad)));
    const aheadGround = unit(add(walkDir.map(x => x * Math.cos(arcRad)) as V3, up0, -Math.sin(arcRad)));

    const logH = Math.log10(Math.max(heightM, 1e-3));
    const farShare = smooth5((logH - logNear) / (logFar - logNear));
    const dirGround = farShare <= 0
      ? uGround
      : unit(mix(uGround, unit(convertVector(outerDirScene, fr.scene, ground) as V3), farShare));

    const rGround = R + solid.height!(dirGround);
    const d = rGround + heightM;
    const posInGround: FramePosition = {
      frame: ground,
      cell: [0, 0, 0],
      offset: dirGround.map(x => x * d) as V3,
    };
    const placed = settle(posInGround, fr.known);

    const dip = Math.acos(Math.min(1, rGround / d));
    const below = Math.max(dip - (Math.PI / 2 - 0.02), 0.15 * dip - 0.24);
    const nearRowsGround = overHorizon(posInGround.offset, rGround, aheadGround, below);
    const nearRowsScene = nearRowsGround.map(r => unit(convertVector(r, ground, fr.scene) as V3)) as [V3, V3, V3];

    let rowsScene = nearRowsScene;
    if (farShare > 0) {
      const eyeScene = convert(placed, fr.scene).offset as V3;
      const away = convertVector(posInGround.offset, ground, fr.scene);
      const galAimShare = smooth5((logH - logGalLo) / (logGalHi - logGalLo));
      const farRowsScene = lookRows(mix(away, eyeScene, galAimShare).map(x => -x) as V3, [0, 0, 1]);
      if (farShare >= 1) {
        rowsScene = farRowsScene;
      } else {
        const lookBlend = mix(
          nearRowsScene[2].map(x => -x) as V3,
          farRowsScene[2].map(x => -x) as V3,
          farShare,
        );
        const upBlend = mix(
          nearRowsScene[1].map(x => -x) as V3,
          farRowsScene[1].map(x => -x) as V3,
          farShare,
        );
        rowsScene = lookRows(lookBlend, upBlend);
      }
    }

    const flyQuat = mat3ToQuat([...rowsScene[0], ...rowsScene[1], ...rowsScene[2]]);
    return { elapsedS, walkedM, placed, flyQuat };
  }

  function createCamera(): CameraState {
    const cam = defaultCamera(width, height);
    cam.mode = 'fly';
    cam.fovYDeg = fovYDeg;
    cam.focalLength_mm = undefined;
    cam.aim = undefined;
    cam.flyBankRad = 0;
    cam.flyVel = [0, 0, 0];
    return cam;
  }

  function step(camera: CameraState, index: number): FlightStep {
    const clamped = Math.max(0, Math.min(totalFrames, Math.round(index)));
    const moment = filmMoment(start, clamped, 1 / fps);
    scene.time = moment;
    currentFrames = flightFrames(kpcPerUnit, systemFrames(scene));
    const plan = plannedAt(moment, currentFrames);

    camera.mode = 'fly';
    camera.width = width;
    camera.height = height;
    camera.fovYDeg = fovYDeg;
    camera.focalLength_mm = undefined;
    camera.aim = undefined;

    if (clamped === 0 || !camera.place) {
      const flyPos = [...convert(plan.placed, currentFrames.scene).offset] as V3;
      camera.flyPos = flyPos;
      camera.place = { at: plan.placed, flyPos: [...flyPos] };
    } else {
      ride(camera, currentFrames);
      const here = cameraPlace(camera, currentFrames);
      const cur = here.offset;
      const dst = convert(plan.placed, here.frame).offset;
      const delta: V3 = [dst[0] - cur[0], dst[1] - cur[1], dst[2] - cur[2]];
      flyBy(camera, convertVector(delta, here.frame, currentFrames.scene) as V3, currentFrames);
    }
    camera.flyQuat = plan.flyQuat;

    const finalAt = cameraPlace(camera, currentFrames);
    const solid = solidOf(currentFrames);
    const groundOffset = convert(finalAt, solid.ground).offset;
    const radial = Math.hypot(...groundOffset);
    const underGround = unit(groundOffset);
    const terrainM = solid.height!(underGround);
    const distanceToGroundM = radial - R - terrainM;

    return {
      index: clamped,
      totalFrames,
      moment,
      elapsedS: plan.elapsedS,
      stage: stageForFlight(distanceToGroundM, plan.walkedM, radial > airTop),
      frameId: finalAt.frame.id,
      distanceToGroundM,
      walkedM: plan.walkedM,
      underGround,
      terrainM,
    };
  }

  return {
    scene,
    world,
    totalFrames,
    fps,
    descentFrames,
    walkFrames,
    walkMetres,
    eyeHeightM,
    frames: () => currentFrames,
    groundFrame: () => solidOf(currentFrames).ground,
    step,
    createCamera,
  };
}

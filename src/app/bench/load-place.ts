// Loads any benchmark place from the one universe using the engine's own
// functions (openCatalogue, galaxyScene, drawnSeed, StarSystemHost, flightFrames,
// world/groundHeight, Growth.causes) and builds its deterministic camera path.

import { defaultCamera, mat3ToQuat, type CameraState, type FlightFrames } from '../../core/camera';
import { convert, convertVector, settle, type Frame } from '../../core/frames';
import type { StarAt } from '../../names/where';
import { USUAL_UNIVERSE } from '../../names/universe';
import { specOf } from '../../search/find';
import { galaxyScene } from '../../session/galaxy-scene';
import type { SavedSystem } from '../../session/star-system';
import { drawnSeed } from '../../universe/address';
import { keyOf, openCatalogue, type Sky } from '../../universe/catalogue';
import { commonIn } from '../../universe/common';
import { nowIn } from '../../universe/now';
import type { Address, GalaxyRecord } from '../../universe/interface';
import type { StarSystem } from '../../universe/systems/record';
import type { Galaxy } from '../../universe/census/galaxy';
import type { BodyScene } from '../../engine/body/scene';
import { AU_M } from '../../engine/body/scene';
import { world, groundHeight } from '../../kinds/planet/land/relief';
import { faceOf } from '../../core/cube';
import { globeOf } from '../../kinds/planet/living/relief';
import { Growth } from '../../makers/flora/sites/grown';
import { galaxyScale } from '../../makers/galaxy/scene/units';
import type { ObsState, ProceduralGalaxyParams } from '../../makers/galaxy/types';
import { axesOf } from '../../universe/sky';
import { facing, type Rows, type V3 } from '../../ui/travel';
import type { UniversePlace } from './places';
import { resolveStar } from './resolve-star';

/** Minimal session interface required to load a benchmark place (satisfied by RendererSession and unit-test hosts). */
export interface PlaceSession {
  params: ProceduralGalaxyParams;
  camera: CameraState;
  obs: ObsState;
  qualityTier: ProceduralGalaxyParams['qualityTier'];
  clock: { now: bigint };
  starSystem: {
    open(saved: SavedSystem): void;
    close(): void;
    keep(id: string | undefined): void;
    update(): void;
    readonly system: StarSystem | null;
    readonly frame: Frame | null;
    readonly scene: BodyScene | null;
  };
  universe?: { record(where: { galaxy: Address }, eta?: number): Promise<GalaxyRecord> } | null;
  setBodies(scene: BodyScene | null): void;
  setObs(patch: Partial<ObsState>): void;
  setCamera(patch: Partial<CameraState>): void;
  markModelDirty(): void;
  markDirty(): void;
  flightFrames(): FlightFrames;
}

export interface LoadedPlace {
  place: UniversePlace;
  star?: StarAt;
  record: GalaxyRecord;
  start: CameraState;
  to: CameraState;
  cut: CameraState;
  /** Deterministic camera at progress t in [0, 1] along the place's flight path. */
  at(t: number): CameraState;
}

const catalogues = new Map<number, Sky>();
export function sharedCatalogue(seed = USUAL_UNIVERSE): Sky {
  let sky = catalogues.get(seed);
  if (!sky) catalogues.set(seed, sky = openCatalogue({ seed }));
  return sky;
}

const unit = (v: readonly number[]): V3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};
const add = (a: readonly number[], b: readonly number[], k = 1): V3 => [a[0]! + k * b[0]!, a[1]! + k * b[1]!, a[2]! + k * b[2]!];
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function replaceObject<T extends object>(target: T, source: T) {
  for (const key of Object.keys(target) as (keyof T)[]) delete target[key];
  Object.assign(target, structuredClone(source));
}

export function flyPose(width: number, height: number, fov: number, frame: Frame, offset: V3, rows: Rows, frames: FlightFrames, freeZeroG = false): CameraState {
  const at = settle({ frame, cell: [0, 0, 0], offset: [...offset] }, frames.known);
  const flyPos = [...convert(at, frames.scene).offset] as V3;
  return {
    ...defaultCamera(width, height),
    mode: 'fly',
    flyPos,
    place: { at, flyPos: [...flyPos] },
    flyQuat: mat3ToQuat(rows.flat()),
    flyBankRad: 0,
    flyVel: [0, 0, 0],
    fovYDeg: fov,
    freeZeroGFly: freeZeroG,
    goToFlight: null,
    aim: undefined,
  };
}

function orbitPose(width: number, height: number, inclDeg: number, azDeg: number, zoom: number): CameraState {
  return {
    ...defaultCamera(width, height),
    mode: 'orbit',
    inclDeg,
    azDeg,
    paDeg: 0,
    zoom,
    panGal: [0, 0, 0],
    orbitDistance: undefined,
    place: undefined,
    aim: undefined,
    goToFlight: null,
  };
}

function dirFromLatLon(latDeg: number, lonDeg: number): V3 {
  const lat = latDeg * Math.PI / 180, lon = lonDeg * Math.PI / 180;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

/** Orthogonal tangent frame at a surface unit direction `up` (east, north, up). */
function surfaceTangents(up: V3): { east: V3; north: V3 } {
  const pole: V3 = Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const east = unit(cross(pole, up));
  const north = unit(cross(up, east));
  return { east, north };
}

/** Rotate unit vector `v` around unit axis `axis` by `angleRad` (Rodrigues). */
function rotateAround(v: V3, axis: V3, angleRad: number): V3 {
  const c = Math.cos(angleRad), s = Math.sin(angleRad), d = dot(v, axis), k = cross(axis, v);
  return [
    v[0] * c + k[0] * s + axis[0] * d * (1 - c),
    v[1] * c + k[1] * s + axis[1] * d * (1 - c),
    v[2] * c + k[2] * s + axis[2] * d * (1 - c),
  ];
}

/**
 * Loads a benchmark place from the one universe into `session` using the
 * engine's own catalogue, galaxy-scene, star-system, and frame builders,
 * and returns its deterministic camera poses and flight path.
 */
export async function loadUniversePlace(
  session: PlaceSession,
  place: UniversePlace,
  options: { sky?: Pick<Sky, 'recordNow'> } = {},
): Promise<LoadedPlace> {
  const sky = options.sky, { eta } = nowIn(commonIn(session.obs), place.moment);
  const record = sky
    ? sky.recordNow(place.where.galaxy, eta, true)
    : session.universe
      ? await session.universe.record({ galaxy: place.where.galaxy }, eta)
      : sharedCatalogue(place.seed).recordNow(place.where.galaxy, eta, true);

  const galaxyParams = galaxyScene(record.galaxy as Galaxy, drawnSeed(place.seed, record.address), session.qualityTier, record.eta);
  const { width, height } = session.camera;
  const star = place.where.star && resolveStar(place, sky ?? sharedCatalogue(place.seed), commonIn(session.obs));
  if (place.where.star && !star) throw new Error('No star at ' + place.number);

  // Clear previous system and switch the session to this real universe galaxy.
  session.starSystem.close();
  session.setBodies(null);
  session.clock.now = place.moment;
  replaceObject(session.params, galaxyParams);
  session.setObs({
    universeAt: keyOf(place.where.galaxy),
    universeSeed: place.seed === USUAL_UNIVERSE ? undefined : place.seed,
    enableDeepField: true,
    redshiftZ: 0,
    enableForegroundStars: false,
    cirrusStrength: 0,
    enableLensing: false,
  });
  session.markModelDirty();

  const view = place.view;
  const scaleKpc = galaxyScale(session.params);

  // Galaxy & cluster places (no star system).
  if (view.kind === 'disc') {
    const frames = session.flightFrames();
    const poseAt = (u: number): CameraState => {
      const a = view.sweepRad * u;
      const r = view.radiusRd * (1 - 0.12 * u);
      const eye: V3 = [r * Math.cos(a), r * Math.sin(a), view.height];
      const lookTarget: V3 = [0, 0.08 * view.radiusRd * u, 0];
      return flyPose(width, height, view.fov, frames.scene, eye, facing(sub(lookTarget, eye), [0, 0, 1]), frames);
    };
    const cutEye: V3 = [-0.85 * view.radiusRd, 0.65 * view.radiusRd, 0.12];
    const start = poseAt(0), to = poseAt(1);
    const cut = flyPose(width, height, view.fov, frames.scene, cutEye, facing(sub([0, 0, 0], cutEye), [0, 0, 1]), frames);
    session.setCamera(structuredClone(start));
    return { place, record, start, to, cut, at: t => poseAt(clamp01(t)) };
  }

  if (view.kind === 'orbit') {
    const start = orbitPose(width, height, view.inclDeg, view.azDeg, view.zoom);
    const to = orbitPose(width, height, view.toInclDeg, view.toAzDeg, view.toZoom);
    const cut = orbitPose(width, height, view.cutInclDeg, view.cutAzDeg, view.cutZoom);
    const at = (t: number): CameraState => {
      const u = clamp01(t);
      return orbitPose(width, height, mix(view.inclDeg, view.toInclDeg, u), mix(view.azDeg, view.toAzDeg, u), view.zoom * (view.toZoom / view.zoom) ** u);
    };
    session.setCamera(structuredClone(start));
    return { place, record, start, to, cut, at };
  }

  if (view.kind === 'cluster') {
    const frames = session.flightFrames();
    // Convert the universe-frame cluster look direction into the central galaxy's scene axes.
    const gAxes = axesOf(record.axis, record.turn);
    const toScene = (v: readonly number[]): V3 => [dot(gAxes[0], v), dot(gAxes[1], v), dot(gAxes[2], v)];
    const lookScene = unit(toScene(view.lookDir));
    const sideScene = unit(cross(lookScene, Math.abs(lookScene[2]) < 0.85 ? [0, 0, 1] : [1, 0, 0]));
    const upScene = unit(cross(sideScene, lookScene));
    const unitPerMpc = 1000 / scaleKpc;
    const poseAt = (u: number): CameraState => {
      const d = mix(view.startMpc, view.endMpc, u) * unitPerMpc;
      const lateral = 0.08 * view.startMpc * unitPerMpc * Math.sin(Math.PI * u);
      const eye = add(add([0, 0, 0], lookScene, -d), sideScene, lateral);
      return flyPose(width, height, view.fov, frames.scene, eye, facing(sub([0, 0, 0], eye), upScene), frames);
    };
    const cutD = 0.6 * unitPerMpc;
    const cutEye = add(add([0, 0, 0], lookScene, cutD), sideScene, 0.25 * cutD);
    const start = poseAt(0), to = poseAt(1);
    const cut = flyPose(width, height, view.fov, frames.scene, cutEye, facing(sub([0, 0, 0], cutEye), upScene), frames);
    session.setCamera(structuredClone(start));
    return { place, record, start, to, cut, at: t => poseAt(clamp01(t)) };
  }

  // Star-system, planet, ground, and plants places: open the real star system.
  if (!star) throw new Error(`Benchmark place '${place.id}' requires a star address`);
  session.starSystem.open({ ...specOf(star), at: star.at, in: star.in, star: true });
  if (place.where.body) session.starSystem.keep(place.where.body);
  session.starSystem.update();

  const sysFrame = session.starSystem.frame;
  const bodyScene = session.starSystem.scene;
  if (!sysFrame || !bodyScene) throw new Error(`Star system failed to open for place '${place.id}'`);

  if (view.kind === 'system') {
    const frames = session.flightFrames();
    const sun = bodyScene.spheres.find(s => s.id === 'A') ?? bodyScene.spheres[0]!;
    const elev = view.elevDeg * Math.PI / 180;
    const baseDist = view.distAu * AU_M;
    const poseAt = (u: number): CameraState => {
      const az = (view.sweepDeg * u) * Math.PI / 180;
      const dist = baseDist * (1 - 0.22 * u);
      const offset: V3 = [
        sun.position[0] + dist * Math.cos(elev) * Math.cos(az),
        sun.position[1] + dist * Math.cos(elev) * Math.sin(az),
        sun.position[2] + dist * Math.sin(elev),
      ];
      return flyPose(width, height, view.fov, sysFrame, offset, facing(sub(sun.position, offset), [0, 0, 1]), frames, true);
    };
    const cutOffset: V3 = [sun.position[0] - 0.8 * baseDist, sun.position[1] + 0.6 * baseDist, sun.position[2] + 0.35 * baseDist];
    const start = poseAt(0), to = poseAt(1);
    const cut = flyPose(width, height, view.fov, sysFrame, cutOffset, facing(sub(sun.position, cutOffset), [0, 0, 1]), frames, true);
    session.setCamera(structuredClone(start));
    session.starSystem.update();
    return { place, record, star, start, to, cut, at: t => poseAt(clamp01(t)) };
  }

  // Planet, ground, and plants: move the camera near the target body FIRST so
  // placed() attaches its procedural land, atmosphere, living planet, and flora.
  const bodyId = view.body;
  const initialBall = bodyScene.spheres.find(s => s.id === bodyId);
  const sunBall = bodyScene.spheres.find(s => s.id === 'A') ?? bodyScene.spheres[0]!;
  if (!initialBall) throw new Error(`Body '${bodyId}' not found in star system for place '${place.id}'`);

  const sunDirSys = unit(sub(sunBall.position, initialBall.position));
  const preliminaryFrames = session.flightFrames();
  const nearOffset = add(initialBall.position, sunDirSys, initialBall.radiusM * 2.2);
  session.setCamera(flyPose(width, height, view.fov, sysFrame, nearOffset, facing(sub(initialBall.position, nearOffset), [0, 0, 1]), preliminaryFrames, true));
  session.starSystem.keep(bodyId);
  session.starSystem.update();

  const updatedScene = session.starSystem.scene!;
  const ball = updatedScene.spheres.find(s => s.id === bodyId)!;
  const frames = session.flightFrames();
  const solid = frames.solid?.find(s => s.frame.id.endsWith(`/${bodyId}`));

  if (view.kind === 'planet') {
    const orbitR = ball.radiusM * (1 + view.altitudeRadii);
    const pole = ball.spin?.pole ? unit(ball.spin.pole) : [0, 0, 1] as V3;
    const tangent = unit(cross(pole, sunDirSys));
    const normal = unit(cross(sunDirSys, tangent));
    const startDir = unit(add(sunDirSys, tangent, 0.55));
    const sweepRad = view.sweepDeg * Math.PI / 180;
    const poseAt = (u: number): CameraState => {
      const dir = unit(rotateAround(startDir, normal, sweepRad * u));
      const offset = add(ball.position, dir, orbitR);
      return flyPose(width, height, view.fov, sysFrame, offset, facing(sub(ball.position, offset), normal), frames, true);
    };
    const cutDir = unit(add(sunDirSys, tangent, -0.75));
    const cutOffset = add(ball.position, cutDir, orbitR * 1.15);
    const start = poseAt(0), to = poseAt(1);
    const cut = flyPose(width, height, view.fov, sysFrame, cutOffset, facing(sub(ball.position, cutOffset), normal), frames, true);
    session.setCamera(structuredClone(start));
    session.starSystem.update();
    return { place, record, star, start, to, cut, at: t => poseAt(clamp01(t)) };
  }

  // Surface places (ground & plants): operate in the body's rotating ground frame.
  const groundFrame = solid?.ground ?? sysFrame;
  const baseDir = dirFromLatLon(view.lat, view.lon);
  const { east, north } = surfaceTangents(baseDir);

  // Evaluate deterministic ground elevation (m over sphere radius) at a ground direction.
  let heightFn: (d: V3) => number;
  if (ball.land?.planet) {
    const living = { planet: ball.land.planet, radiusM: ball.radiusM, globe: globeOf(ball.land.planet, ball.radiusM), ...(ball.land.grown ? { grown: true as const } : {}) };
    const growth = new Growth(living);
    const cached = new Map<string, number>();
    heightFn = (d: V3) => {
      const key = `${d[0].toFixed(7)},${d[1].toFixed(7)},${d[2].toFixed(7)}`;
      let h = cached.get(key);
      if (h === undefined) {
        const { face, u, v } = faceOf(d);
        const [px, py] = growth.causes.onFace(face, u, v);
        h = Math.max(0, growth.causes.at(face, px, py).h);
        cached.set(key, h);
      }
      return h;
    };
  } else if (ball.land) {
    const w = world(ball.land, ball.radiusM);
    const gh = groundHeight(w, 6);
    heightFn = (d: V3) => gh(d);
  } else {
    heightFn = () => 0;
  }

  const toSceneVec = (v: V3): V3 => solid ? unit(convertVector(v, solid.ground, frames.scene)) : v;
  const poseOnGround = (dir: V3, overM: number, lookGround: V3, fov: number): CameraState => {
    const r = ball.radiusM + heightFn(dir) + overM;
    const offset: V3 = [dir[0] * r, dir[1] * r, dir[2] * r];
    const rows = facing(toSceneVec(lookGround), toSceneVec(dir));
    return flyPose(width, height, fov, groundFrame, offset, rows, frames, false);
  };

  if (view.kind === 'ground') {
    const pitchRad = view.pitchDownDeg * Math.PI / 180;
    const poseAt = (u: number): CameraState => {
      const ang = (view.distanceM * u) / ball.radiusM;
      const dir = unit(add(baseDir, east, Math.sin(ang)));
      const fwd = unit(add(east, dir, -dot(east, dir)));
      const look = unit(add(fwd, dir, -Math.tan(pitchRad)));
      return poseOnGround(dir, view.altitudeM, look, view.fov);
    };
    const start = poseAt(0), to = poseAt(1);
    const cutDir = unit(add(baseDir, north, 600 / ball.radiusM));
    const cutLook = unit(add(north, cutDir, -Math.tan(pitchRad)));
    const cut = poseOnGround(cutDir, view.altitudeM * 1.4, cutLook, view.fov);
    session.setCamera(structuredClone(start));
    session.starSystem.update();
    return { place, record, star, start, to, cut, at: t => poseAt(clamp01(t)) };
  }

  // view.kind === 'plants': standing at eye height among real trees and herbs.
  const panRad = view.panDeg * Math.PI / 180;
  const poseAt = (u: number): CameraState => {
    const step = (view.walkM * u) / ball.radiusM;
    const dir = unit(add(baseDir, east, step));
    const fwd = unit(add(east, dir, -dot(east, dir)));
    const look = unit(rotateAround(fwd, dir, panRad * (u - 0.5)));
    return poseOnGround(dir, view.eyeHeightM, look, view.fov);
  };
  const start = poseAt(0), to = poseAt(1);
  const cut = poseOnGround(baseDir, view.eyeHeightM, north, view.fov);
  session.setCamera(structuredClone(start));
  session.starSystem.update();
  return { place, record, star, start, to, cut, at: t => poseAt(clamp01(t)) };
}

/** Flight, hold, and reverse counts at 60 Hz for the in-page benchmark runner. */
export const BENCH_FLIGHT_POSES = 180;
export const BENCH_HOLD_POSES = 120;
export const BENCH_REVERSE_POSES = 60;

export interface BenchPathPose {
  pose: CameraState;
  phase: 'flight' | 'hold' | 'reverse';
}

/** Deterministic flight + hold + reverse pose sequence for the in-page benchmark. */
export function placeTrajectory(loaded: LoadedPlace, width: number, height: number): BenchPathPose[] {
  const resize = (c: CameraState): CameraState => ({ ...c, width, height });
  const flight = Array.from({ length: BENCH_FLIGHT_POSES }, (_, i) => ({
    pose: resize(loaded.at(i / Math.max(1, BENCH_FLIGHT_POSES - 1))),
    phase: 'flight' as const,
  }));
  const held = flight[flight.length - 1]!.pose;
  const hold = Array.from({ length: BENCH_HOLD_POSES }, () => ({ pose: structuredClone(held), phase: 'hold' as const }));
  const reverse = Array.from({ length: BENCH_REVERSE_POSES }, (_, i) => {
    const u = 1 - (i + 1) / BENCH_REVERSE_POSES;
    return { pose: resize(loaded.at(u * 0.35)), phase: 'reverse' as const };
  });
  return [...flight, ...hold, ...reverse];
}

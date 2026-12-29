import { dot as dot3, cross as cross3 } from '../../../core/math/vec';
import { faceOf } from '../../../core/math/geometry/cube';
import { succeeded, type Fault, type Result } from '../../../core/result';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Moment } from '../../../universe/time/clock';

export type WayLayer = 'burrow' | 'ground' | 'water' | 'canopy' | 'inside' | 'air';

export const WAY_LAYERS: readonly WayLayer[] = ['burrow', 'ground', 'water', 'canopy', 'inside', 'air'];

export interface BuildingSample {
  blockedWall: boolean;
  doorWidthM: number;
  doorHeightM: number;
  ceilingHeightM: number;
  floorOffsetM: number;
  stepM: number;
  indoor: boolean;
}

export interface GroundSample {
  heightM: number;
  minHeightM: number;
  maxHeightM: number;
  slopeTan: number;
  stepM: number;
  waterSurfaceM: number | null;
  waterDepthM: number;
  waterFlowMps: Vec3;
  windMS?: Vec3;
  grip: number;
  loose: number;
  kelvin: number;
  pressurePa: number;
  airDensityKgM3: number;
  treeCover: number;
  treeHeightM: number;
  building: BuildingSample | null;
  fear: number;
  roadUse: number;
}

export interface WorldWayPoint {
  domain: 'world';
  worldAddress: string;
  radiusM: number;
  dir: Vec3;
  layer: WayLayer;
  offsetFromSurfaceM: number;
}

export interface OrbitWayPoint {
  domain: 'orbit';
  systemAddress: string;
  worldId: string;
  kind: 'orbit' | 'site' | 'station';
  altitudeM: number;
  latRad?: number;
  lonRad?: number;
  stationId?: string;
}

export interface StarWayPoint {
  domain: 'stars';
  galaxyAddress: string;
  starAddress: string;
  positionPc: Vec3;
}

export type WayPoint = WorldWayPoint | OrbitWayPoint | StarWayPoint;

export interface WayGroundSource<Sample = GroundSample> {
  readonly worldAddress: string;
  readonly radiusM: number;
  readonly stateKey?: string;
  readonly drift?: true;
  sample(dir: Vec3, cellWidthM: number, when: Moment): Sample;
}

export type WayReading<E extends Fault> = WayGroundSource<Result<GroundSample, E>>;
export function knownGround(source: WayGroundSource): WayReading<never> {
  return { ...source, sample: (dir, cellM, when) => succeeded(source.sample(dir, cellM, when)) };
}

export function unitDir(v: readonly [number, number, number]): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export { cross3 };

export { dot3 };

export function greatCircleDistanceM(a: Vec3, b: Vec3, radiusM: number): number {
  const ua = unitDir(a), ub = unitDir(b), c = cross3(ua, ub);
  return Math.atan2(Math.hypot(c[0], c[1], c[2]), dot3(ua, ub)) * radiusM;
}

export function chordDistanceM(a: Vec3, b: Vec3, radiusM: number): number {
  const ua = unitDir(a), ub = unitDir(b);
  return Math.hypot(ua[0] - ub[0], ua[1] - ub[1], ua[2] - ub[2]) * radiusM;
}

export function tangentAxes(dir: Vec3): [east: Vec3, north: Vec3] {
  const u = unitDir(dir);
  const pole: Vec3 = Math.abs(u[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0];
  const east = unitDir(cross3(pole, u));
  const north = unitDir(cross3(u, east));
  return [east, north];
}

export function directionFromLatLon(latRad: number, lonRad: number): Vec3 {
  const cl = Math.cos(latRad);
  return [cl * Math.cos(lonRad), cl * Math.sin(lonRad), Math.sin(latRad)];
}

export function latLonFromDirection(dir: Vec3): { latRad: number; lonRad: number } {
  const u = unitDir(dir);
  return { latRad: Math.asin(Math.min(1, Math.max(-1, u[2]))), lonRad: Math.atan2(u[1], u[0]) };
}

export function wayPointAddress(point: WayPoint): string {
  if (point.domain === 'world') {
    const { face, u, v } = faceOf(unitDir(point.dir));
    return `${point.worldAddress}/way/${face}/${u.toFixed(7)}/${v.toFixed(7)}/${point.layer}/${point.offsetFromSurfaceM.toFixed(2)}`;
  }
  if (point.domain === 'orbit') {
    return `${point.systemAddress}/${point.worldId}/${point.kind}/${point.stationId ?? Math.round(point.altitudeM)}`;
  }
  return `${point.galaxyAddress}/${point.starAddress}`;
}

export interface PlanetGroundCallbacks {
  worldAddress: string;
  radiusM: number;
  stateKey?: string;
  heightM(dir: Vec3, when: Moment): number;
  stepM?(dir: Vec3, cellWidthM: number, when: Moment): number;
  waterSurfaceM?(dir: Vec3, when: Moment): number | null;
  waterFlowMps?(dir: Vec3, when: Moment): Vec3;
  grip?(dir: Vec3, heightM: number, when: Moment): number;
  loose?(dir: Vec3, heightM: number, when: Moment): number;
  kelvin?(dir: Vec3, heightM: number, when: Moment): number;
  pressurePa?(dir: Vec3, heightM: number, when: Moment): number;
  airDensityKgM3?(dir: Vec3, heightM: number, when: Moment): number;
  treeCover?(dir: Vec3, when: Moment): { share: number; heightM: number };
  building?(dir: Vec3, when: Moment): BuildingSample | null;
  fear?(dir: Vec3, when: Moment): number;
  roadUse?(dir: Vec3, when: Moment): number;
}

export function groundSourceFromPlanet(callbacks: PlanetGroundCallbacks): WayGroundSource {
  const { radiusM, worldAddress } = callbacks;
  return {
    worldAddress,
    radiusM,
    stateKey: callbacks.stateKey,
    sample(rawDir: Vec3, cellWidthM: number, when: Moment): GroundSample {
      const dir = unitDir(rawDir);
      const halfM = Math.max(0.25, 0.5 * cellWidthM);
      const angle = Math.min(0.25, halfM / radiusM);
      const [east, north] = tangentAxes(dir);
      const offsetDir = (e: number, n: number): Vec3 => unitDir([
        dir[0] + (east[0] * e + north[0] * n) * angle,
        dir[1] + (east[1] * e + north[1] * n) * angle,
        dir[2] + (east[2] * e + north[2] * n) * angle,
      ]);
      const hCenter = callbacks.heightM(dir, when);
      const hE = callbacks.heightM(offsetDir(1, 0), when);
      const hW = callbacks.heightM(offsetDir(-1, 0), when);
      const hN = callbacks.heightM(offsetDir(0, 1), when);
      const hS = callbacks.heightM(offsetDir(0, -1), when);
      const minHeightM = Math.min(hCenter, hE, hW, hN, hS);
      const maxHeightM = Math.max(hCenter, hE, hW, hN, hS);
      const spanM = Math.max(1e-3, 2 * angle * radiusM);
      const slopeTan = Math.hypot((hE - hW) / spanM, (hN - hS) / spanM);
      const building = callbacks.building?.(dir, when) ?? null;
      const stepM = Math.max(
        callbacks.stepM?.(dir, cellWidthM, when) ?? 0,
        building?.stepM ?? 0
      );
      const waterSurfaceM = callbacks.waterSurfaceM?.(dir, when) ?? null;
      const waterDepthM = waterSurfaceM === null ? 0 : Math.max(0, waterSurfaceM - hCenter);
      const kelvin = callbacks.kelvin?.(dir, hCenter, when) ?? 288;
      const pressurePa = callbacks.pressurePa?.(dir, hCenter, when) ?? 101325;
      // source: ideal dry air density rho = P / (R_specific * T), R_specific = 287.05 J/(kg*K).
      const airDensityKgM3 = callbacks.airDensityKgM3?.(dir, hCenter, when) ?? (pressurePa > 0 ? pressurePa / (287.05 * Math.max(30, kelvin)) : 0);
      const cover = callbacks.treeCover?.(dir, when) ?? { share: 0, heightM: 0 };
      return {
        heightM: hCenter,
        minHeightM,
        maxHeightM,
        slopeTan,
        stepM,
        waterSurfaceM,
        waterDepthM,
        waterFlowMps: callbacks.waterFlowMps?.(dir, when) ?? [0, 0, 0],
        grip: callbacks.grip?.(dir, hCenter, when) ?? 0.85,
        loose: callbacks.loose?.(dir, hCenter, when) ?? 0.5,
        kelvin,
        pressurePa,
        airDensityKgM3,
        treeCover: cover.share,
        treeHeightM: cover.heightM,
        building,
        fear: callbacks.fear?.(dir, when) ?? 0,
        roadUse: callbacks.roadUse?.(dir, when) ?? 0,
      };
    },
  };
}

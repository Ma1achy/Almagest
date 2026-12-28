import { NO_WIDTH, SKIN, TOO_LONG, UNMADE, type Space } from '../simulate/solid/space';
import { waterMet } from '../simulate/solid/water';
import { gap, out, type Shape } from '../simulate/solid/geometry/shapes';
import { along, dot, into, len, mul, outOf, sub, type Vector3 } from '../simulate/solid/geometry/vec';
import type { Frame } from '../../core/physics/frames/coordinates';
import type { MaterialRow, Stuff } from '../../core/physics/matter/types';
import { AS_IT_LIES, solidFrom, type GroundState } from '../simulate/matter/surface/solid';
import { R } from './medium/dense-co2';
import type { Metres, UnitVec3 as Vec3 } from './room/faces';
import { gasMedium, waterMedium, type GasPlace, type LayeredMedium, type WaterPlace } from './medium';
import { faceOf, surfaceOf, type Surface } from './room/surface';

export interface RayHit {
  distanceM: Metres;
  at: Vec3;
  normal: Vec3;
  what: string;
  surface?: Surface;
  thickM?: Metres;
  velocityMps?: Vec3;
  mover?: string;
}

export interface SoundWorld {
  readonly frame: Frame;
  readonly untold: ReadonlySet<string>;
  ray(originM: Vec3, dir: Vec3, maxDistanceM: Metres, coarsenessM?: Metres): RayHit | null;
  medium(atM: Vec3): LayeredMedium | null;
  clearance?(atM: Vec3): Metres;
}

export interface SpaceSoundOptions {
  air?: Omit<GasPlace, 'up'> | null;
  gravityMps2?: number;
  water?: Omit<WaterPlace, 'up' | 'depthM'>;
  materials?: Readonly<Record<string, string | MaterialRow | Surface>>;
  ground?: GroundState;
  cabinMedium?: (atM: Vec3) => LayeredMedium | null;
  moverStepS?: number;
}

const MAX_WALL_PROBE_M = 2.5;
const RAY_OFFSET_M = Math.max(2.5 * SKIN, 0.0025);

const asV3 = (v: Vec3): Vector3 => [v[0], v[1], v[2]];

function unitVec(v: Vec3): Vector3 | null {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : null;
}

function isFreePoint(space: Space, p: Vector3): boolean {
  if (space.clear(p) > SKIN) return !space.within(p);
  return space.fits(p, NO_WIDTH);
}

function probeWallThickness(space: Space, entryAt: Vector3, dir: Vector3, normal: Vector3): Metres | undefined {
  const cos = Math.abs(dot(dir, normal));
  if (cos < 0.05) return undefined;
  const maxChord = MAX_WALL_PROBE_M / Math.max(cos, 0.25);
  let exitLo = -1, exitHi = -1;
  for (let s = 0.02; s <= maxChord; s = s < 0.32 ? s + 0.03 : s * 1.45) {
    const p = along(entryAt, dir, s);
    if (isFreePoint(space, p)) {
      exitHi = s;
      exitLo = Math.max(0.002, s < 0.35 ? s - 0.03 : s / 1.45);
      break;
    }
  }
  if (exitHi < 0) return undefined;
  let lo = exitLo, hi = exitHi;
  for (let i = 0; i < 10; i++) {
    const mid = 0.5 * (lo + hi), p = along(entryAt, dir, mid);
    if (isFreePoint(space, p)) hi = mid;
    else lo = mid;
  }
  return Math.max(0.002, 0.5 * (lo + hi) * cos);
}

function coarseRay(
  space: Space,
  origin: Vector3,
  dir: Vector3,
  maxDistanceM: number,
  coarsenessM: number,
  lookupStuff: LookUp,
  moverVelocity: (address?: string, at?: Vector3) => Vec3 | undefined,
): RayHit | null {
  const { relief, groups = [], movers = [] } = space.contents;
  const radiusM = relief.radiusM, stepFloor = Math.max(0.5, 0.5 * coarsenessM);
  let bestDist = maxDistanceM + 1, bestHit: RayHit | null = null;

  const checkShapes = (shapes: readonly Shape[], localOrigin: Vector3, localDir: Vector3, toWorld?: (v: Vector3) => Vector3, toWorldDir?: (v: Vector3) => Vector3, mover?: string) => {
    for (const s of shapes) {
      let rBound = 0;
      if (s.form === 'ball') rBound = s.r;
      else if (s.form === 'cone') rBound = 0.5 * len(sub(s.a, s.b)) + Math.max(s.ra, s.rb);
      else rBound = len(s.half);
      if (rBound < 0.4 * coarsenessM) continue;
      let t = RAY_OFFSET_M;
      for (let iter = 0; iter < 36 && t < bestDist && t <= maxDistanceM; iter++) {
        const p = along(localOrigin, localDir, t), g = gap(s, p);
        const nLocal: Vector3 = [out[0], out[1], out[2]];
        if (g <= 1e-3) {
          const nWorld = toWorldDir ? toWorldDir(nLocal) : nLocal;
          if (dot(nWorld, dir) < 0) {
            const worldAt = toWorld ? toWorld(p) : p;
            bestDist = t;
            bestHit = {
              distanceM: t,
              at: worldAt,
              normal: nWorld,
              what: s.what,
              surface: lookupStuff(s.what, s.stuff),
              mover,
              velocityMps: moverVelocity(mover, worldAt),
            };
          }
          break;
        }
        const v = dot(nLocal, localDir);
        t += v < -1e-3 ? Math.max(g / -v, 0.01) : Math.max(g, stepFloor);
      }
    }
  };

  for (const g of groups) {
    if (g.r < 0.4 * coarsenessM) continue;
    const toCenter = sub(g.c, origin), proj = dot(toCenter, dir);
    if (proj + g.r < 0 || proj - g.r > maxDistanceM) continue;
    const perp2 = dot(toCenter, toCenter) - proj * proj;
    if (perp2 <= g.r * g.r) checkShapes(g.shapes, origin, dir);
  }
  for (const m of movers) {
    if (m.r < 0.4 * coarsenessM) continue;
    const pose = space.pose(m.address, space.step);
    if (!pose) continue;
    const toCenter = sub(pose.at, origin), proj = dot(toCenter, dir);
    if (proj + m.r < 0 || proj - m.r > maxDistanceM) continue;
    const perp2 = dot(toCenter, toCenter) - proj * proj;
    if (perp2 <= m.r * m.r) {
      checkShapes(
        m.shapes,
        into(pose.turn, sub(origin, pose.at)),
        into(pose.turn, dir),
        v => along(pose.at, outOf(pose.turn, v), 1),
        v => outOf(pose.turn, v),
        m.address,
      );
    }
  }

  const limit = Math.min(maxDistanceM, bestDist);
  let t = RAY_OFFSET_M;
  for (let steps = 0; steps < 1024 && t <= limit; steps++) {
    const p = along(origin, dir, t), r = len(p);
    if (!(r > 0)) break;
    const d = mul(p, 1 / r), alt = r - radiusM;
    const bound = alt - relief.most;
    if (bound > coarsenessM) {
      if (alt > relief.most && dot(p, dir) > 0) break;
      t += Math.max(stepFloor, 0.9 * bound);
      continue;
    }
    const localBound = alt - relief.top(d, Math.max(coarsenessM, 0.5 * Math.max(alt - relief.least, coarsenessM)));
    if (localBound > coarsenessM) {
      t += Math.max(stepFloor, 0.8 * localBound);
      continue;
    }
    const h = space.ground.height(d);
    if (alt <= h) {
      let lo = Math.max(0, t - stepFloor), hi = t;
      for (let k = 0; k < 10; k++) {
        const mid = 0.5 * (lo + hi), pm = along(origin, dir, mid), rm = len(pm), dm = mul(pm, 1 / rm);
        if (rm - radiusM <= space.ground.height(dm)) hi = mid; else lo = mid;
      }
      const hitDist = 0.5 * (lo + hi), hitAt = along(origin, dir, hitDist), rh = len(hitAt), dh = mul(hitAt, 1 / rh);
      const matter = space.ground.matter(dh, rh - radiusM);
      let normal = space.ground.faces(dh);
      if (dot(normal, dir) > 0) normal = mul(normal, -1);
      if (hitDist < bestDist) {
        bestDist = hitDist;
        bestHit = { distanceM: hitDist, at: hitAt, normal, what: matter.what, surface: lookupStuff(matter.what) };
      }
      break;
    }
    t += stepFloor;
  }
  return bestHit;
}

const isSurface = (m: MaterialRow | Surface): m is Surface => 'soundMps' in m;
type LookUp = (what: string, stuff?: Stuff) => Surface | undefined;
function surfaces({ materials = {}, ground = AS_IT_LIES }: SpaceSoundOptions, untold: Set<string>): LookUp {
  const known = new Map<Stuff, Surface | undefined>();
  const find = (what: string, stuff: Stuff): Surface | undefined => {
    const given = materials[what] ?? stuff;
    if (typeof given !== 'string' && isSurface(given)) return given;
    const solid = solidFrom(given, ground);
    if (solid.ok) return surfaceOf(solid.value);
    untold.add(what);
    return undefined;
  };
  return (what, stuff = what) => { const key = Object.hasOwn(materials, what) ? what : stuff; if (!known.has(key)) known.set(key, find(what, stuff)); return known.get(key); };
}

export function worldFromSpace(space: Space, frame: Frame, options: SpaceSoundOptions = {}): SoundWorld {
  const { relief } = space.contents;
  const radiusM = relief.radiusM;
  const untold = new Set<string>(), lookupStuff = surfaces(options, untold);
  const stepS = options.moverStepS ?? (1 / 60);

  const moverVelocity = (address?: string, at?: Vector3): Vec3 | undefined => {
    if (!address || space.step <= 0) return undefined;
    const now = space.pose(address, space.step), prev = space.pose(address, space.step - 1);
    if (!now || !prev) return undefined;
    if (!at) return mul(sub(now.at, prev.at), 1 / stepS);
    const local = into(now.turn, sub(at, now.at));
    const prevWorld = along(prev.at, outOf(prev.turn, local), 1);
    return mul(sub(at, prevWorld), 1 / stepS);
  };

  const world: SoundWorld = {
    frame,
    untold,
    medium(atM: Vec3): LayeredMedium | null {
      const cabin = options.cabinMedium?.(atM);
      if (cabin) return cabin;
      const p = asV3(atM), r = len(p);
      const up: Vec3 = r > 0 ? [p[0] / r, p[1] / r, p[2] / r] : [0, 0, 1];
      const d: Vector3 = [up[0], up[1], up[2]], alt = r - radiusM;
      if (relief.water) {
        const w = relief.water(d);
        if (w !== undefined && alt < w) {
          const groundH = space.ground.height(d);
          if (alt < groundH - SKIN) return null;
          return waterMedium({ ...options.water, depthM: w - alt, up });
        }
      }
      if (!isFreePoint(space, p)) return null;
      const air = options.air;
      if (!air) return null;
      let pressurePa = air.pressurePa;
      if (options.gravityMps2 && options.gravityMps2 > 0 && Math.abs(alt) > 1) {
        // source: Hydrostatic isothermal barometric scale height H = R T / (M g).
        const scaleHeightM = (R * air.temperatureK) / (air.molarKg * options.gravityMps2);
        pressurePa = air.pressurePa * Math.exp(-alt / scaleHeightM);
      }
      return gasMedium({ ...air, pressurePa, up });
    },

    clearance(atM: Vec3): Metres {
      const p = asV3(atM);
      let c = space.clearanceM(p);
      if (relief.water) {
        const r = len(p);
        if (r > 0) {
          const w = relief.water(mul(p, 1 / r));
          if (w !== undefined) c = Math.min(c, Math.abs(r - radiusM - w));
        }
      }
      return c;
    },

    ray(originM: Vec3, dir: Vec3, maxDistanceM: Metres, coarsenessM = 0.25): RayHit | null {
      if (!(maxDistanceM > RAY_OFFSET_M)) return null;
      const u = unitVec(dir);
      if (!u) return null;
      const o = asV3(originM);

      let solidHit: RayHit | null = null;
      if (coarsenessM > 2 * Math.max(space.ground.cellM, 0.5)) {
        solidHit = coarseRay(space, o, u, maxDistanceM, coarsenessM, lookupStuff, moverVelocity);
      } else {
        let traveled = RAY_OFFSET_M;
        for (let seg = 0; seg < 32 && traveled < maxDistanceM; seg++) {
          const rest = maxDistanceM - traveled;
          const start = along(o, u, traveled);
          const touch = space.sweep(start, mul(u, rest), NO_WIDTH);
          if (!touch) break;
          const dist = traveled + touch.t * rest;
          if (touch.what === TOO_LONG) {
            if (!(touch.t > 1e-6)) break;
            traveled = dist;
            continue;
          }
          const hitAt = along(o, u, dist);
          if (touch.what === UNMADE) { untold.add(UNMADE); break; }
          const { what } = space.matterAt(touch);
          const normal: Vec3 = dot(touch.n, u) <= 0 ? touch.n : [-touch.n[0], -touch.n[1], -touch.n[2]];
          const surface = lookupStuff(what, touch.stuff);
          const thickM = !touch.land ? probeWallThickness(space, hitAt, u, asV3(normal)) : undefined;
          solidHit = {
            distanceM: dist,
            at: hitAt,
            normal,
            what,
            surface,
            thickM,
            mover: touch.mover,
            velocityMps: moverVelocity(touch.mover, hitAt),
          };
          break;
        }
      }

      const waterHit = waterMet(space.ground, o, u, solidHit?.distanceM ?? maxDistanceM);
      if (waterHit) {
        const what = waterHit.fromBelow ? 'air' : 'water', other = world.medium(along(waterHit.at, asV3(waterHit.normal), -0.1));
        return {
          distanceM: waterHit.distanceM,
          at: waterHit.at,
          normal: waterHit.normal,
          what,
          surface: other ? faceOf(other) : undefined,
        };
      }
      return solidHit;
    },
  };
  return world;
}

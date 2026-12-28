import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Moment } from '../../universe/time/clock';
import {
  greatCircleDistanceM,
  latLonFromDirection,
  unitDir,
  type GroundSample,
  type WayGroundSource,
} from '../../makers/built/ways/ground-sample';
import type { WayBodyRecord } from '../../makers/built/ways/record';
import {
  cellToDirection,
  directionToCell,
  faceCellsAtLevel,
  levelForCellWidthM,
  stepCubeCell,
  wayCellWidthM,
} from '../../makers/built/ways/tiles';
import type { System } from '../worlds/system';
import { dot, scale, sub, unit } from '../../core/math/vec';

export interface LandingSite {
  worldId: string;
  dir: Vec3;
  latRad: number;
  lonRad: number;
  heightM: number;
  slopeTan: number;
  stepM: number;
  grip: number;
  planeDvMps: number;
  sunSine: number;
  score: number;
  why: string;
}

export interface LandingSearchOptions {
  nearDir?: Vec3;
  maxDistanceFromNearM?: number;
  orbitIncRad?: number;
  journeyTimeS?: number;
  preferDaylight?: boolean;
  padResolutionM?: number;
  maxSites?: number;
}

function sitePassable(ship: WayBodyRecord, s: GroundSample): { ok: boolean; why: string } {
  const { body, land, water, warmth, fear } = ship.parts;
  const maxSlope = land.maxSlopeTan;
  const maxStep = land.maxStepM;
  if (s.building?.blockedWall) return { ok: false, why: 'blocked by structure' };
  if (s.waterDepthM > 0 || (s.waterSurfaceM !== null && s.heightM < s.waterSurfaceM)) {
    const canSplash = water.canSwim || (water.canWade && s.waterDepthM <= water.wadeDepthM);
    if (!canSplash) return { ok: false, why: `water ${s.waterDepthM.toFixed(2)} m deep` };
  }
  if (s.slopeTan > maxSlope) return { ok: false, why: `slope ${s.slopeTan.toFixed(2)} exceeds ${maxSlope.toFixed(2)}` };
  if (s.stepM > maxStep) return { ok: false, why: `roughness step ${s.stepM.toFixed(2)} m exceeds ${maxStep.toFixed(2)} m` };
  if (s.grip < land.minGrip) return { ok: false, why: `grip ${s.grip.toFixed(2)} below ${land.minGrip.toFixed(2)}` };
  if (s.kelvin < warmth.minKelvin || s.kelvin > warmth.maxKelvin) return { ok: false, why: `temperature ${s.kelvin.toFixed(0)} K out of bounds` };
  if (s.fear > fear.maxFear) return { ok: false, why: `hazard ${s.fear.toFixed(2)}` };
  if (s.treeCover > 0.3 && s.treeHeightM > Math.max(1.5, body.heightM * 0.25)) return { ok: false, why: 'tall canopy' };
  return { ok: true, why: 'clear pad' };
}

function sunElevationSine(sys: System, worldId: string, latRad: number, lonRad: number, tS: number): number {
  const sun = sys.stars()[0];
  if (!sun) return 1;
  const w = sys.get(worldId);
  const spotWorld = sys.spot(worldId, latRad, lonRad, 0, tS).r;
  const upWorld = unit(spotWorld);
  const sunFromWorld = sys.from(worldId, sun.id, tS).r;
  const toSun = unit(sub(sunFromWorld, scale(upWorld, w.radius)));
  return dot(upWorld, toSun);
}

export function chooseLandingSites(
  ship: WayBodyRecord,
  worldId: string,
  sys: System,
  ground: WayGroundSource,
  atMoment: Moment,
  options: LandingSearchOptions = {}
): LandingSite[] {
  const world = sys.get(worldId);
  if (world.kind === 'star' || world.kind === 'giant' || world.kind === 'middle') return [];

  const tS = options.journeyTimeS ?? 0;
  const orbitIncRad = options.orbitIncRad ?? 0;
  const circularSpeedMps = Math.sqrt(world.mu / Math.max(1, sys.clear(worldId)));
  const padResM = options.padResolutionM ?? Math.max(10, ship.parts.body.widthM * 1.5);
  const fineLevel = Math.min(18, levelForCellWidthM(ground.radiusM, padResM));
  const coarseLevel = options.nearDir && options.maxDistanceFromNearM
    ? Math.max(0, Math.min(fineLevel, levelForCellWidthM(ground.radiusM, Math.max(padResM, options.maxDistanceFromNearM / 6))))
    : 0;

  const candidates: { face: number; level: number; gx: number; gy: number; score: number }[] = [];
  const near = options.nearDir ? unitDir(options.nearDir) : null;
  const maxDistM = options.maxDistanceFromNearM ?? Infinity;

  if (near && Number.isFinite(maxDistM)) {
    const center = directionToCell(near, coarseLevel);
    const radiusCells = Math.min(24, Math.ceil(maxDistM / Math.max(1, wayCellWidthM(ground.radiusM, coarseLevel))) + 2);
    const seen = new Set<string>();
    for (let dy = -radiusCells; dy <= radiusCells; dy++) {
      for (let dx = -radiusCells; dx <= radiusCells; dx++) {
        const c = stepCubeCell(center, dx, dy);
        const key = `${c.face}:${c.gx}:${c.gy}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const dir = cellToDirection(c.face, coarseLevel, c.gx, c.gy);
        if (greatCircleDistanceM(dir, near, ground.radiusM) > maxDistM) continue;
        const s = ground.sample(dir, wayCellWidthM(ground.radiusM, coarseLevel), atMoment);
        if (!sitePassable(ship, s).ok) continue;
        candidates.push({ face: c.face, level: coarseLevel, gx: c.gx, gy: c.gy, score: -s.slopeTan * 10 + s.roadUse });
      }
    }
  } else {
    const n = faceCellsAtLevel(coarseLevel);
    const stride = Math.max(1, Math.floor(n / 8));
    for (let face = 0; face < 6; face++) {
      for (let gy = 0; gy < n; gy += stride) {
        for (let gx = 0; gx < n; gx += stride) {
          const dir = cellToDirection(face, coarseLevel, gx, gy);
          const s = ground.sample(dir, wayCellWidthM(ground.radiusM, coarseLevel), atMoment);
          if (!sitePassable(ship, s).ok) continue;
          candidates.push({ face, level: coarseLevel, gx, gy, score: -s.slopeTan * 10 + s.roadUse });
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.face - b.face || a.gy - b.gy || a.gx - b.gx);
  const topCoarse = candidates.slice(0, 18);

  const sites: LandingSite[] = [];
  for (const seedCell of topCoarse) {
    let cur = seedCell;
    for (let lv = seedCell.level + 1; lv <= fineLevel; lv++) {
      let bestChild: typeof cur | null = null;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const gx = cur.gx * 2 + sx, gy = cur.gy * 2 + sy;
          const dir = cellToDirection(cur.face, lv, gx, gy);
          if (near && greatCircleDistanceM(dir, near, ground.radiusM) > maxDistM) continue;
          const s = ground.sample(dir, wayCellWidthM(ground.radiusM, lv), atMoment);
          if (!sitePassable(ship, s).ok) continue;
          const sc = -s.slopeTan * 12 + s.grip + s.roadUse * 0.5;
          if (!bestChild || sc > bestChild.score) bestChild = { face: cur.face, level: lv, gx, gy, score: sc };
        }
      }
      if (!bestChild) {
        cur = { ...cur, score: -Infinity };
        break;
      }
      cur = bestChild;
    }
    if (!Number.isFinite(cur.score)) continue;

    const dir = cellToDirection(cur.face, cur.level, cur.gx, cur.gy);
    const sample = ground.sample(dir, wayCellWidthM(ground.radiusM, cur.level), atMoment);
    const check = sitePassable(ship, sample);
    if (!check.ok) continue;

    const { latRad, lonRad } = latLonFromDirection(dir);
    const planeAngle = Math.max(0, Math.abs(latRad) - orbitIncRad);
    const planeDvMps = 2 * circularSpeedMps * Math.sin(planeAngle * 0.5);
    const sunSine = sunElevationSine(sys, worldId, latRad, lonRad, tS);
    const daylightBonus = (options.preferDaylight ?? true) ? -Math.abs(sunSine - 0.35) * 2.5 : 0;
    const nearDistM = near ? greatCircleDistanceM(dir, near, ground.radiusM) : 0;
    const nearPenalty = near ? nearDistM / Math.max(1000, maxDistM === Infinity ? ground.radiusM : maxDistM) * 4 : 0;
    const padBonus = Math.min(3, Math.log2(1 + sample.roadUse));
    const score = 10 - sample.slopeTan * 18 - (planeDvMps / Math.max(100, circularSpeedMps)) * 8 + daylightBonus + padBonus - nearPenalty;

    const reasons: string[] = [`slope ${(sample.slopeTan * 100).toFixed(1)}%`];
    if (sample.roadUse > 0.5) reasons.push(`prepared ground (${sample.roadUse.toFixed(1)} use)`);
    if (planeDvMps < 50) reasons.push('in orbital plane');
    if (sunSine > 0.05) reasons.push(`daylight (sun ${Math.round(Math.asin(Math.min(1, sunSine)) * 180 / Math.PI)} deg)`);

    sites.push({
      worldId,
      dir,
      latRad,
      lonRad,
      heightM: sample.heightM,
      slopeTan: sample.slopeTan,
      stepM: sample.stepM,
      grip: sample.grip,
      planeDvMps,
      sunSine,
      score,
      why: `landing site: ${reasons.join(', ')}`,
    });
  }

  sites.sort((a, b) => b.score - a.score || a.latRad - b.latRad || a.lonRad - b.lonRad);
  return sites.slice(0, options.maxSites ?? 5);
}

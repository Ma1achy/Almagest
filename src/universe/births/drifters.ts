import { tidalFluxWm2 } from '../../core/physics/orbits/tides';
import { childOf, draw } from '../../core/random/chain';
import { failed, succeeded, type Result } from '../../core/result';
import { galaxySeed, isPlace, starSeed, type StarPlace } from '../address';
import * as det from '../../core/math/det';
import type { Address } from '../interface';
import { vtCellSize } from '../web/lattice';
import { keyOf } from '../rows';
import { solid } from '../systems/bodies';
import { clamp, ten } from '../systems/chance';
import { DAY, EARTH_KG, EARTH_M, STEFAN, type Body, type Vector3 } from '../systems/record';
import { kepler3 } from '../../core/physics/orbits/period';
import type { DrifterWorldRecord, SystemBirthFault } from './types';

// source: disjoint rank block in galaxy star cells (address.ts: RANKS = 228, companionRank, DEAD = 4096)
export const DRIFTER_RANK_OFFSET = 8192;
const DRIFTER_SLOTS = 1024;
const SINGLE_STAR_LEVEL = 6;
const TAU = 2 * Math.PI;

export function drifterCellOf(baseCell: StarPlace, slot = 0): StarPlace {
  return [baseCell[0], baseCell[1], baseCell[2], baseCell[3], DRIFTER_RANK_OFFSET + (slot & (DRIFTER_SLOTS - 1))];
}

export const isDrifterCell = (cell: StarPlace): boolean =>
  cell[0] >= SINGLE_STAR_LEVEL && cell[4] >= DRIFTER_RANK_OFFSET && cell[4] < DRIFTER_RANK_OFFSET + DRIFTER_SLOTS;

export function drifterAtCell(
  universeSeed: number,
  galaxy: Address,
  cell: StarPlace,
): Result<DrifterWorldRecord, SystemBirthFault> {
  if (!isPlace(cell) || cell[0] < SINGLE_STAR_LEVEL) {
    return failed({
      kind: 'invalid-address',
      address: JSON.stringify(cell),
      say: `Drifter cells live at galaxy octree levels ${SINGLE_STAR_LEVEL} to 15.`,
    });
  }
  const normalizedCell: StarPlace = cell[4] >= DRIFTER_RANK_OFFSET
    ? cell
    : drifterCellOf(cell, cell[4]);
  const gSeed = galaxySeed(universeSeed, galaxy);
  const seed = starSeed(gSeed, normalizedCell);

  // source: Sumi et al. 2023, AJ 166, 108 & Mroz et al. 2017, Nature 548, 183: ~1.5-3 terrestrial/icy + ~0.25 giant free-floating planets per star; slot occupancy ~0.68
  if (draw(seed, 'drifter.exists') >= 0.68) {
    return failed({
      kind: 'no-drifter-at-cell',
      galaxy,
      cell: normalizedCell,
      say: 'No free-floating world occupies this galaxy cell slot.',
    });
  }

  const wide = vtCellSize(normalizedCell[0]);
  const atGalaxyUnits: Vector3 = [
    Math.fround((normalizedCell[1] + draw(seed, 'drifter.at', 0)) * wide),
    Math.fround((normalizedCell[2] + draw(seed, 'drifter.at', 1)) * wide),
    Math.fround((normalizedCell[3] + draw(seed, 'drifter.at', 2)) * wide),
  ];

  const uOrigin = draw(seed, 'drifter.origin');
  const origin: DrifterWorldRecord['origin'] = uOrigin < 0.56
    ? 'planet-scattering'
    : uOrigin < 0.78
      ? 'binary-ejection'
      : uOrigin < 0.90
        ? 'post-main-sequence'
        : 'sub-brown-dwarf';

  const ageGyr = Number((0.15 + 11.5 * draw(seed, 'drifter.age')).toPrecision(4));
  // source: Sumi et al. 2023 power-law dN/dlogM ~ M^-0.96 for ejected planets, plus sub-brown-dwarf tail 600-4000 M_earth
  const massEarths = origin === 'sub-brown-dwarf'
    ? 600 + 3400 * det.pow(draw(seed, 'drifter.mass'), 1.4)
    : draw(seed, 'drifter.giant') < 0.14
      ? 25 + 900 * det.pow(draw(seed, 'drifter.mass'), 1.5)
      : 0.08 * det.pow(220, draw(seed, 'drifter.mass'));
  const massKg = massEarths * EARTH_KG;
  const isGas = massEarths >= 12;
  const waterShare = isGas ? 0 : (0.04 + 0.42 * draw(seed, 'drifter.water'));
  const ironShare = isGas ? 0.10 : (0.14 + 0.18 * draw(seed, 'drifter.iron'));
  const radiusEarths = isGas
    ? (massEarths > 80 ? 10.6 * det.pow(massEarths / 317.83, -0.04) : 1.65 * det.pow(massEarths, 0.52))
    : solid(massEarths, ironShare, waterShare);
  const radiusM = radiusEarths * EARTH_M;

  // source: radiogenic heat flux ~0.08 W/m2 * (M/M_earth)^0.5 * (4.5 / ageGyr)^0.8 for rocky/icy; Burrows et al. 2001 cooling L ~ M^2.6 / t^1.3 for giants
  const internalHeatWm2 = isGas
    ? clamp(1.8 * det.pow(massEarths / 317.83, 1.85) * det.pow(4.5 / Math.max(ageGyr, 0.05), 1.25), 0.04, 1800)
    : clamp(0.078 * Math.sqrt(massEarths) * det.pow(4.5 / Math.max(ageGyr, 0.1), 0.78), 0.008, 4.5);

  // source: Stevenson 1999, Nature 400, 32: pressure-induced H2-H2 far-IR opacity reaches tau_IR ~ 1 near P_0 ~ 0.38 bar and scales as (P / P_0)^2, keeping liquid oceans at ~25-200 bar H2
  const retainsH2 = !isGas && massEarths >= 0.45 && draw(seed, 'drifter.h2') < 0.34;
  const hydrogenPressurePa = isGas
    ? 1e5
    : retainsH2
      ? 1e5 * ten(1.25 + 1.15 * draw(seed, 'drifter.pbar'))
      : massEarths > 0.8 && draw(seed, 'drifter.thin') < 0.3
        ? 2e4 * draw(seed, 'drifter.n2')
        : 0;
  const tauIr = retainsH2 ? det.whole(hydrogenPressurePa / 3.8e4, 2) : 0;
  const effectiveTempK = Math.max(12, det.pow(internalHeatWm2 / STEFAN, 0.25));
  const surfaceTemperatureK = retainsH2
    ? clamp(det.pow((internalHeatWm2 / STEFAN) * (1 + 0.75 * tauIr), 0.25), effectiveTempK, 460)
    : effectiveTempK;

  const darkLiquidOcean = !isGas && waterShare >= 1e-3 && hydrogenPressurePa >= 5e5 && surfaceTemperatureK >= 273 && surfaceTemperatureK <= 395;
  // source: Abbot & Switzer 2011, ApJL 735, L27: sub-glacial ocean on ~1-3.5 M_earth rogue ice worlds without thick H2
  const iceShellM = !isGas && !darkLiquidOcean && waterShare >= 0.05
    ? (2.6 * (273 - Math.min(surfaceTemperatureK, 260))) / Math.max(internalHeatWm2, 1e-4)
    : Infinity;
  const subsurfaceIceOcean = !darkLiquidOcean && iceShellM < 9e4;

  const make: Body['make'] = massEarths >= 55
    ? 'giant'
    : isGas
      ? 'neptune'
      : darkLiquidOcean
        ? 'sea'
        : waterShare > 0.1
          ? 'ice'
          : 'rock';

  const primary: Body = {
    id: 'D',
    name: darkLiquidOcean ? 'Ocean drifter' : isGas ? 'Giant drifter' : 'Rogue world',
    kind: 'planet',
    make,
    about: null,
    orbit: null,
    mass: Number(massKg.toPrecision(6)),
    radius: Number(radiusM.toPrecision(6)),
    temperature: 0,
    day: Number((DAY * (0.25 + 1.8 * draw(seed, 'drifter.day'))).toPrecision(6)),
    tilt: Number((det.acos(1 - 2 * draw(seed, 'drifter.tilt'))).toPrecision(6)),
    lean: Number((TAU * draw(seed, 'drifter.lean')).toPrecision(6)),
    turn: Number(draw(seed, 'drifter.turn').toPrecision(6)),
    locked: false,
    warmth: Number(surfaceTemperatureK.toPrecision(4)),
    air: Number(hydrogenPressurePa.toPrecision(3)),
    seed: childOf(seed, 'body', 0),
  };

  // source: Debes & Sigurdsson 2007, ApJ 668, L167: ~15-45% of scattered planets retain tightly bound moons whose eccentricities pump tidal heat
  const moons: Body[] = [];
  if (draw(seed, 'drifter.moons') < (isGas ? 0.42 : 0.18)) {
    const moonCount = 1 + Number(isGas && draw(seed, 'drifter.m2') < 0.45);
    let aM = primary.radius * (5.5 + 8 * draw(seed, 'drifter.ma0'));
    for (let k = 0; k < moonCount; k++) {
      const mSeed = childOf(primary.seed!, 'body', k + 1);
      const mMassKg = primary.mass * (isGas ? 2e-4 : 0.012) * (0.3 + 1.4 * draw(mSeed, 'dm.m'));
      const mRadiusM = solid(Math.max(mMassKg / EARTH_KG, 1e-5), 0.15, 0.4) * EARTH_M;
      const e = 0.02 + 0.12 * draw(mSeed, 'dm.e');
      const tideWm2 = tidalFluxWm2({
        massKg: mMassKg, radiusM: mRadiusM, ironShare: 0.15, waterShare: 0.4, surfaceWarmthK: 15,
      }, { hostMassKg: primary.mass, semiMajorAxisM: aM, eccentricity: e });
      const mWarmthK = Math.max(15, det.pow(tideWm2 / STEFAN, 0.25));
      moons.push({
        id: `D-${'ab'[k]}`,
        name: `Drifter moon ${'ab'[k]}`,
        kind: 'moon',
        make: tideWm2 > 1.2 ? 'rock' : 'ice',
        about: 'D',
        orbit: {
          a: Number(aM.toPrecision(6)),
          e: Number(e.toPrecision(4)),
          inc: Number((0.06 * draw(mSeed, 'dm.inc')).toPrecision(4)),
          node: Number((TAU * draw(mSeed, 'dm.node')).toPrecision(4)),
          peri: Number((TAU * draw(mSeed, 'dm.peri')).toPrecision(4)),
          phase: Number(draw(mSeed, 'dm.phase').toPrecision(4)),
        },
        mass: Number(mMassKg.toPrecision(6)),
        radius: Number(mRadiusM.toPrecision(6)),
        temperature: 0,
        day: Number(kepler3(aM, primary.mass + mMassKg).toPrecision(6)),
        tilt: 0,
        lean: 0,
        turn: 0,
        locked: true,
        warmth: Number(mWarmthK.toPrecision(4)),
        air: 0,
        tide: tideWm2,
        seed: mSeed,
      });
      aM *= 1.85;
    }
  }

  const address = `drifter:${keyOf(galaxy)}/${normalizedCell.join(',')}`;
  return succeeded({
    address,
    galaxy,
    cell: normalizedCell,
    atGalaxyUnits,
    seed,
    origin,
    ageGyr,
    massKg: primary.mass,
    radiusM: primary.radius,
    internalHeatWm2,
    hydrogenPressurePa,
    surfaceTemperatureK,
    darkLiquidOcean,
    subsurfaceIceOcean,
    primary,
    moons,
  });
}

export function driftersInCellNeighborhood(
  universeSeed: number,
  galaxy: Address,
  baseCell: StarPlace,
  slots = 4,
): readonly DrifterWorldRecord[] {
  const out: DrifterWorldRecord[] = [];
  for (let s = 0; s < slots; s++) {
    const res = drifterAtCell(universeSeed, galaxy, drifterCellOf(baseCell, s));
    if (res.ok) out.push(res.value);
  }
  return out;
}

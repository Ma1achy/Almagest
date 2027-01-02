import { add, dot, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { PlaneGrid } from '../../../../core/memory/plane-grid';
import { eastNorthAt } from '../../../../makers/land/waters/compass';
import { landHeightM } from '../../motion/contact-ground';
import { waterOn } from '../../../../core/physics/matter/weather/wet';
import type { Waters } from '../../../../makers/land/waters/gives';
import type { DrinkingPlace, PlaceGround } from '../../../../makers/life/minds/faces';
import type { Answer, AnswerFault, Faces, Spot } from '../../../../universe/address/faces';

type Read<F extends keyof Faces> = Faces[F] extends { of(asked: never): Promise<infer A> } ? Extract<A, { readonly ok: true }> extends { readonly value: infer V } ? V : never : never;
export type HerdLand = Read<'ground'>;

export function tileFrame(direction: Spot['direction'], radiusM: number) {
  const up: Vector3 = [...direction], [east, north] = eastNorthAt(up);
  return { originM: scale(up, radiusM), axes: [[...east], [...north], up] as [Vector3, Vector3, Vector3] };
}

// source: ESTIMATE, a herd plans its day over ground read every ten metres and keeps off water and slopes seen every forty
const PLAN_M = 10;
export const OPEN_M = 40;
// source: ESTIMATE, hoofed animals keep off slopes above some 40 degrees
const STEEPEST = 0.85;
// source: Ayers & Westcot (1985), FAO Irrigation and Drainage Paper 29, table 28: water up to 8 dS/m suits all livestock, at 0.64 g/l for each dS/m
const MOST_SALT_G_KG = 5;
const LAND = 0, OPEN = 1, WATER = 2, SALT_WATER = 3;

export function herdGround(ground: HerdLand, waters: Waters, { originM, axes: [east, north, up] }: ReturnType<typeof tileFrame>, sideM: number) {
  let fault: AnswerFault | undefined;
  const directionAt = (x: number, y: number): Vector3 => unit(add(add(originM, east, x), north, y));
  const read = <T>(answer: Answer<T>): T | undefined => {
    if (answer.ok) return answer.value;
    fault ??= answer.error;
    return undefined;
  };
  const heights = new PlaneGrid(PLAN_M, (i, j) => {
    const direction = directionAt(i * PLAN_M, j * PLAN_M), heightM = read(landHeightM(ground, { direction, cellM: PLAN_M }));
    return heightM === undefined ? 0 : dot(add(scale(direction, ground.radiusM + heightM), originM, -1), up);
  });
  const heightM = (x: number, y: number) => heights.at(x, y);
  const cells = new PlaneGrid(OPEN_M, (i, j) => {
    const wet = read(waterOn(waters, { direction: directionAt(i * OPEN_M, j * OPEN_M), cellM: OPEN_M }));
    if (fault) return LAND;
    if (wet) return wet.liquid === 'water' && wet.saltGKg <= MOST_SALT_G_KG && wet.iceCoverShare < 1 ? WATER : SALT_WATER;
    const cx = i * OPEN_M, cy = j * OPEN_M, half = OPEN_M / 2;
    return Math.hypot(heightM(cx + half, cy) - heightM(cx - half, cy), heightM(cx, cy + half) - heightM(cx, cy - half)) / OPEN_M < STEEPEST ? OPEN : LAND;
  });
  const openAt = (x: number, y: number) => cells.node(Math.round(x / OPEN_M), Math.round(y / OPEN_M)) === OPEN;
  const most = Math.floor(sideM / 2 / OPEN_M);
  const bankAt = (i: number, j: number): DrinkingPlace | undefined => {
    if (Math.max(Math.abs(i), Math.abs(j)) > most || cells.node(i, j) !== OPEN) return undefined;
    const toWater = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).find(([a, b]) => cells.node(i + a, j + b) === WATER);
    return toWater && { name: `bank ${i} ${j}`, bankM: [(i + 0.45 * toWater[0]) * OPEN_M, (j + 0.45 * toWater[1]) * OPEN_M] };
  };
  const nearestBanks = (x: number, y: number, reachM: number): readonly DrinkingPlace[] => {
    const ci = Math.round(x / OPEN_M), cj = Math.round(y / OPEN_M), rings = Math.min(Math.ceil(reachM / OPEN_M), 2 * most);
    const found: DrinkingPlace[] = [];
    for (let ring = 0, last = rings; ring <= last; ring++) {
      for (let i = -ring; i <= ring; i++) {
        for (let j = -ring; j <= ring; j += Math.abs(i) === ring ? 1 : Math.max(1, 2 * ring)) {
          const bank = bankAt(ci + i, cj + j);
          if (bank) found.push(bank);
        }
      }
      if (found.length) last = Math.min(last, Math.ceil(Math.SQRT2 * (ring + 1)));
    }
    return found;
  };
  const known = new Map<string, readonly DrinkingPlace[]>();
  const drinkingPlaces: PlaceGround['drinkingPlaces'] = ([x, y], reachM) => {
    const key = [Math.round(x / OPEN_M), Math.round(y / OPEN_M), Math.ceil(reachM / OPEN_M)].join(' ');
    let banks = known.get(key);
    if (!banks) known.set(key, banks = nearestBanks(x, y, reachM));
    return banks;
  };
  const place: PlaceGround = { sideM, openShare: 1, feedsEvenly: true, heightM, foodShare: (x, y) => Number(openAt(x, y)), openAt, drinkingPlaces };
  return { place, get fault() { return fault; } };
}

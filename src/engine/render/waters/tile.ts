import { CELLS, direction, nodeAt, STORE, texelM } from '../../../core/math/geometry/cube';
import { dot, len, scale, unit, type Vector3 } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import type { Waters } from '../../../makers/land/waters/gives';
import type { WaterLight, WaterLightAt } from '../../../makers/land/waters/light/incident';
import type { WaterReading } from '../../../makers/land/waters/face';
import type { Answer } from '../../../universe/address/faces';
import { SECOND, type Moment } from '../../../universe/time/clock';
import { GROUND_SIDE } from '../debug-picture/surface/sphere';
import { BOUNDS_WORDS } from '../ground/relief';
import type { GroundSamples } from '../matter/gives';

// source: OURS, a reading works out its tides, sounds and words when they are asked for, and sending or weighing a tile would ask for them all
export type DrawnWater = Pick<WaterReading, 'surfacePresent' | 'bodyKind' | 'depthM' | 'surfaceLevelM' | 'stillLevelM' | 'bedHeightM' | 'figureRiseM' | 'levelUp' | 'flowSpeedMS' | 'liquidRecord' | 'iceCoverShare' | 'iceThicknessM' | 'ice' | 'wave' | 'column'>;
const drawnOf = ({ surfacePresent, bodyKind, depthM, surfaceLevelM, stillLevelM, bedHeightM, figureRiseM, levelUp, flowSpeedMS, liquidRecord, iceCoverShare, iceThicknessM, ice, wave, column }: WaterReading): DrawnWater => ({ surfacePresent, bodyKind, depthM, surfaceLevelM, stillLevelM, bedHeightM, figureRiseM, levelUp, flowSpeedMS, liquidRecord, iceCoverShare, iceThicknessM, ice, wave, column });

export interface WaterCorner {
  readonly reading: DrawnWater;
  readonly clearanceM: number;
  readonly light?: WaterLight;
}

export interface WaterTile {
  readonly groundM: readonly Vector3[];
  readonly pointsM: Vector3[];
  readonly corners: readonly WaterCorner[];
  readonly raisedM?: readonly number[];
  readonly crestM?: number;
}
// source: OURS, a bay may lie between dry corners; the lowest place of the page then stands behind the 25 corners as one more, and its water is laid on under all of them

export type Bed = Pick<GroundSamples, 'tile' | 'above' | 'radiusM'> & Partial<Pick<GroundSamples, 'pointsM' | 'relief'>> & {
  // source: OURS, a hand gets the lowest place of a page and not its 50 KB of texels
  readonly lowM?: Vector3;
};

export function lowest({ tile: { face, level, i, j }, pointsM, relief, lowM }: Bed): Vector3 | undefined {
  if (lowM || !pointsM || !relief) return lowM;
  const at = (x: number, y: number) => relief[BOUNDS_WORDS + (y + 1) * STORE + x + 1]!, middleM = len(pointsM[0]!) - at(0, 0);
  let leastM = Infinity, x = 0, y = 0;
  for (let n = 0; n < (CELLS + 1) ** 2; n++) {
    const across = n % (CELLS + 1), down = Math.floor(n / (CELLS + 1)), heightM = at(across, down);
    if (heightM < leastM) [leastM, x, y] = [heightM, across, down];
  }
  return scale(direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)), middleM + leastM);
}

const grid = ({ tile: { face, level, i, j } }: Bed): Vector3[] => {
  const at = (k: number, n: number) => nodeAt(level, (k + n / GROUND_SIDE) * CELLS), all: Vector3[] = [];
  for (let y = 0; y <= GROUND_SIDE; y++) for (let x = 0; x <= GROUND_SIDE; x++) all.push(direction(face, at(i, x), at(j, y)));
  return all;
};

export function seaCorner(way: Vector3, cellM: number, waters: Waters, lightAt?: WaterLightAt): Answer<WaterCorner> {
  const spot = { direction: way, cellM }, reading = waters.at(spot);
  if (!reading.ok) return reading;
  const light = lightAt ? lightAt(spot, reading.value) : succeeded(null);
  return light.ok ? succeeded({ reading: drawnOf(reading.value), clearanceM: 0, ...light.value && { light: light.value } }) : light;
}

// source: ESTIMATE, the light of a place turns by a thirtieth in 15 s where the Sun stands at its edge, and the slower the higher or the deeper it stands; the sea of a tide rises by less than 2 cm in the longest of these times
const LEAST_S = 15, HIGHER = 10;
export function lightLasts({ corners, pointsM }: Pick<WaterTile, 'corners' | 'pointsM'>): Moment {
  const lowest = corners.reduce((least, { light }, n) => light ? Math.min(least, Math.abs(dot(light.sun, unit(pointsM[n]!)))) : least, 1);
  return BigInt(Math.round(LEAST_S * (1 + HIGHER * lowest))) * SECOND;
}

const lowestM = ({ pointsM, relief }: Bed) => pointsM && relief ? len(pointsM[0]!) - relief[BOUNDS_WORDS + STORE + 1]! + relief[0]! : undefined;
// source: OURS, a tile reads its ground at its corners, and where all of them are dry at the lowest place of the page too; ground that has moved there by less than is seen leaves it as it is
export function standsOn({ page, made: { tile } }: { readonly page: Bed; readonly made: { readonly tile: Pick<WaterTile, 'corners'> } }, now: Bed, leastM: number): boolean {
  if (page === now) return true;
  const { pointsM: was } = page, { pointsM: is } = now;
  if (page.radiusM !== now.radiusM || !was !== !is) return false;
  if (was && is && was.some((point, n) => Math.hypot(...point.map((x, k) => x - is[n]![k]!)) > leastM)) return false;
  if (tile.corners.some(({ clearanceM }, n) => n < (GROUND_SIDE + 1) ** 2 && clearanceM > 0)) return true;
  const low = lowestM(page), lowNow = lowestM(now);
  return low === lowNow || low !== undefined && lowNow !== undefined && Math.abs(low - lowNow) <= leastM;
}

// source: OURS, a dry place may hold a pond that is narrower than the way between two corners, and it comes once the ground stands
const POND_PX = .9;
// source: OURS, water shows whole where no wider tile stands for it. Where one does, a finer tile moves its surface and its shore by the half of the way between two corners of the wider one, and only where that one tells of water
export function waterChangesPx(radiusPx: number, { i, j }: Pick<Bed['tile'], 'i' | 'j'>, wider?: Pick<WaterTile, 'corners'>): number {
  if (!wider) return radiusPx;
  const half = GROUND_SIDE / 2, row = GROUND_SIDE + 1, places = (half + 1) ** 2;
  let wet = 0;
  for (let n = 0; n < places; n++) wet += Number(wider.corners[((j & 1) * half + Math.floor(n / (half + 1))) * row + (i & 1) * half + n % (half + 1)]!.clearanceM > 0);
  return Math.max(POND_PX, radiusPx * Math.SQRT2 / GROUND_SIDE * wet / places);
}

export function waterTile(page: Bed, waters: Waters, lightAt?: WaterLightAt): Answer<WaterTile> {
  const cellM = texelM(page.radiusM, page.tile.level) * CELLS / GROUND_SIDE;
  const corners: WaterCorner[] = [];
  const pointsM: Vector3[] = [];
  const groundM: Vector3[] = [];
  const add = (known: Vector3): Answer<void> => {
    const way = unit(known), spot = { direction: way, cellM };
    const found = waters.at(spot);
    if (!found.ok) return found;
    const water = found.value;
    // source: OURS, the bed that the waters themselves read stands for ground that is not made yet, or never is under deep water
    const figureM = page.radiusM + (water.figureRiseM ?? 0), bedM = page.pointsM ? known : scale(way, figureM + water.bedHeightM), groundRadiusM = len(bedM);
    groundM.push(bedM);
    // source: OURS, the corners give the mean sea of their place, for its waves are drawn in each pixel
    const surfaceRadiusM = figureM + water.surfaceLevelM - water.wave.oscillationM;
    const clearanceM = water.surfacePresent
      ? surfaceRadiusM - groundRadiusM
      : Math.min(0, figureM + water.stillLevelM - Math.max(groundRadiusM, figureM + water.bedHeightM));
    const light = clearanceM > 0 && lightAt ? lightAt(spot, water) : succeeded(null);
    if (!light.ok) return light;
    corners.push({ reading: drawnOf(water), clearanceM, ...(light.value && { light: light.value }) });
    if (water.surfacePresent) {
      pointsM.push(scale(way, surfaceRadiusM));
    } else pointsM.push(bedM);
    return succeeded(undefined);
  };
  for (const known of page.pointsM ?? grid(page)) {
    const added = add(known);
    if (!added.ok) return added;
  }
  const low = corners.some(({ clearanceM }) => clearanceM > 0) ? undefined : lowest(page);
  if (low) {
    const added = add(low);
    if (!added.ok) return added;
    if (!(corners.at(-1)!.clearanceM > 0)) for (const row of [corners, pointsM, groundM]) row.pop();
  }
  return succeeded({ groundM, pointsM, corners });
}

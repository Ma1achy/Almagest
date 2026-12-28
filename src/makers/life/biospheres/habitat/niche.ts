import { byName, draw } from '../../../../core/random/chain';
import { clamp, smooth } from '../../../land/terrain-processes/noise';
import type { BarrierCost, BarrierGraph, RegionInfo } from './barriers';
import { lightUnder, PATCH_M, type Place, type PlaceConditions } from './conditions';
import { breathOf, livesIn, realmOf, REALMS, usedMedia, type Realm } from './media';
import { withinTolerance, type NeedAxis, type SpeciesRecord } from '../record';

export type Outside = NeedAxis | 'medium';
export interface NeedEvaluation {
  readonly fit: number;
  readonly factors: Readonly<Partial<Record<Outside, number>>>;
  readonly values: Readonly<Partial<Record<NeedAxis, number>>>;
  readonly limiting: Outside;
  readonly outside: readonly Outside[];
}

interface ReachabilityResult {
  readonly reaches: boolean;
  readonly score: number;
  readonly barrier: BarrierCost;
  readonly reason: string;
}

export interface LocalVariant {
  readonly speciesId: string;
  readonly massScale: number;
  readonly heightScale: number;
  readonly coatScale: number;
  readonly pigmentShift: number;
  readonly collectorScale: number;
  readonly notes: readonly string[];
}

const DAY_OUT_S = 3 * 3600;

export const homeRealm = (species: SpeciesRecord): Realm => livesIn(species.media, 'water') > 0.95 ? 'wet' : 'dry';
export const rooted = (species: SpeciesRecord): boolean => species.body.speedMS.value === 0 && species.ways.locomotion !== 'drift';
const roamM = (species: SpeciesRecord): number =>
  Math.max(PATCH_M, Math.sqrt(species.body.homeRangeM2.value / Math.PI), species.media.feeds.air > 0 ? species.body.speedMS.value * DAY_OUT_S : 0);

export function depthOf(species: SpeciesRecord, wet: PlaceConditions, shore: boolean): number {
  if ((rooted(species) || species.byTheFloor) && !shore) return wet.depthM;
  const { depthM } = species.needs, breath = breathOf(species.media, species.body.massKg.value);
  const dives = breath.gills || !breath.lungs ? Infinity : Math.max(2, breath.holdS * species.body.speedMS.value / 3);
  return clamp(-Math.min(0, depthM.optHi), 0.5, Math.max(0.5, Math.min(wet.depthM, dives)));
}

export const wetFaceOf = (species: SpeciesRecord, place: Place): PlaceConditions | undefined =>
  place.wet && place.wet.saltPpt <= species.needs.saltPpt.max ? place.wet : place.fresh && species.needs.saltPpt.min <= 0 ? place.fresh : place.wet;

function needsOn(species: SpeciesRecord, face: PlaceConditions, light: number, signedHeightM: number) {
  const n = species.needs;
  const values: Record<NeedAxis, number> = {
    warmthC: face.meanWarmthC, coldestMonthC: face.coldestMonthC, warmestMonthC: face.warmestMonthC, rainMmYr: face.rainMmYr,
    lightShare: light, soilShare: face.soilShare, saltPpt: face.saltPpt, depthM: signedHeightM,
    gravityMS2: face.gravityMS2, pressurePa: face.pressurePa, oxygenShare: face.oxygenShare,
  };
  const axes = Object.keys(values) as NeedAxis[];
  return { values, factors: axes.map(axis => [axis, withinTolerance(n[axis], values[axis])] as const) };
}

export function evaluateNeeds(species: SpeciesRecord, place: Place, underCanopy?: number): NeedEvaluation {
  const factors: Partial<Record<Outside, number>> = {}, values: Partial<Record<NeedAxis, number>> = {}, outside: Outside[] = [], roam = roamM(species);
  let log = 0;
  for (const realm of REALMS) {
    const share = usedMedia(species.media).filter(m => realmOf(m) === realm).reduce((a, m) => a + livesIn(species.media, m), 0);
    if (share <= 0) continue;
    const face = realm === 'wet' ? wetFaceOf(species, place) : place.dry;
    if (!face) {
      const near = realm === 'wet' ? place.waterWithinM : place.landWithinM, met = Math.max(0, 1 - near / (2 * roam));
      factors.medium = Math.min(factors.medium ?? 1, met);
      if (met <= 0 || share > 0.95) outside.push('medium');
      else log += share * Math.log(met);
      continue;
    }
    const depth = realm === 'wet' ? depthOf(species, face, place.landShare > 0) : 0;
    const light = realm === 'wet' ? lightUnder(face, depth) : underCanopy ?? face.lightShare;
    const on = needsOn(species, face, light, realm === 'wet' ? -depth : face.elevationM);
    for (const [axis, met] of on.factors) {
      if (met <= 0 && !outside.includes(axis)) outside.push(axis);
      else log += share * Math.log(Math.max(met, 1e-12));
      if (met < (factors[axis] ?? Infinity)) { factors[axis] = met; values[axis] = on.values[axis]; }
    }
  }
  const limiting = (Object.keys(factors) as Outside[]).reduce<Outside>((low, axis) => factors[axis]! < (factors[low] ?? Infinity) ? axis : low, 'medium');
  return { fit: outside.length ? 0 : Math.exp(log / 3), factors, values, limiting, outside };
}

const crossing = (species: SpeciesRecord, target: RegionInfo, worldSeed: number, use: 'barrier.mtn' | 'barrier.sea') =>
  draw(byName(worldSeed, 'community', `${species.id}->${target.address}`), use);

const EVERYWHERE_KM = 20_000;

export function reachability(species: SpeciesRecord, target: RegionInfo, barriers: BarrierGraph, worldSeed: number): ReachabilityResult {
  const barrier = barriers.barrierBetween(species.regionHome, target.id), { seaCross, mountainCross, rangeKm } = species.dispersal;
  const no = (reason: string) => ({ reaches: false, score: 0, barrier, reason }), yes = (score: number, reason: string) => ({ reaches: true, score, barrier, reason });
  if (barrier.sameRegion) return yes(1, 'Native to this region');
  if (rangeKm >= EVERYWHERE_KM) return yes(1, 'Carried everywhere by wind and water');
  if (homeRealm(species) === 'wet') {
    if (!target.isSea) return no('Lives in water alone');
    if (barrier.maxMountainM > 0) return no('Separated by land');
    const score = clamp(seaCross * (0.35 + 0.65 * Math.exp(-barrier.greatCircleKm / Math.max(500, rangeKm * 3))), 0, 1);
    return score > 0.08 ? yes(score, 'Dispersed through one ocean') : no('Too far across the ocean');
  }
  if (barrier.sameLandmass && barrier.seaKm === 0) {
    const passes = mountainCross * Math.exp(-Math.max(0, barrier.maxMountainM - 1500) / 1800), ridge = Math.round(barrier.maxMountainM);
    const over = passes >= 0.45 || crossing(species, target, worldSeed, 'barrier.mtn') < passes * 0.6;
    return over ? yes(clamp(0.4 + 0.6 * passes, 0.15, 1), `Crossed mountains of ${ridge} m`) : no(`Stopped by mountains of ${ridge} m`);
  }
  const km = Math.round(barrier.seaKm), chance = seaCross * Math.exp(-barrier.seaKm / (60 + 900 * seaCross ** 2));
  const over = chance >= 0.55 || seaCross >= 0.25 && crossing(species, target, worldSeed, 'barrier.sea') < chance * 0.55;
  return over ? yes(clamp(0.35 + 0.65 * chance, 0.2, 1), `Crossed ${km} km of sea`) : no(`Stopped by ${km} km of sea`);
}

export function localVariation(species: SpeciesRecord, place: Place, region: RegionInfo | undefined, worldSeed: number): LocalVariant {
  const face = (homeRealm(species) === 'wet' ? wetFaceOf(species, place) : place.dry) ?? place.dry ?? place.wet!;
  const { optLo, optHi } = species.needs.warmthC, warmer = clamp(face.meanWarmthC - (optLo + optHi) / 2, -20, 20);
  const drift = (draw(byName(worldSeed, 'species', `${species.id}@${region?.address ?? 'nowhere'}`), 'var.drift') - 0.5) * 0.12;
  // source: PRIOR sizes for Bergmann's rule (Meiri & Dayan 2003 for its sign), stunting by wind and slope
  const byCold = species.coat.tags.includes('endotherm') ? Math.exp(-warmer * 0.012) : Math.exp(warmer * 0.006), massScale = clamp(byCold * (1 + drift), 0.65, 1.45);
  const heightScale = clamp(massScale ** (1 / 3) * (1 - 0.28 * smooth(8, 22, face.windMS)) * (1 - 0.22 * smooth(0.25, 0.9, face.slope)), 0.55, 1.35);
  const coatScale = clamp(Math.exp(-warmer * 0.028) * (1 + 0.15 * smooth(10, 24, face.windMS)), 0.6, 1.75);
  const pigmentShift = clamp(-0.18 * (face.lightShare - 0.55) + 0.08 * smooth(0.3, -0.3, face.aspectSun), -0.3, 0.3);
  const collectorScale = clamp(1 + 0.35 * smooth(0.45, 0.08, face.lightShare), 0.8, 1.45);
  const notes = [
    heightScale < 0.88 && 'low from wind and slope', coatScale > 1.15 && 'thicker coat in the cold', coatScale < 0.85 && 'lighter coat in the warm',
    collectorScale > 1.12 && 'larger leaves or eyes in dim light', pigmentShift > 0.06 && 'darker in the shade', pigmentShift < -0.06 && 'paler in the sun',
  ].filter((note): note is string => !!note);
  return { speciesId: species.id, massScale, heightScale, coatScale, pigmentShift, collectorScale, notes };
}

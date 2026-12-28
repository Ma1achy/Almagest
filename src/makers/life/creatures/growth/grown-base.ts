import { draw } from '../../../../core/random/chain';
import { pow } from '../../../../core/math/det';
import { DEFAULT_LIMITS_BY_ROLE, type BaseBodyDesign, type BasePartSpec, type BaseSegmentSpec } from './bases/design';
import { GILLS, LUNGS, MEDIA, usualWingM2, type Habits, type Medium, type Shares } from '../media';
import type { SpeciesRecord, Vec3 } from './types';

export interface GrownAsk {
  readonly massKg?: number;
  readonly heightM?: number;
  readonly lengthM?: number;
  readonly media?: Partial<Shares>;
  readonly trophic?: SpeciesRecord['trophic'];
  readonly legPairs?: number;
  readonly shown?: Partial<Pick<BaseBodyDesign, 'homeKind' | 'builderKind' | 'playerVisible'>>;
}

// source: ours: how often a medium is among those a drawn body is made for
const OFTEN: Shares = { land: 0.7, water: 0.4, climb: 0.2, air: 0.25, burrow: 0.15 };
export function mediaDrawn(seed: number): Partial<Shares> {
  const taken = MEDIA.filter((_, i) => draw(seed, 'media.has', i) < OFTEN[MEDIA[i]!]), of = taken.length ? taken : (['land'] as const);
  return Object.fromEntries(of.map((m, i) => [m, 0.2 + draw(seed, 'media.share', i)]));
}
export function inWhole(media: Partial<Shares>): Shares {
  const of = (m: Medium) => Math.max(0, media[m] ?? 0), sum = MEDIA.reduce((all, m) => all + of(m), 0) || 1;
  return { land: of('land') / sum, water: of('water') / sum, climb: of('climb') / sum, air: of('air') / sum, burrow: of('burrow') / sum };
}

const SOME = 0.03, WATER_ONLY = 0.95, AMPHIBIOUS = 0.25;
function habitsFor(w: Shares, seed: number): Habits {
  if (w.water > WATER_ONLY) return { breath: GILLS };
  if (w.water < AMPHIBIOUS || w.air > SOME || draw(seed, 'media.breath') < 0.5) return { breath: LUNGS };
  const skin = 0.4 * w.water;
  return { breath: { lungs: 1 - skin, gills: 0, skin }, youngBreath: GILLS };
}

type Place = Partial<Omit<BasePartSpec, 'id' | 'role' | 'segments'>>;
function part(id: string, role: BasePartSpec['role'], parentPartId: string | null, segments: readonly BaseSegmentSpec[], at: Place = {}): BasePartSpec {
  const [limitsMinRad, limitsMaxRad] = DEFAULT_LIMITS_BY_ROLE[role];
  return { id, role, parentPartId, attachShare: 1, sideOffsetM: 0, upOffsetM: 0, mirrorPair: false, pairIndex: 0, ringCount: 1, sproutAgeShare: 0, segments, limitsMinRad, limitsMaxRad, ...at };
}
const piece = (lengthM: number, pitchDeg: number, yawDeg: number, radiusM: number, acrossM = 0): BaseSegmentSpec => ({ lengthM, pitchDeg, yawDeg, radiusM, ...acrossM > 0 && { acrossM } });

export function makeProceduralCreatureBase(id: string, seed: number, ask: GrownAsk = {}): BaseBodyDesign {
  const w = inWhole(ask.media ?? mediaDrawn(seed)), massKg = ask.massKg ?? Math.max(0.35, pow(10, -0.2 + 2.8 * draw(seed, 'proc.mass')));
  // source: McMahon 1973 geometric/elastic similarity height ~ 0.42 * M^(1/3)
  const heightM = ask.heightM ?? Math.max(0.12, 0.92 * pow(massKg / 25, 1 / 3) * (0.85 + 0.35 * draw(seed, 'proc.tall')));
  const lengthM = ask.lengthM ?? heightM * (1.45 + 0.95 * w.water + 0.5 * w.burrow), thick = Math.max(0.0015, heightM * (0.19 - 0.03 * w.water));
  const stands = w.land + w.climb + w.burrow + w.air > SOME, holds = w.climb > 0.4, digs = w.burrow > SOME, grips = w.climb + w.burrow > 0.1, swims = w.water > SOME;
  const pick = draw(seed, 'proc.pairs'), legPairs = ask.legPairs ?? (!stands ? 0 : w.air > 0.6 ? 1 : grips || pick >= 0.18 ? (pick < 0.82 ? 2 : 3) : 1);
  const hipM = heightM * (legPairs ? 0.58 * (1 - 0.45 * w.water) * (1 - 0.45 * w.burrow) : 0.5), level = w.water, trophic = ask.trophic ?? (['herbivore', 'omnivore', 'carnivore'] as const)[Math.min(2, Math.floor(3 * draw(seed, 'proc.trophic') ** 1.6))]!;
  const parts: BasePartSpec[] = [
    part('spine', 'trunk', null, [piece(lengthM * 0.28, 3, 0, thick * 0.95), piece(lengthM * 0.28, -2, 0, thick)], { attachShare: 0 }),
    part('neck', 'neck', 'spine', [piece(heightM * (0.22 - 0.14 * level), 36 * (1 - level), 0, thick * 0.46)], { upOffsetM: thick * 0.2 }),
    part('head', 'head', 'neck', [piece(heightM * 0.21, -14 * (1 - level), 0, thick * 0.52)]),
    part('tail', 'tail', 'spine', [piece(lengthM * 0.22, 188, 0, thick * 0.42), piece(lengthM * 0.2, 194, 0, thick * 0.22, swims ? heightM * 0.55 * Math.sqrt(w.water) : 0)], { attachShare: 0, sproutAgeShare: 0.04 }),
  ];
  for (let p = 0; p < legPairs; p++) {
    const fore = p === legPairs - 1, digger = digs && fore, hand = holds && fore && legPairs > 1, stout = thick * 0.28 * (digger ? 1 + 1.6 * Math.sqrt(w.burrow) : 1), webM = swims ? hipM * 0.6 * Math.sqrt(w.water) : 0;
    parts.push(part(`${hand ? 'arm' : 'leg'}_${p}`, hand ? 'arm' : 'leg', 'spine', [piece(hipM * 0.58, -62, 5, stout), piece(hipM * 0.6, -118, -2, stout * 0.74, hand ? 0 : webM)], {
      attachShare: legPairs === 1 ? 0.42 : 0.12 + 0.76 * p / (legPairs - 1), sideOffsetM: thick * 0.72, upOffsetM: -thick * 0.22, mirrorPair: true, pairIndex: p,
      ...!hand && { footKind: grips || trophic === 'carnivore' ? 'claw' : swims ? 'pad' : draw(seed, 'proc.foot', p) < 0.45 ? 'hoof' : 'paw' },
    }));
  }
  if (w.air > SOME) {
    // source: Elliott et al. 2013, PNAS 110:9380: a wing that also swims is a smaller wing. How much smaller is ours
    const areaM2 = usualWingM2(massKg) * (1 - 0.6 * w.water / (w.water + w.air)), chord = 0.32, halfM = Math.sqrt(areaM2 / (2 * chord));
    parts.push(part('wing_fore', 'wing', 'spine', [piece(halfM * 0.46, 8, 86, thick * 0.22, halfM * chord), piece(halfM * 0.54, -3, 94, thick * 0.12, halfM * chord)], { attachShare: 0.72, sideOffsetM: thick * 0.75, upOffsetM: thick * 0.25, mirrorPair: true, sproutAgeShare: 0.05 }));
  }
  if (swims && !legPairs) parts.push(part('side_fin', 'fin', 'spine', [piece(lengthM * 0.22, -16, 74, thick * 0.18, lengthM * 0.12), piece(lengthM * 0.14, -22, 84, thick * 0.09, lengthM * 0.08)], { attachShare: 0.68, sideOffsetM: thick * 0.85, upOffsetM: -thick * 0.15, mirrorPair: true }));
  if (w.land > 0.6 && draw(seed, 'proc.horns') > 0.62) parts.push(part('brow_horn', 'horn', 'head', [piece(heightM * 0.18, 58, 22, thick * 0.12)], { attachShare: 0.38, sideOffsetM: thick * 0.25, upOffsetM: thick * 0.32, mirrorPair: true, sproutAgeShare: 0.26 }));

  const shade = (use: string, least: number, more: number) => least + more * draw(seed, use), primaryRgb: Vec3 = [shade('rgb.r', 0.22, 0.36), shade('rgb.g', 0.19, 0.32), shade('rgb.b', 0.15, 0.28)];
  return {
    id, sourceKind: 'bred-generator', kind: ask.shown?.builderKind ? 'builder' : 'animal', trophic, playerVisible: true, ...ask.shown, imagined: true,
    referenceMassKg: massKg, referenceHeightM: heightM, referenceLengthM: lengthM, canopyRadiusM: lengthM * 0.5, densityKgM3: w.air > SOME ? 880 : 1030, rootPosM: [0, 0, hipM], parts,
    coatWord: w.water > 0.6 ? 'scale' : draw(seed, 'proc.coat') < 0.5 ? 'fur' : 'skin', patternWord: trophic === 'carnivore' ? 'spotted' : 'countershaded', primaryRgb, secondaryRgb: [Math.min(1, primaryRgb[0] * 1.25), Math.min(1, primaryRgb[1] * 1.22), Math.min(1, primaryRgb[2] * 1.18)],
    bioluminescenceWPerSr: w.water > WATER_ONLY && draw(seed, 'proc.glow') > 0.7 ? 0.03 : 0, eyeCount: 2, eyeRadiusM: 0.0095 * pow(massKg, 0.21), voiceKind: w.water > WATER_ONLY ? 'swim-bladder' : 'larynx', mouthKind: trophic === 'filter' ? 'filter-comb' : 'jaw',
    coatRoughness: 0.62, habits: habitsFor(w, seed),
  };
}

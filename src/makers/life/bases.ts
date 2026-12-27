import { byName, draw } from '../../core/chain';
import { BUSHES, SPECIES } from '../flora/growth/species';
import { KINDS as OLD_AGE_KINDS } from '../flora/growth/clock';
import { FISH } from '../fauna/reef/swim';
import { IDEAS } from '../fauna/plans/records/ideas';
import { NEEDS, type LandName, type Needs as AlienNeeds } from '../alien/wild/needs';
import { leafFor } from '../land/patterns/biomes';
import { LAWS } from '../alien/life-core/genome';
import { alike, shares, type MediaUse } from './habitat/media';
import {
  GUTS,
  quantity,
  tolerance,
  type BaseSource,
  type LifeStage,
  type PartRecord,
  type Role,
  type SpeciesNeeds,
  type SpeciesRecord,
  type SpeciesWays,
} from './record';

const AT_HOME = {
  land: alike({ land: 1 }), sea: alike({ water: 1 }), shore: alike({ land: 1, water: 1 }),
  air: { feeds: shares({ air: 0.8, land: 0.2 }), rests: shares({ land: 1 }), breeds: shares({ land: 1 }), young: shares({ land: 1 }) },
  pond: { feeds: shares({ land: 0.7, water: 0.3 }), rests: shares({ land: 0.6, water: 0.4 }), breeds: shares({ water: 1 }), young: shares({ water: 1 }) },
  soil: alike({ land: 0.6, burrow: 0.4 }), den: { feeds: shares({ land: 1 }), rests: shares({ land: 0.4, burrow: 0.6 }), breeds: shares({ burrow: 1 }), young: shares({ burrow: 0.7, land: 0.3 }) },
  boughs: { feeds: shares({ land: 0.8, climb: 0.2 }), rests: shares({ land: 0.5, climb: 0.5 }), breeds: shares({ land: 1 }), young: shares({ land: 1 }) },
} satisfies Record<string, MediaUse>;

const EARTH_GRAVITY = tolerance(3.5, 7.5, 13.5, 22, 'm/s2');
const EARTH_PRESSURE = tolerance(25_000, 70_000, 220_000, 600_000, 'Pa');
const EARTH_OXYGEN = tolerance(0.05, 0.14, 0.30, 0.42, 'share');
const LOW_OXYGEN = tolerance(0, 0, 0.35, 0.50, 'share');
const LAND_DEPTH = tolerance(0, 0, 3800, 5800, 'm');
const FRESH_SALT = tolerance(0, 0, 3, 8, 'g/kg');
const SALT_TOLERANT = tolerance(0, 0, 36, 48, 'g/kg');
const MARINE_SALT = tolerance(18, 30, 40, 52, 'g/kg');

function rainFromWet(T: number, wet: number, dw: number) {
  const denom = Math.max(T, -8) + 10;
  const toRain = (w: number) => Math.max(0, Math.min(9000, Math.max(0, w) * 60 * denom));
  const lo = toRain(Math.max(0.01, wet - 2.1 * dw));
  const optLo = toRain(Math.max(0.03, wet - 0.85 * dw));
  const optHi = toRain(Math.min(1.15, wet + 0.85 * dw));
  const hi = Math.max(optHi + 300, toRain(Math.min(1.45, wet + 2.2 * dw)));
  return tolerance(lo, optLo, optHi, hi, 'mm/yr');
}

function makeCoat(name: string, kind: string, thicknessMm: number, albedo: readonly [number, number, number], tags: readonly string[]): PartRecord {
  return {
    name,
    kind,
    quantities: {
      thicknessMm: quantity(thicknessMm, 'mm', 0.05, 120),
      reflectR: quantity(albedo[0], 'share', 0.01, 0.95),
      reflectG: quantity(albedo[1], 'share', 0.01, 0.95),
      reflectB: quantity(albedo[2], 'share', 0.01, 0.95),
    },
    tags,
  };
}

function makeBodyFromParams(p: {
  massKg: number;
  heightM: number;
  lengthM: number;
  canopyRadiusM: number;
  speedMS: number;
  groupSize: number;
  lai: number;
  generationYr: number;
  ectotherm?: boolean;
}) {
  // source: Kleiber 1932 basal metabolic scaling; endotherm ~3.4 W/kg^0.75, ectotherm/plant ~0.35 W/kg^0.75
  const k = p.ectotherm ? 0.35 : 3.4;
  const metabolicW = Math.max(1e-4, k * Math.max(1e-4, p.massKg) ** 0.75);
  const homeRangeM2 = p.speedMS > 0 ? Math.max(10, 450 * Math.max(0.01, p.massKg) ** 1.05) : Math.max(0.05, Math.PI * p.canopyRadiusM * p.canopyRadiusM);
  return {
    massKg: quantity(p.massKg, 'kg', 1e-6, 2e5),
    heightM: quantity(p.heightM, 'm', 0.002, 140),
    lengthM: quantity(p.lengthM, 'm', 0.002, 140),
    canopyRadiusM: quantity(p.canopyRadiusM, 'm', 0.005, 45),
    metabolicW: quantity(metabolicW, 'W', 1e-6, 5e4),
    speedMS: quantity(p.speedMS, 'm/s', 0, 45),
    groupSize: quantity(p.groupSize, 'individuals', 1, 2000),
    homeRangeM2: quantity(homeRangeM2, 'm2', 0.01, 1e9),
    lai: quantity(p.lai, 'm2/m2', 0, 12),
    generationYr: quantity(p.generationYr, 'yr', 0.01, 500),
  };
}

export function earthMicrobeBases(worldSeed: number, starTempK: number): SpeciesRecord[] {
  const leaf = leafFor(starTempK);
  const matColor: [number, number, number] = [0.09 * leaf[0], 0.19 * leaf[1], 0.07 * leaf[2]];
  const bases: SpeciesRecord[] = [
    {
      id: 'base:earth:photomat',
      seed: byName(worldSeed, 'species', 'earth:photomat'),
      name: 'tidal photomat',
      origin: 'earth',
      baseDesign: { source: 'earth-flora', originalName: 'tidal photomat', diverged: false },
      role: 'producer',
      trophicLevel: 1,
      media: AT_HOME.sea,
      gut: GUTS.producer,
      cladeId: 'clade:phototroph:mat',
      parentId: 'clade:luca',
      divergedGyr: 0.5,
      extinctGyr: null,
      minEra: 'slime',
      regionHome: 0,
      dispersal: { seaCross: 0.95, mountainCross: 0.7, rangeKm: 20_000 },
      needs: {
        warmthC: tolerance(-2, 8, 38, 58, 'C'),
        coldestMonthC: tolerance(-15, -2, 34, 52, 'C'),
        warmestMonthC: tolerance(2, 12, 44, 65, 'C'),
        rainMmYr: tolerance(0, 0, 8000, 12000, 'mm/yr'),
        lightShare: tolerance(0.01, 0.08, 1.0, 1.5, 'share'),
        soilShare: tolerance(0, 0, 1, 1, 'share'),
        saltPpt: tolerance(0, 0, 42, 65, 'g/kg'),
        depthM: tolerance(-30, -8, 15, 60, 'm'),
        gravityMS2: tolerance(1, 3, 25, 40, 'm/s2'),
        pressurePa: tolerance(1000, 15_000, 500_000, 2e6, 'Pa'),
        oxygenShare: LOW_OXYGEN,
      },
      body: makeBodyFromParams({ massKg: 0.02, heightM: 0.02, lengthM: 0.3, canopyRadiusM: 0.25, speedMS: 0, groupSize: 1, lai: 1.4, generationYr: 0.02, ectotherm: true }),
      coat: makeCoat('mucilage', 'biofilm', 2, matColor, ['photosynthetic', 'wet']),
      parts: [{ name: 'lamina', kind: 'mat', quantities: { thickMm: quantity(8, 'mm', 1, 60) }, tags: ['stromatolite', 'producer'] }],
      ways: { locomotion: 'sessile', diet: 'sunlight', activity: 'day', social: 'colony', shelter: 'mineral crust', seasonal: 'evergreen' },
      causes: ['Early microbial film thriving in shallow lit water before complex canopies'],
    },
    {
      id: 'base:earth:vent-mat',
      seed: byName(worldSeed, 'species', 'earth:vent-mat'),
      name: 'vent sulphur mat',
      origin: 'earth',
      baseDesign: { source: 'earth-flora', originalName: 'vent sulphur mat', diverged: false },
      role: 'producer',
      trophicLevel: 1,
      media: AT_HOME.sea,
      gut: GUTS.producer,
      cladeId: 'clade:chemotroph:vent',
      parentId: 'clade:luca',
      divergedGyr: 0.4,
      extinctGyr: null,
      minEra: 'slime',
      regionHome: 0,
      dispersal: { seaCross: 1, mountainCross: 0, rangeKm: 20_000 },
      needs: {
        warmthC: tolerance(-2, 2, 48, 85, 'C'),
        coldestMonthC: tolerance(-5, 0, 45, 80, 'C'),
        warmestMonthC: tolerance(0, 4, 55, 95, 'C'),
        rainMmYr: tolerance(0, 0, 12000, 12000, 'mm/yr'),
        lightShare: tolerance(0, 0, 1, 1.5, 'share'),
        soilShare: tolerance(0, 0, 1, 1, 'share'),
        saltPpt: MARINE_SALT,
        depthM: tolerance(-9000, -4000, -50, -5, 'm'),
        gravityMS2: tolerance(1, 3, 25, 40, 'm/s2'),
        pressurePa: tolerance(1000, 15_000, 1e6, 5e6, 'Pa'),
        oxygenShare: LOW_OXYGEN,
      },
      body: makeBodyFromParams({ massKg: 0.015, heightM: 0.03, lengthM: 0.25, canopyRadiusM: 0.2, speedMS: 0, groupSize: 1, lai: 0.8, generationYr: 0.02, ectotherm: true }),
      coat: makeCoat('sulphur film', 'biofilm', 1.5, [0.42, 0.38, 0.16], ['chemosynthetic', 'dark']),
      parts: [{ name: 'filament', kind: 'mat', quantities: { thickMm: quantity(5, 'mm', 1, 40) }, tags: ['chemotroph', 'vent'] }],
      ways: { locomotion: 'sessile', diet: 'hydrogen sulphide', activity: 'always', social: 'colony', shelter: 'chimney rock', seasonal: 'active' },
      causes: ['Chemosynthetic producer powered by seafloor vent heat without sunlight'],
    },
    {
      id: 'base:earth:microbe-decomposer',
      seed: byName(worldSeed, 'species', 'earth:microbe-decomposer'),
      name: 'humus decay mat',
      origin: 'earth',
      baseDesign: { source: 'earth-fungi', originalName: 'humus decay mat', diverged: false },
      role: 'decomposer',
      trophicLevel: 1.5,
      media: AT_HOME.land,
      gut: GUTS.decomposer,
      cladeId: 'clade:decomposer:microbe',
      parentId: 'clade:luca',
      divergedGyr: 0.6,
      extinctGyr: null,
      minEra: 'slime',
      regionHome: 0,
      dispersal: { seaCross: 0.9, mountainCross: 0.9, rangeKm: 20_000 },
      needs: {
        warmthC: tolerance(-15, 2, 32, 50, 'C'),
        coldestMonthC: tolerance(-45, -10, 28, 45, 'C'),
        warmestMonthC: tolerance(0, 8, 38, 55, 'C'),
        rainMmYr: tolerance(20, 150, 5000, 10000, 'mm/yr'),
        lightShare: tolerance(0, 0, 1, 1.5, 'share'),
        soilShare: tolerance(0.02, 0.12, 1, 1, 'share'),
        saltPpt: SALT_TOLERANT,
        depthM: tolerance(-5000, -100, 4200, 6000, 'm'),
        gravityMS2: tolerance(1, 3, 25, 40, 'm/s2'),
        pressurePa: tolerance(1000, 15_000, 1e6, 5e6, 'Pa'),
        oxygenShare: LOW_OXYGEN,
      },
      body: makeBodyFromParams({ massKg: 0.005, heightM: 0.01, lengthM: 0.15, canopyRadiusM: 0.15, speedMS: 0, groupSize: 1, lai: 0, generationYr: 0.02, ectotherm: true }),
      coat: makeCoat('mycelial film', 'hyphae', 1, [0.32, 0.25, 0.18], ['decomposer']),
      parts: [{ name: 'hyphae', kind: 'network', quantities: { reachM: quantity(0.4, 'm', 0.05, 5) }, tags: ['saprotroph'] }],
      ways: { locomotion: 'sessile', diet: 'dead matter', activity: 'always', social: 'colony', shelter: 'litter', seasonal: 'active' },
      causes: ['Breaks down dead organic matter back into soil nutrients'],
    },
  ];
  const decay = bases.find(b => b.id === 'base:earth:microbe-decomposer')!;
  bases.push({
    ...decay, id: 'base:earth:sea-floor-decomposer', seed: byName(worldSeed, 'species', 'earth:sea-floor-decomposer'), name: 'mud decay mat',
    baseDesign: { ...decay.baseDesign, originalName: 'mud decay mat' }, media: AT_HOME.sea,
    needs: { ...decay.needs, warmthC: tolerance(-3, 0, 40, 60, 'C'), coldestMonthC: tolerance(-4, -2, 40, 60, 'C'), warmestMonthC: tolerance(-3, 0, 45, 65, 'C'), rainMmYr: tolerance(0, 0, 12000, 12000, 'mm/yr'), saltPpt: SALT_TOLERANT, depthM: tolerance(-11500, -11000, 0, 1, 'm') },
    ways: { ...decay.ways, shelter: 'mud' }, causes: ['Breaks down what sinks to the floor'],
  });
  return bases;
}

export function earthFloraBases(worldSeed: number, starTempK: number): SpeciesRecord[] {
  const leaf = leafFor(starTempK);
  const out: SpeciesRecord[] = [];
  const entries = [
    ...Object.values(SPECIES).filter(s => !/^(dusk|heavy)-/.test(s.name)),
    ...Object.values(BUSHES),
  ];
  for (const s of entries) {
    const isBush = s.name in BUSHES;
    const isSalt = Boolean((s.niche as { salt?: boolean }).salt);
    const nT = s.niche.T;
    const dT = s.niche.dT;
    const massKg = Math.max(1.5, 480 * Math.PI * (s.D * 0.5) ** 2 * s.H * (isBush ? 2.5 : 0.45));
    const shade = s.niche.shade;
    const lightMin = Math.max(0.02, 0.42 * (1 - shade));
    const needs: SpeciesNeeds = {
      warmthC: tolerance(nT - 2.2 * dT, nT - 0.85 * dT, nT + 0.85 * dT, nT + 2.2 * dT, 'C'),
      coldestMonthC: tolerance(nT - 3.6 * dT - 12, nT - 1.6 * dT - 6, nT + dT, nT + 2.4 * dT + 10, 'C'),
      warmestMonthC: tolerance(Math.max(4, nT - dT + 2), nT + 4, nT + 1.6 * dT + 14, nT + 2.8 * dT + 20, 'C'),
      rainMmYr: rainFromWet(nT, s.niche.wet, s.niche.dw),
      lightShare: tolerance(lightMin, Math.min(0.65, lightMin + 0.2), 1.0, 1.5, 'share'),
      soilShare: tolerance(0.04, 0.20, 1, 1, 'share'),
      saltPpt: isSalt ? SALT_TOLERANT : FRESH_SALT,
      depthM: s.name === 'mangrove' ? tolerance(-1.3, -0.2, 2, 12, 'm') : LAND_DEPTH,
      gravityMS2: EARTH_GRAVITY,
      pressurePa: EARTH_PRESSURE,
      oxygenShare: EARTH_OXYGEN,
    };
    const coatRgb: [number, number, number] = [0.12 * leaf[0], 0.26 * leaf[1], 0.08 * leaf[2]];
    out.push({
      id: `base:earth:flora:${s.name}`,
      seed: byName(worldSeed, 'species', `earth:flora:${s.name}`),
      name: s.name,
      latin: s.latin || undefined,
      origin: 'earth',
      baseDesign: { source: 'earth-flora', originalName: s.name, diverged: false },
      role: 'producer',
      trophicLevel: 1,
      media: s.name === 'mangrove' ? AT_HOME.shore : AT_HOME.land,
      gut: GUTS.producer,
      cladeId: s.form === 'whorl' ? 'clade:flora:conifer' : isBush ? 'clade:flora:shrub' : 'clade:flora:broadleaf',
      parentId: 'clade:phototroph:vascular',
      divergedGyr: s.form === 'whorl' ? 3.25 : 3.55,
      extinctGyr: null,
      minEra: 'forest',
      regionHome: 0,
      dispersal: { seaCross: s.name === 'palm' || s.name === 'mangrove' ? 0.85 : 0.14, mountainCross: 0.35, rangeKm: 1800 },
      needs,
      body: makeBodyFromParams({
        massKg,
        heightM: s.H,
        lengthM: s.H,
        canopyRadiusM: s.R,
        speedMS: 0,
        groupSize: 1,
        lai: s.lai,
        generationYr: isBush ? 6 : Math.max(12, s.H * 1.4),
        ectotherm: true,
      }),
      coat: makeCoat('bark and crown', s.bark.kind, Math.max(2, s.bark.depth * 1000), coatRgb, [
        s.evergreen ? 'evergreen' : 'deciduous',
        s.leaf.shape,
      ]),
      parts: [
        { name: 'trunk', kind: 'stem', quantities: { heightM: quantity(s.H, 'm', 0.2, 120), diameterM: quantity(s.D, 'm', 0.02, 8) }, tags: [s.form] },
        { name: 'canopy', kind: 'foliage', quantities: { radiusM: quantity(s.R, 'm', 0.2, 30), lai: quantity(s.lai, 'm2/m2', 0.2, 12) }, tags: [s.leaf.shape] },
      ],
      ways: {
        locomotion: 'sessile',
        diet: 'sunlight',
        activity: 'day',
        social: 'group',
        shelter: 'root mat',
        seasonal: s.evergreen ? 'evergreen' : 'deciduous',
      },
      causes: [
        `Climate niche centred at ${nT} C and wetness ${s.niche.wet.toFixed(2)}`,
        `Shade tolerance ${shade.toFixed(2)} and leaf area index ${s.lai}`,
      ],
    });
  }

  const herbs: readonly [string, number, number, number, number, number, number, number, boolean][] = [
    ['meadow-grass', 12, 11, 0.52, 0.3, 0.45, 0.35, 3.2, false],
    ['feathergrass', 20, 10, 0.20, 0.14, 0.65, 0.65, 2.0, false],
    ['tundra-sedge', -4, 9, 0.62, 0.3, 0.35, 0.22, 1.8, false],
    ['wood-fern', 11, 8, 0.72, 0.22, 0.04, 0.75, 2.6, false],
    ['feather-moss', 6, 12, 0.75, 0.26, 0.02, 0.06, 1.6, false],
    ['heather', 7, 7, 0.42, 0.2, 0.45, 0.45, 2.1, false],
    ['reed', 13, 10, 0.94, 0.16, 0.40, 1.8, 4.0, true],
    ['desert-agave', 22, 9, 0.11, 0.08, 0.60, 0.85, 1.1, false],
  ];
  for (const [name, T, dT, wet, dw, lightMin, H, lai, shore] of herbs) {
    out.push({
      id: `base:earth:herb:${name}`,
      seed: byName(worldSeed, 'species', `earth:herb:${name}`),
      name,
      origin: 'earth',
      baseDesign: { source: 'earth-flora', originalName: name, diverged: false },
      role: 'producer',
      trophicLevel: 1,
      media: shore ? AT_HOME.shore : AT_HOME.land,
      gut: GUTS.producer,
      cladeId: name.includes('moss') ? 'clade:flora:moss' : name.includes('fern') ? 'clade:flora:fern' : 'clade:flora:herb',
      parentId: 'clade:phototroph:vascular',
      divergedGyr: name.includes('moss') ? 2.9 : 3.4,
      extinctGyr: null,
      minEra: name.includes('moss') ? 'reef' : 'forest',
      regionHome: 0,
      dispersal: { seaCross: 0.28, mountainCross: 0.55, rangeKm: 2400 },
      needs: {
        warmthC: tolerance(T - 2.2 * dT, T - 0.85 * dT, T + 0.85 * dT, T + 2.2 * dT, 'C'),
        coldestMonthC: tolerance(T - 3.6 * dT - 14, T - 1.5 * dT - 6, T + dT, T + 2.5 * dT + 10, 'C'),
        warmestMonthC: tolerance(Math.max(1, T - dT), T + 4, T + 1.8 * dT + 14, T + 3 * dT + 20, 'C'),
        rainMmYr: rainFromWet(T, wet, dw),
        lightShare: tolerance(lightMin, Math.min(0.75, lightMin + 0.18), 1.0, 1.5, 'share'),
        soilShare: tolerance(0.02, 0.12, 1, 1, 'share'),
        saltPpt: shore ? SALT_TOLERANT : FRESH_SALT,
        depthM: shore ? tolerance(-0.8, -0.1, 2, 10, 'm') : LAND_DEPTH,
        gravityMS2: EARTH_GRAVITY,
        pressurePa: EARTH_PRESSURE,
        oxygenShare: EARTH_OXYGEN,
      },
      body: makeBodyFromParams({ massKg: 0.35 * H, heightM: H, lengthM: H, canopyRadiusM: Math.max(0.15, H * 0.6), speedMS: 0, groupSize: 1, lai, generationYr: 1.5, ectotherm: true }),
      coat: makeCoat('leaf blades', 'cuticle', 0.4, [0.13 * leaf[0], 0.28 * leaf[1], 0.08 * leaf[2]], ['herb']),
      parts: [{ name: 'shoot', kind: 'foliage', quantities: { heightM: quantity(H, 'm', 0.02, 4) }, tags: ['ground-layer'] }],
      ways: { locomotion: 'sessile', diet: 'sunlight', activity: 'day', social: 'colony', shelter: 'turf', seasonal: name === 'feather-moss' ? 'evergreen' : 'dormant' },
      causes: [`Ground-layer producer tuned to light >= ${lightMin.toFixed(2)} and wetness ${wet.toFixed(2)}`],
    });
  }
  return out;
}

export function earthFungiBases(worldSeed: number): SpeciesRecord[] {
  const fungiSpecs: readonly [string, number, number, number, number, [number, number, number]][] = [
    ['fly-agaric', 9, 8, 0.58, 0.16, [0.55, 0.12, 0.08]],
    ['belted-bracket', 11, 10, 0.65, 0.12, [0.34, 0.26, 0.19]],
    ['chanterelle', 12, 8, 0.68, 0.09, [0.62, 0.44, 0.09]],
    ['puffball', 14, 11, 0.42, 0.10, [0.58, 0.54, 0.44]],
    ['turkey-tail', 15, 13, 0.62, 0.08, [0.32, 0.24, 0.18]],
  ];
  return fungiSpecs.map(([name, T, dT, wet, H, color]): SpeciesRecord => ({
    id: `base:earth:fungi:${name}`,
    seed: byName(worldSeed, 'species', `earth:fungi:${name}`),
    name,
    origin: 'earth',
    baseDesign: { source: 'earth-fungi', originalName: name, diverged: false },
    role: 'decomposer',
    trophicLevel: 1.5,
    media: AT_HOME.land,
    gut: GUTS.decomposer,
    cladeId: 'clade:decomposer:fungi',
    parentId: 'clade:decomposer:microbe',
    divergedGyr: 3.15,
    extinctGyr: null,
    minEra: 'forest',
    regionHome: 0,
    dispersal: { seaCross: 0.45, mountainCross: 0.65, rangeKm: 3500 },
    needs: {
      warmthC: tolerance(T - 2 * dT, T - 0.8 * dT, T + 0.8 * dT, T + 2 * dT, 'C'),
      coldestMonthC: tolerance(-35, -8, 22, 34, 'C'),
      warmestMonthC: tolerance(4, 12, 32, 44, 'C'),
      rainMmYr: rainFromWet(T, wet, 0.24),
      lightShare: tolerance(0, 0, 0.65, 1.0, 'share'),
      soilShare: tolerance(0.08, 0.25, 1, 1, 'share'),
      saltPpt: FRESH_SALT,
      depthM: LAND_DEPTH,
      gravityMS2: EARTH_GRAVITY,
      pressurePa: EARTH_PRESSURE,
      oxygenShare: EARTH_OXYGEN,
    },
    body: makeBodyFromParams({ massKg: 0.08, heightM: H, lengthM: H, canopyRadiusM: H * 0.9, speedMS: 0, groupSize: 6, lai: 0, generationYr: 1, ectotherm: true }),
    coat: makeCoat('fruiting cap', 'chitin-cap', 3, color, ['fungi', 'spore']),
    parts: [
      { name: 'mycelium', kind: 'network', quantities: { reachM: quantity(1.8, 'm', 0.2, 20) }, tags: ['decomposer'] },
      { name: 'cap', kind: 'fruiting', quantities: { widthM: quantity(H, 'm', 0.02, 0.6) }, tags: ['spores'] },
    ],
    ways: { locomotion: 'sessile', diet: 'dead wood and litter', activity: 'always', social: 'colony', shelter: 'shade and humus', seasonal: 'dormant' },
    causes: ['Breaks down cellulose and lignin in shaded damp soils'],
  }));
}

export function earthSeaBases(worldSeed: number, starTempK: number): SpeciesRecord[] {
  const leaf = leafFor(starTempK);
  const out: SpeciesRecord[] = [
    {
      id: 'base:earth:sea:kelp',
      seed: byName(worldSeed, 'species', 'earth:sea:kelp'),
      name: 'giant kelp',
      origin: 'earth',
      baseDesign: { source: 'earth-reef', originalName: 'giant kelp', diverged: false },
      role: 'producer',
      trophicLevel: 1,
      media: AT_HOME.sea,
      gut: GUTS.producer,
      cladeId: 'clade:sea:algae',
      parentId: 'clade:phototroph:mat',
      divergedGyr: 2.0,
      extinctGyr: null,
      minEra: 'reef',
      regionHome: 0,
      dispersal: { seaCross: 0.85, mountainCross: 0, rangeKm: 9000 },
      needs: {
        warmthC: tolerance(-1, 5, 19, 25, 'C'),
        coldestMonthC: tolerance(-2, 2, 16, 22, 'C'),
        warmestMonthC: tolerance(2, 8, 22, 28, 'C'),
        rainMmYr: tolerance(0, 0, 12000, 12000, 'mm/yr'),
        lightShare: tolerance(0.02, 0.12, 1.0, 1.5, 'share'),
        soilShare: tolerance(0, 0, 1, 1, 'share'),
        saltPpt: MARINE_SALT,
        depthM: tolerance(-45, -25, -2, -0.5, 'm'),
        gravityMS2: EARTH_GRAVITY,
        pressurePa: EARTH_PRESSURE,
        oxygenShare: EARTH_OXYGEN,
      },
      body: makeBodyFromParams({ massKg: 18, heightM: 14, lengthM: 14, canopyRadiusM: 1.5, speedMS: 0, groupSize: 1, lai: 5.5, generationYr: 2, ectotherm: true }),
      coat: makeCoat('fronds', 'algal-blade', 1.5, [0.16 * leaf[0], 0.21 * leaf[1], 0.06 * leaf[2]], ['marine', 'buoyant']),
      parts: [{ name: 'holdfast', kind: 'anchor', quantities: { radiusM: quantity(0.4, 'm', 0.05, 2) }, tags: ['benthic'] }],
      ways: { locomotion: 'sessile', diet: 'sunlight', activity: 'day', social: 'colony', shelter: 'reef shelf', seasonal: 'evergreen' },
      causes: ['Cold-temperate underwater forest forming shade and shelter for swimmers'],
    },
    {
      id: 'base:earth:sea:phytoplankton',
      seed: byName(worldSeed, 'species', 'earth:sea:phytoplankton'),
      name: 'open-sea plankton',
      origin: 'earth',
      baseDesign: { source: 'earth-reef', originalName: 'open-sea plankton', diverged: false },
      role: 'producer',
      trophicLevel: 1,
      media: AT_HOME.sea,
      gut: GUTS.producer,
      cladeId: 'clade:sea:plankton',
      parentId: 'clade:phototroph:mat',
      divergedGyr: 1.5,
      extinctGyr: null,
      minEra: 'slime',
      regionHome: 0,
      dispersal: { seaCross: 1, mountainCross: 0, rangeKm: 20_000 },
      needs: {
        warmthC: tolerance(-3.5, 1, 32, 42, 'C'),
        coldestMonthC: tolerance(-4, -2, 30, 40, 'C'),
        warmestMonthC: tolerance(-2.5, 3, 35, 45, 'C'),
        rainMmYr: tolerance(0, 0, 12000, 12000, 'mm/yr'),
        lightShare: tolerance(0.005, 0.06, 1.0, 1.5, 'share'),
        soilShare: tolerance(0, 0, 1, 1, 'share'),
        saltPpt: tolerance(5, 25, 42, 55, 'g/kg'),
        depthM: tolerance(-120, -40, -0.1, 0, 'm'),
        gravityMS2: EARTH_GRAVITY,
        pressurePa: EARTH_PRESSURE,
        oxygenShare: LOW_OXYGEN,
      },
      body: makeBodyFromParams({ massKg: 1e-5, heightM: 0.002, lengthM: 0.002, canopyRadiusM: 0.005, speedMS: 0, groupSize: 2000, lai: 1.2, generationYr: 0.01, ectotherm: true }),
      coat: makeCoat('cell wall', 'silica-shell', 0.05, [0.10 * leaf[0], 0.24 * leaf[1], 0.09 * leaf[2]], ['pelagic']),
      parts: [{ name: 'plastid', kind: 'cell', quantities: { sizeUm: quantity(25, 'um', 2, 200) }, tags: ['photosynthetic'] }],
      ways: { locomotion: 'drift', diet: 'sunlight', activity: 'day', social: 'colony', shelter: 'open water', seasonal: 'active' },
      causes: ['Primary producer base of open-ocean food webs'],
    },
    {
      id: 'base:earth:sea:stony-coral',
      seed: byName(worldSeed, 'species', 'earth:sea:stony-coral'),
      name: 'table coral',
      origin: 'earth',
      baseDesign: { source: 'earth-reef', originalName: 'table coral', diverged: false },
      role: 'producer',
      trophicLevel: 1,
      media: AT_HOME.sea,
      gut: GUTS.producer,
      cladeId: 'clade:sea:coral',
      parentId: 'clade:sea:plankton',
      divergedGyr: 2.2,
      extinctGyr: null,
      minEra: 'reef',
      regionHome: 0,
      dispersal: { seaCross: 0.7, mountainCross: 0, rangeKm: 6000 },
      needs: {
        warmthC: tolerance(17, 22, 29, 34, 'C'),
        coldestMonthC: tolerance(15, 20, 27, 32, 'C'),
        warmestMonthC: tolerance(20, 24, 31, 36, 'C'),
        rainMmYr: tolerance(0, 0, 12000, 12000, 'mm/yr'),
        lightShare: tolerance(0.05, 0.2, 1.0, 1.5, 'share'),
        soilShare: tolerance(0, 0, 1, 1, 'share'),
        saltPpt: MARINE_SALT,
        depthM: tolerance(-55, -25, -1, -0.3, 'm'),
        gravityMS2: EARTH_GRAVITY,
        pressurePa: EARTH_PRESSURE,
        oxygenShare: EARTH_OXYGEN,
      },
      body: makeBodyFromParams({ massKg: 45, heightM: 0.9, lengthM: 1.8, canopyRadiusM: 1.1, speedMS: 0, groupSize: 1, lai: 2.8, generationYr: 8, ectotherm: true }),
      coat: makeCoat('calcite reef', 'skeleton', 18, [0.45, 0.34, 0.24], ['reef-builder', 'calcifier']),
      parts: [{ name: 'colony plate', kind: 'reef', quantities: { radiusM: quantity(1.1, 'm', 0.1, 6) }, tags: ['shelter', 'benthic'] }],
      ways: { locomotion: 'sessile', diet: 'symbiotic algae and drift', activity: 'always', social: 'colony', shelter: 'reef wall', seasonal: 'evergreen' },
      causes: ['Warm clear shallow seas allow limestone reef-building colonies'],
    },
  ];

  const drifters: readonly [id: string, name: string, massKg: number, lengthM: number, role: 'eater' | 'hunter'][] = [['copepod', 'drifting copepod', 3e-6, 0.002, 'eater'], ['krill', 'swarming krill', 1e-3, 0.05, 'eater'], ['arrow-worm', 'arrow worm', 1e-4, 0.03, 'hunter']];
  for (const [id, name, massKg, lengthM, role] of drifters) {
    const seed = byName(worldSeed, 'species', `earth:sea:${id}`);
    out.push({
      id: `base:earth:sea:${id}`, seed, name, origin: 'earth', baseDesign: { source: 'earth-reef', originalName: name, diverged: false }, role, trophicLevel: role === 'eater' ? 2 : 3, media: AT_HOME.sea, gut: GUTS[role],
      cladeId: 'clade:motile:sea', parentId: 'clade:luca', divergedGyr: 2.2, extinctGyr: null, minEra: 'reef', regionHome: 0, dispersal: { seaCross: 1, mountainCross: 0, rangeKm: 20_000 },
      needs: {
        warmthC: tolerance(-3, 0, 30, 38, 'C'), coldestMonthC: tolerance(-4, -2, 29, 36, 'C'), warmestMonthC: tolerance(-2, 2, 32, 40, 'C'), rainMmYr: tolerance(0, 0, 12000, 12000, 'mm/yr'), lightShare: tolerance(0, 0, 1.5, 2, 'share'),
        soilShare: tolerance(0, 0, 1, 1, 'share'), saltPpt: tolerance(5, 20, 45, 60, 'g/kg'), depthM: tolerance(-1000, -300, -1, 0, 'm'), gravityMS2: EARTH_GRAVITY, pressurePa: EARTH_PRESSURE, oxygenShare: tolerance(0.005, 0.04, 0.35, 0.5, 'share'),
      },
      body: makeBodyFromParams({ massKg, heightM: lengthM * 0.3, lengthM, canopyRadiusM: lengthM / 2, speedMS: 0.3 * lengthM ** 0.4, groupSize: 2000, lai: 0, generationYr: 0.1, ectotherm: true }),
      coat: makeCoat('clear shell', 'chitin', 0.05, [0.5, 0.45, 0.4], ['ectotherm', 'drifting']), parts: [{ name: 'combs', kind: 'feeding', quantities: { gapeM: quantity(lengthM * 0.1, 'm', 1e-5, 0.1) }, tags: ['sifting'] }],
      ways: { locomotion: 'row', diet: role === 'eater' ? 'plankton' : 'copepods', activity: 'night', social: 'school', shelter: 'open water', seasonal: 'active' }, causes: ['Turns drifting algae into food for swimmers'],
    });
  }
  const plankton = out.find(b => b.id === 'base:earth:sea:phytoplankton')!;
  out.push({
    ...plankton, id: 'base:earth:pond:algae', seed: byName(worldSeed, 'species', 'earth:pond:algae'), name: 'pond algae',
    baseDesign: { ...plankton.baseDesign, originalName: 'pond algae' }, needs: { ...plankton.needs, warmthC: tolerance(-8, 4, 32, 42, 'C'), coldestMonthC: tolerance(-40, -10, 30, 40, 'C'), saltPpt: FRESH_SALT },
    ways: { ...plankton.ways, shelter: 'still water' }, causes: ['Grows in the light of ponds and slow rivers'],
  });
  const selectedFish = Object.values(FISH).slice(0, 8);
  for (const f of selectedFish) {
    const isHunter = f.size >= 0.45;
    const massKg = Math.max(0.005, 18 * f.size ** 3);
    const deepLo = -Math.max(f.niche.deep[1] * 2.5, 40);
    const deepHi = -Math.max(0.3, f.niche.deep[0] * 0.5);
    out.push({
      id: `base:earth:reef:${f.name}`,
      seed: byName(worldSeed, 'species', `earth:reef:${f.name}`),
      name: `${f.name} fish`,
      byTheFloor: true,
      latin: f.latin,
      origin: 'earth',
      baseDesign: { source: 'earth-reef', originalName: f.name, diverged: false },
      role: isHunter ? 'hunter' : 'eater',
      trophicLevel: isHunter ? 3 : 2,
      media: AT_HOME.sea,
      gut: GUTS[isHunter ? 'hunter' : 'eater'],
      cladeId: isHunter ? 'clade:sea:hunter' : 'clade:sea:swimmer',
      parentId: 'clade:motile:sea',
      divergedGyr: 2.4,
      extinctGyr: null,
      minEra: 'reef',
      regionHome: 0,
      dispersal: { seaCross: 0.78, mountainCross: 0, rangeKm: 5000 },
      needs: {
        warmthC: tolerance(12, 18, 30, 36, 'C'),
        coldestMonthC: tolerance(8, 15, 28, 34, 'C'),
        warmestMonthC: tolerance(16, 22, 32, 38, 'C'),
        rainMmYr: tolerance(0, 0, 12000, 12000, 'mm/yr'),
        lightShare: tolerance(0.005, 0.05, 1.0, 1.5, 'share'),
        soilShare: tolerance(0, 0, 1, 1, 'share'),
        saltPpt: MARINE_SALT,
        depthM: tolerance(deepLo, -f.niche.deep[1], -f.niche.deep[0], deepHi, 'm'),
        gravityMS2: EARTH_GRAVITY,
        pressurePa: EARTH_PRESSURE,
        oxygenShare: EARTH_OXYGEN,
      },
      body: makeBodyFromParams({
        massKg,
        heightM: f.size * f.high,
        lengthM: f.size,
        canopyRadiusM: f.size * 0.5,
        speedMS: Math.min(12, 2.2 * f.size ** 0.45),
        groupSize: Math.max(1, f.school),
        lai: 0,
        generationYr: Math.max(0.5, 2.5 * massKg ** 0.25),
        ectotherm: true,
      }),
      coat: makeCoat('scales', 'scale', 0.8, [0.35, 0.45, 0.52], ['marine', 'mirror']),
      parts: [
        { name: 'tail fin', kind: 'fin', quantities: { spanM: quantity(f.size * f.tail[1], 'm', 0.01, 4) }, tags: ['wave-drive'] },
        { name: 'pectoral fins', kind: 'fin', quantities: { spanM: quantity(f.size * f.pec, 'm', 0.01, 3) }, tags: ['steering'] },
      ],
      ways: {
        locomotion: 'wave swim',
        diet: isHunter ? 'small fish' : 'reef algae and plankton',
        activity: 'day',
        social: f.school > 4 ? 'school' : f.school === 2 ? 'pair' : 'solitary',
        shelter: 'reef and kelp',
        seasonal: 'active',
      },
      causes: [`Depth range ${f.niche.deep[0]}-${f.niche.deep[1]} m with schooling size ${f.school}`],
    });
  }

  out.push(
    {
      id: 'base:earth:sea:herring',
      seed: byName(worldSeed, 'species', 'earth:sea:herring'),
      name: 'silver herring',
      origin: 'earth',
      baseDesign: { source: 'earth-reef', originalName: 'herring', diverged: false },
      role: 'eater',
      trophicLevel: 2,
      media: AT_HOME.sea,
      gut: GUTS.eater,
      cladeId: 'clade:sea:swimmer',
      parentId: 'clade:motile:sea',
      divergedGyr: 2.3,
      extinctGyr: null,
      minEra: 'reef',
      regionHome: 0,
      dispersal: { seaCross: 0.95, mountainCross: 0, rangeKm: 12000 },
      needs: {
        warmthC: tolerance(-2, 3, 20, 28, 'C'),
        coldestMonthC: tolerance(-3, 0, 18, 25, 'C'),
        warmestMonthC: tolerance(1, 6, 24, 30, 'C'),
        rainMmYr: tolerance(0, 0, 12000, 12000, 'mm/yr'),
        lightShare: tolerance(0.001, 0.04, 1.0, 1.5, 'share'),
        soilShare: tolerance(0, 0, 1, 1, 'share'),
        saltPpt: MARINE_SALT,
        depthM: tolerance(-260, -120, -1, 0, 'm'),
        gravityMS2: EARTH_GRAVITY,
        pressurePa: EARTH_PRESSURE,
        oxygenShare: EARTH_OXYGEN,
      },
      body: makeBodyFromParams({ massKg: 0.18, heightM: 0.06, lengthM: 0.28, canopyRadiusM: 0.14, speedMS: 1.6, groupSize: 220, lai: 0, generationYr: 2, ectotherm: true }),
      coat: makeCoat('silver scales', 'mirror-scale', 0.6, [0.58, 0.62, 0.68], ['countershaded', 'schooling']),
      parts: [{ name: 'forked tail', kind: 'fin', quantities: { spanM: quantity(0.09, 'm', 0.02, 0.5) }, tags: ['cruiser'] }],
      ways: { locomotion: 'wave swim', diet: 'plankton', activity: 'day', social: 'school', shelter: 'open school', seasonal: 'migratory' },
      causes: ['Filter-feeding schooling swimmer converting open-sea plankton into prey biomass'],
    },
    {
      id: 'base:earth:sea:shark',
      seed: byName(worldSeed, 'species', 'earth:sea:shark'),
      name: 'pelagic shark',
      origin: 'earth',
      baseDesign: { source: 'earth-reef', originalName: 'pelagic shark', diverged: false },
      role: 'hunter',
      trophicLevel: 3,
      media: AT_HOME.sea,
      gut: GUTS.hunter,
      cladeId: 'clade:sea:hunter',
      parentId: 'clade:motile:sea',
      divergedGyr: 2.5,
      extinctGyr: null,
      minEra: 'reef',
      regionHome: 0,
      dispersal: { seaCross: 0.98, mountainCross: 0, rangeKm: 15000 },
      needs: {
        warmthC: tolerance(-1, 5, 28, 36, 'C'),
        coldestMonthC: tolerance(-2, 2, 26, 33, 'C'),
        warmestMonthC: tolerance(2, 8, 31, 38, 'C'),
        rainMmYr: tolerance(0, 0, 12000, 12000, 'mm/yr'),
        lightShare: tolerance(0, 0.01, 1.0, 1.5, 'share'),
        soilShare: tolerance(0, 0, 1, 1, 'share'),
        saltPpt: MARINE_SALT,
        depthM: tolerance(-1200, -300, -2, -0.5, 'm'),
        gravityMS2: EARTH_GRAVITY,
        pressurePa: EARTH_PRESSURE,
        oxygenShare: EARTH_OXYGEN,
      },
      body: makeBodyFromParams({ massKg: 140, heightM: 0.6, lengthM: 2.6, canopyRadiusM: 1.3, speedMS: 6.5, groupSize: 1, lai: 0, generationYr: 10, ectotherm: true }),
      coat: makeCoat('denticles', 'dermal-scale', 3.5, [0.22, 0.25, 0.29], ['hydrodynamic', 'hunter']),
      parts: [{ name: 'caudal fin', kind: 'fin', quantities: { spanM: quantity(0.75, 'm', 0.2, 2.5) }, tags: ['pursuit'] }],
      ways: { locomotion: 'wave swim', diet: 'swimmers', activity: 'always', social: 'solitary', shelter: 'open water', seasonal: 'migratory' },
      causes: ['Streamlined open-water predator hunting schooling swimmers'],
    },
  );
  return out;
}

export function earthLandFaunaBases(worldSeed: number, gravityMS2: number): SpeciesRecord[] {
  const gEarth = Math.max(0.2, gravityMS2 / 9.81);
  interface FaunaSeed {
    name: string;
    source: BaseSource;
    role: Role;
    home?: keyof typeof AT_HOME;
    clade: string;
    era: LifeStage;
    massKg: number;
    heightM: number;
    lengthM: number;
    group: number;
    tMid: number;
    tSpan: number;
    rainLo: number;
    rainHi: number;
    seaCross: number;
    mountainCross: number;
    coat: [string, string, number, [number, number, number]];
    diet: string;
    social: SpeciesWays['social'];
    ectotherm: boolean;
    divergedGyr: number;
    extinctGyr?: number;
  }

  const specs: readonly FaunaSeed[] = [
    { name: 'ground beetle', home: 'soil', source: 'earth-small', role: 'eater', clade: 'clade:fauna:arthropod', era: 'forest', massKg: 0.003, heightM: 0.015, lengthM: 0.03, group: 12, tMid: 14, tSpan: 18, rainLo: 80, rainHi: 5500, seaCross: 0.22, mountainCross: 0.45, coat: ['chitin', 'shell', 0.4, [0.14, 0.12, 0.09]], diet: 'shoots and seeds', social: 'group', ectotherm: true, divergedGyr: 3.3 },
    { name: 'meadow hopper', source: 'earth-small', role: 'eater', clade: 'clade:fauna:arthropod', era: 'forest', massKg: 0.004, heightM: 0.025, lengthM: 0.05, group: 40, tMid: 18, tSpan: 16, rainLo: 140, rainHi: 4200, seaCross: 0.28, mountainCross: 0.5, coat: ['chitin', 'shell', 0.3, [0.24, 0.31, 0.14]], diet: 'grass and leaves', social: 'herd', ectotherm: true, divergedGyr: 3.35 },
    { name: 'hunting spider', home: 'boughs', source: 'earth-small', role: 'hunter', clade: 'clade:fauna:arachnid', era: 'forest', massKg: 0.006, heightM: 0.02, lengthM: 0.04, group: 1, tMid: 15, tSpan: 18, rainLo: 80, rainHi: 5500, seaCross: 0.24, mountainCross: 0.45, coat: ['bristled chitin', 'shell', 0.3, [0.21, 0.17, 0.12]], diet: 'insects', social: 'solitary', ectotherm: true, divergedGyr: 3.3 },
    { name: 'sun lizard', home: 'den', source: 'earth-fauna', role: 'hunter', clade: 'clade:fauna:reptile', era: 'forest', massKg: 0.18, heightM: 0.08, lengthM: 0.35, group: 1, tMid: 22, tSpan: 12, rainLo: 50, rainHi: 3800, seaCross: 0.10, mountainCross: 0.22, coat: ['scales', 'scale', 1.2, [0.30, 0.28, 0.19]], diet: 'insects and small prey', social: 'solitary', ectotherm: true, divergedGyr: 3.45 },
    { name: 'marsh frog', home: 'pond', source: 'earth-fauna', role: 'hunter', clade: 'clade:fauna:amphibian', era: 'forest', massKg: 0.06, heightM: 0.05, lengthM: 0.10, group: 4, tMid: 15, tSpan: 11, rainLo: 600, rainHi: 6500, seaCross: 0.04, mountainCross: 0.18, coat: ['damp skin', 'skin', 0.8, [0.18, 0.27, 0.13]], diet: 'insects', social: 'group', ectotherm: true, divergedGyr: 3.35 },
    { name: 'steppe horse', source: 'earth-fauna', role: 'eater', clade: 'clade:fauna:grazer', era: 'complex', massKg: 380, heightM: 1.55, lengthM: 2.3, group: 14, tMid: 11, tSpan: 15, rainLo: 180, rainHi: 2200, seaCross: 0.04, mountainCross: 0.28, coat: ['short hair', 'fur', 6, [0.32, 0.23, 0.15]], diet: 'grass and herbs', social: 'herd', ectotherm: false, divergedGyr: 3.8 },
    { name: 'forest tapir', source: 'earth-fauna', role: 'eater', clade: 'clade:fauna:browser', era: 'complex', massKg: 210, heightM: 1.05, lengthM: 2.0, group: 2, tMid: 21, tSpan: 11, rainLo: 950, rainHi: 6500, seaCross: 0.05, mountainCross: 0.20, coat: ['bristled hide', 'hide', 8, [0.16, 0.14, 0.13]], diet: 'leaves and shoots', social: 'pair', ectotherm: false, divergedGyr: 3.78 },
    { name: 'tundra hare', home: 'den', source: 'earth-fauna', role: 'eater', clade: 'clade:fauna:small-grazer', era: 'complex', massKg: 3.2, heightM: 0.34, lengthM: 0.56, group: 3, tMid: -3, tSpan: 14, rainLo: 120, rainHi: 2600, seaCross: 0.06, mountainCross: 0.52, coat: ['dense fur', 'fur', 18, [0.62, 0.60, 0.57]], diet: 'sedge, moss, and twigs', social: 'group', ectotherm: false, divergedGyr: 3.82 },
    { name: 'pack wolf', source: 'earth-fauna', role: 'hunter', clade: 'clade:fauna:carnivore', era: 'complex', massKg: 42, heightM: 0.82, lengthM: 1.45, group: 6, tMid: 6, tSpan: 19, rainLo: 150, rainHi: 3200, seaCross: 0.06, mountainCross: 0.45, coat: ['guard fur', 'fur', 16, [0.34, 0.31, 0.27]], diet: 'grazers and hares', social: 'group', ectotherm: false, divergedGyr: 3.85 },
    { name: 'stalking cat', home: 'boughs', source: 'earth-fauna', role: 'hunter', clade: 'clade:fauna:carnivore', era: 'complex', massKg: 75, heightM: 0.88, lengthM: 1.75, group: 1, tMid: 21, tSpan: 13, rainLo: 220, rainHi: 6200, seaCross: 0.05, mountainCross: 0.35, coat: ['spotted coat', 'fur', 7, [0.46, 0.34, 0.18]], diet: 'browsers and grazers', social: 'solitary', ectotherm: false, divergedGyr: 3.86 },
  ];

  const out: SpeciesRecord[] = specs.map((sp): SpeciesRecord => {
    const legR = LAWS.leg(sp.massKg, gEarth, sp.heightM * 0.6, 4);
    const speedMS = LAWS.walk(Math.max(0.02, sp.heightM * 0.7), gEarth, sp.role === 'hunter' ? 0.8 : 0.45).v;
    return {
      id: `base:earth:fauna:${sp.name.replaceAll(' ', '-')}`,
      seed: byName(worldSeed, 'species', `earth:fauna:${sp.name}`),
      name: sp.name,
      origin: 'earth',
      baseDesign: { source: sp.source, originalName: sp.name, diverged: false },
      role: sp.role,
      trophicLevel: sp.role === 'hunter' ? 3 : 2,
      media: AT_HOME[sp.home ?? 'land'],
      gut: sp.name === 'ground beetle' ? { plants: 0.5, flesh: 0.1, dead: 0.4 } : GUTS[sp.role],
      cladeId: sp.clade,
      parentId: 'clade:motile:land',
      divergedGyr: sp.divergedGyr,
      extinctGyr: sp.extinctGyr ?? null,
      minEra: sp.era,
      regionHome: 0,
      dispersal: { seaCross: sp.seaCross, mountainCross: sp.mountainCross, rangeKm: Math.round(400 + 60 * Math.sqrt(sp.massKg)) },
      needs: {
        warmthC: tolerance(sp.tMid - sp.tSpan * 1.4, sp.tMid - sp.tSpan * 0.6, sp.tMid + sp.tSpan * 0.6, sp.tMid + sp.tSpan * 1.4, 'C'),
        coldestMonthC: tolerance(sp.tMid - sp.tSpan * 2.2 - 12, sp.tMid - sp.tSpan - 4, sp.tMid + sp.tSpan, sp.tMid + sp.tSpan * 1.6 + 8, 'C'),
        warmestMonthC: tolerance(sp.tMid - sp.tSpan * 0.4, sp.tMid + 2, sp.tMid + sp.tSpan + 14, sp.tMid + sp.tSpan * 1.8 + 18, 'C'),
        rainMmYr: tolerance(sp.rainLo * 0.5, sp.rainLo, sp.rainHi, sp.rainHi * 1.5, 'mm/yr'),
        lightShare: tolerance(0, 0.05, 1.0, 1.5, 'share'),
        soilShare: tolerance(0.02, 0.1, 1, 1, 'share'),
        saltPpt: FRESH_SALT,
        depthM: LAND_DEPTH,
        gravityMS2: EARTH_GRAVITY,
        pressurePa: EARTH_PRESSURE,
        oxygenShare: EARTH_OXYGEN,
      },
      body: makeBodyFromParams({
        massKg: sp.massKg,
        heightM: sp.heightM,
        lengthM: sp.lengthM,
        canopyRadiusM: sp.lengthM * 0.5,
        speedMS,
        groupSize: sp.group,
        lai: 0,
        generationYr: Math.max(0.25, 1.8 * sp.massKg ** 0.25),
        ectotherm: sp.ectotherm,
      }),
      coat: makeCoat(sp.coat[0], sp.coat[1], sp.coat[2], sp.coat[3], [sp.role, sp.ectotherm ? 'ectotherm' : 'endotherm']),
      parts: [
        { name: 'legs', kind: 'limbs', quantities: { radiusM: quantity(legR, 'm', 0.001, 0.8), lengthM: quantity(sp.heightM * 0.65, 'm', 0.005, 4) }, tags: ['walking'] },
        { name: 'mouth', kind: 'feeding', quantities: { gapeM: quantity(Math.max(0.005, sp.lengthM * 0.12), 'm', 0.001, 1.2) }, tags: [sp.diet] },
      ],
      ways: {
        locomotion: 'legged walk',
        diet: sp.diet,
        activity: sp.role === 'hunter' ? 'twilight' : 'day',
        social: sp.social,
        shelter: sp.massKg < 10 ? 'burrow and cover' : 'open cover',
        seasonal: sp.ectotherm ? 'dormant' : 'active',
      },
      causes: [
        `Leg radius ${(legR * 1000).toFixed(1)} mm scaled to ${sp.massKg} kg under ${gravityMS2.toFixed(1)} m/s2`,
        `Coat ${sp.coat[0]} matched to ${sp.tMid} C mean climate`,
      ],
    };
  });

  for (const k of OLD_AGE_KINDS) {
    if (k.what !== 'dinosaur' || !k.kg || !k.hip) continue;
    const isHunter = k.id === 'tyrannosaurus' || k.id === 'microraptor';
    const speedMS = LAWS.walk(k.hip, gEarth, isHunter ? 0.55 : 0.28).v;
    out.push({
      id: `base:earth:old:${k.id}`,
      seed: byName(worldSeed, 'species', `earth:old:${k.id}`),
      name: k.id,
      origin: 'earth',
      baseDesign: { source: 'earth-fauna', originalName: k.id, diverged: false },
      role: isHunter ? 'hunter' : 'eater',
      trophicLevel: isHunter ? 3 : 2,
      media: AT_HOME.land,
      gut: GUTS[isHunter ? 'hunter' : 'eater'],
      cladeId: 'clade:fauna:dinosaur',
      parentId: 'clade:fauna:reptile',
      // source: Earth ~4.54 Gyr minus Ma/1000
      divergedGyr: Math.max(3.5, 4.54 - k.from / 1000),
      extinctGyr: 4.54 - k.to / 1000,
      minEra: 'forest',
      regionHome: 0,
      dispersal: { seaCross: 0.05, mountainCross: 0.25, rangeKm: 2200 },
      needs: {
        warmthC: tolerance(8, 16, 29, 38, 'C'),
        coldestMonthC: tolerance(0, 8, 25, 34, 'C'),
        warmestMonthC: tolerance(14, 22, 36, 44, 'C'),
        rainMmYr: tolerance(250, 600, 3400, 6000, 'mm/yr'),
        lightShare: tolerance(0.05, 0.2, 1.0, 1.5, 'share'),
        soilShare: tolerance(0.05, 0.2, 1, 1, 'share'),
        saltPpt: FRESH_SALT,
        depthM: LAND_DEPTH,
        gravityMS2: EARTH_GRAVITY,
        pressurePa: EARTH_PRESSURE,
        oxygenShare: tolerance(0.14, 0.19, 0.30, 0.38, 'share'),
      },
      body: makeBodyFromParams({
        massKg: k.kg,
        heightM: k.hip * 1.45,
        lengthM: k.hip * 3.1,
        canopyRadiusM: k.hip * 1.4,
        speedMS,
        groupSize: isHunter ? 1 : 6,
        lai: 0,
        generationYr: Math.max(2, 1.5 * k.kg ** 0.25),
        ectotherm: false,
      }),
      coat: makeCoat('scaled hide', 'scale', 8, [0.27, 0.25, 0.19], ['mesozoic']),
      parts: [{ name: 'hind legs', kind: 'limbs', quantities: { hipM: quantity(k.hip, 'm', 0.1, 6), footM: quantity(k.foot ?? 0.3, 'm', 0.02, 2) }, tags: ['striding'] }],
      ways: { locomotion: 'bipedal or columnar walk', diet: isHunter ? 'large herbivores' : 'ferns and conifers', activity: 'day', social: isHunter ? 'solitary' : 'herd', shelter: 'open plain', seasonal: 'active' },
      causes: [`Mesozoic age record (${k.from}-${k.to} Ma) from makers/flora/growth/clock.ts`],
    });
  }

  return out;
}

export function imaginedBases(worldSeed: number, gravityMS2: number, pressurePa: number, starTempK: number): SpeciesRecord[] {
  const out: SpeciesRecord[] = [];
  const leaf = leafFor(starTempK);
  const gEarth = Math.max(0.15, gravityMS2 / 9.81);
  const airBar = Math.max(0.05, pressurePa / 101325);

  for (const landName of Object.keys(NEEDS) as LandName[]) {
    const n: AlienNeeds = NEEDS[landName];
    const isFungi = landName === 'fungus';
    const isShore = Boolean(n.shore);
    const seed = byName(worldSeed, 'species', `alien:wild:${landName}`);
    const heightM = Math.max(0.4, (isFungi ? 14 : 9) * Math.pow(1 / gEarth, 0.45) * (0.7 + 0.6 * draw(seed, 'alien.h')));
    out.push({
      id: `base:imagined:wild:${landName}`,
      seed,
      name: `${landName} ${isFungi ? 'tower-fungus' : 'crown'}`,
      origin: 'imagined',
      baseDesign: { source: 'alien-wild', originalName: landName, diverged: false },
      role: isFungi ? 'decomposer' : 'producer',
      trophicLevel: isFungi ? 1.5 : 1,
      media: isShore ? AT_HOME.shore : AT_HOME.land,
      gut: GUTS[isFungi ? 'decomposer' : 'producer'],
      cladeId: `clade:imagined:${landName}`,
      parentId: 'clade:luca',
      divergedGyr: 2.8,
      extinctGyr: null,
      minEra: 'forest',
      regionHome: 0,
      dispersal: { seaCross: isShore ? 0.65 : 0.12, mountainCross: 0.25, rangeKm: 1600 },
      needs: {
        warmthC: tolerance(n.T[0], n.T[1], n.T[2], n.T[3], 'C'),
        coldestMonthC: tolerance(n.T[0] - 25, n.T[1] - 12, n.T[2] + 8, n.T[3] + 15, 'C'),
        warmestMonthC: tolerance(n.T[0], n.T[1] + 2, n.T[2] + 16, n.T[3] + 28, 'C'),
        rainMmYr: rainFromWet(0.5 * (n.T[1] + n.T[2]), 0.5 * (n.wet[1] + n.wet[2]), Math.max(0.12, 0.5 * (n.wet[2] - n.wet[1]))),
        lightShare: tolerance(0, 0.04, 1.0, 1.5, 'share'),
        soilShare: tolerance(0.01, 0.1, 1, 1, 'share'),
        saltPpt: landName === 'salina' ? tolerance(10, 28, 60, 120, 'g/kg') : isShore ? SALT_TOLERANT : FRESH_SALT,
        depthM: n.shore ? tolerance(n.shore[0] - 1, n.shore[1], n.shore[2], n.shore[3], 'm') : LAND_DEPTH,
        gravityMS2: tolerance(n.pull[0] * 9.81, n.pull[1] * 9.81, n.pull[2] * 9.81, n.pull[3] * 9.81, 'm/s2'),
        pressurePa: tolerance(n.air[0] * 101325, n.air[1] * 101325, n.air[2] * 101325, n.air[3] * 101325, 'Pa'),
        oxygenShare: LOW_OXYGEN,
      },
      body: makeBodyFromParams({
        massKg: Math.max(2, 120 * heightM ** 1.7),
        heightM,
        lengthM: heightM,
        canopyRadiusM: Math.max(0.5, heightM * 0.42),
        speedMS: 0,
        groupSize: 1,
        lai: isFungi ? 0.5 : 4.2,
        generationYr: 12,
        ectotherm: true,
      }),
      coat: makeCoat(`${landName} skin`, isFungi ? 'fungal-hide' : 'leaf-wall', 4, [n.soil[0] * 0.6 + 0.1 * leaf[0], n.soil[1] * 0.6 + 0.18 * leaf[1], n.soil[2] * 0.6 + 0.08 * leaf[2]], [landName, 'imagined']),
      parts: [{ name: 'frame', kind: isFungi ? 'stipe' : 'wall-stem', quantities: { heightM: quantity(heightM, 'm', 0.2, 100) }, tags: [landName] }],
      ways: { locomotion: 'sessile', diet: isFungi ? 'dead wood' : 'starlight', activity: 'day', social: 'group', shelter: 'root network', seasonal: 'evergreen' },
      causes: [n.why],
    });
  }

  for (const idea of IDEAS) {
    if (!idea.kept) continue;
    const isHunter = idea.role.includes('hunter');
    const isAir = idea.role.includes('flier');
    const worldNeed = NEEDS[idea.world];
    const seed = byName(worldSeed, 'species', `alien:plan:${idea.name}`);
    const trunkLen = idea.plan.axes[0]?.pieces.reduce((acc, p) => acc + p[0], 0) ?? 1.2;
    const massKg = Math.max(0.5, 42 * trunkLen ** 2.6 * (isAir ? 0.25 : 1));
    const speedMS = isAir ? LAWS.glide(massKg, gEarth, airBar) : LAWS.walk(Math.max(0.2, trunkLen * 0.6), gEarth, isHunter ? 0.7 : 0.4).v;
    out.push({
      id: `base:imagined:plan:${idea.name}`,
      seed,
      name: idea.name,
      origin: 'imagined',
      baseDesign: { source: 'alien-plan', originalName: idea.name, diverged: false },
      role: isHunter ? 'hunter' : 'eater',
      trophicLevel: isHunter ? 3 : 2,
      media: isAir ? AT_HOME.air : AT_HOME.land,
      gut: GUTS[isHunter ? 'hunter' : 'eater'],
      cladeId: `clade:imagined:${idea.world}-fauna`,
      parentId: 'clade:motile:land',
      divergedGyr: 3.4,
      extinctGyr: null,
      minEra: 'complex',
      regionHome: 0,
      dispersal: { seaCross: isAir ? 0.75 : 0.08, mountainCross: isAir ? 0.85 : 0.3, rangeKm: isAir ? 5000 : 1200 },
      needs: {
        warmthC: tolerance(worldNeed.T[0], worldNeed.T[1], worldNeed.T[2], worldNeed.T[3], 'C'),
        coldestMonthC: tolerance(worldNeed.T[0] - 25, worldNeed.T[1] - 12, worldNeed.T[2] + 8, worldNeed.T[3] + 15, 'C'),
        warmestMonthC: tolerance(worldNeed.T[0], worldNeed.T[1] + 2, worldNeed.T[2] + 16, worldNeed.T[3] + 28, 'C'),
        rainMmYr: tolerance(20, 120, 4500, 9000, 'mm/yr'),
        lightShare: tolerance(0, 0.02, 1.0, 1.5, 'share'),
        soilShare: tolerance(0, 0.05, 1, 1, 'share'),
        saltPpt: FRESH_SALT,
        depthM: LAND_DEPTH,
        gravityMS2: tolerance(worldNeed.pull[0] * 9.81, worldNeed.pull[1] * 9.81, worldNeed.pull[2] * 9.81, worldNeed.pull[3] * 9.81, 'm/s2'),
        pressurePa: tolerance(worldNeed.air[0] * 101325, worldNeed.air[1] * 101325, worldNeed.air[2] * 101325, worldNeed.air[3] * 101325, 'Pa'),
        oxygenShare: tolerance(0.04, 0.12, 0.35, 0.5, 'share'),
      },
      body: makeBodyFromParams({
        massKg,
        heightM: Math.max(0.25, trunkLen * 0.85),
        lengthM: Math.max(0.35, trunkLen * 1.3),
        canopyRadiusM: trunkLen * 0.7,
        speedMS,
        groupSize: isHunter ? 1 : isAir ? 14 : 5,
        lai: 0,
        generationYr: Math.max(1, 2 * massKg ** 0.25),
        ectotherm: false,
      }),
      coat: makeCoat(`${idea.name} hide`, 'plan-skin', 5, [0.28, 0.24, 0.20], [idea.world, idea.role]),
      parts: idea.plan.axes.slice(0, 4).map(ax => ({
        name: ax.id,
        kind: ax.does,
        quantities: { lengthM: quantity(ax.pieces.reduce((a, p) => a + p[0], 0), 'm', 0.02, 40) },
        tags: [ax.does],
      })),
      ways: {
        locomotion: isAir ? 'moored glide' : 'plan gait',
        diet: idea.role,
        activity: idea.world === 'vesper' ? 'twilight' : 'day',
        social: isHunter ? 'solitary' : isAir ? 'group' : 'herd',
        shelter: idea.world,
        seasonal: 'active',
      },
      causes: [idea.line, idea.why],
    });
  }

  return out;
}

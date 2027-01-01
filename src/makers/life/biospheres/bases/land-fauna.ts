import { byName } from '../../../../core/random/chain';
import { LAWS } from '../../alien/genomes/genome';
import { KINDS as OLD_AGE_KINDS } from '../../flora/growth/clock';
import { GUTS, quantity, tolerance, type BaseSource, type LifeStage, type Role, type SpeciesRecord, type SpeciesWays } from '../record';
import {
  AT_HOME,
  EARTH_GRAVITY,
  EARTH_OXYGEN,
  EARTH_PRESSURE,
  FRESH_SALT,
  LAND_DEPTH,
  makeBodyFromParams,
  makeCoat,
} from './common';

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
  legs?: number;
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

const LAND_FAUNA_SPECS: readonly FaunaSeed[] = [
  {
    name: 'ground beetle', home: 'soil', source: 'earth-small', role: 'eater', clade: 'clade:fauna:arthropod', era: 'forest',
    massKg: 0.003, heightM: 0.015, lengthM: 0.03, legs: 6, group: 12, tMid: 14, tSpan: 18, rainLo: 80, rainHi: 5500,
    seaCross: 0.22, mountainCross: 0.45, coat: ['chitin', 'shell', 0.4, [0.14, 0.12, 0.09]],
    diet: 'shoots and seeds', social: 'group', ectotherm: true, divergedGyr: 3.3,
  },
  {
    name: 'meadow hopper', source: 'earth-small', role: 'eater', clade: 'clade:fauna:arthropod', era: 'forest',
    massKg: 0.004, heightM: 0.025, lengthM: 0.05, legs: 6, group: 40, tMid: 18, tSpan: 16, rainLo: 140, rainHi: 4200,
    seaCross: 0.28, mountainCross: 0.5, coat: ['chitin', 'shell', 0.3, [0.24, 0.31, 0.14]],
    diet: 'grass and leaves', social: 'herd', ectotherm: true, divergedGyr: 3.35,
  },
  {
    name: 'hunting spider', home: 'boughs', source: 'earth-small', role: 'hunter', clade: 'clade:fauna:arachnid', era: 'forest',
    massKg: 0.006, heightM: 0.02, lengthM: 0.04, legs: 8, group: 1, tMid: 15, tSpan: 18, rainLo: 80, rainHi: 5500,
    seaCross: 0.24, mountainCross: 0.45, coat: ['bristled chitin', 'shell', 0.3, [0.21, 0.17, 0.12]],
    diet: 'insects', social: 'solitary', ectotherm: true, divergedGyr: 3.3,
  },
  {
    name: 'sun lizard', home: 'den', source: 'earth-fauna', role: 'hunter', clade: 'clade:fauna:reptile', era: 'forest',
    massKg: 0.18, heightM: 0.08, lengthM: 0.35, group: 1, tMid: 22, tSpan: 12, rainLo: 50, rainHi: 3800,
    seaCross: 0.10, mountainCross: 0.22, coat: ['scales', 'scale', 1.2, [0.30, 0.28, 0.19]],
    diet: 'insects and small prey', social: 'solitary', ectotherm: true, divergedGyr: 3.45,
  },
  {
    name: 'marsh frog', home: 'pond', source: 'earth-fauna', role: 'hunter', clade: 'clade:fauna:amphibian', era: 'forest',
    massKg: 0.06, heightM: 0.05, lengthM: 0.10, group: 4, tMid: 15, tSpan: 11, rainLo: 600, rainHi: 6500,
    seaCross: 0.04, mountainCross: 0.18, coat: ['damp skin', 'skin', 0.8, [0.18, 0.27, 0.13]],
    diet: 'insects', social: 'group', ectotherm: true, divergedGyr: 3.35,
  },
  {
    name: 'steppe horse', source: 'earth-fauna', role: 'eater', clade: 'clade:fauna:grazer', era: 'complex',
    massKg: 380, heightM: 1.55, lengthM: 2.3, group: 14, tMid: 11, tSpan: 15, rainLo: 180, rainHi: 2200,
    seaCross: 0.04, mountainCross: 0.28, coat: ['short hair', 'fur', 6, [0.32, 0.23, 0.15]],
    diet: 'grass and herbs', social: 'herd', ectotherm: false, divergedGyr: 3.8,
  },
  {
    name: 'forest tapir', source: 'earth-fauna', role: 'eater', clade: 'clade:fauna:browser', era: 'complex',
    massKg: 210, heightM: 1.05, lengthM: 2.0, group: 2, tMid: 21, tSpan: 11, rainLo: 950, rainHi: 6500,
    seaCross: 0.05, mountainCross: 0.20, coat: ['bristled hide', 'hide', 8, [0.16, 0.14, 0.13]],
    diet: 'leaves and shoots', social: 'pair', ectotherm: false, divergedGyr: 3.78,
  },
  {
    name: 'tundra hare', home: 'den', source: 'earth-fauna', role: 'eater', clade: 'clade:fauna:small-grazer', era: 'complex',
    massKg: 3.2, heightM: 0.34, lengthM: 0.56, group: 3, tMid: -3, tSpan: 14, rainLo: 120, rainHi: 2600,
    seaCross: 0.06, mountainCross: 0.52, coat: ['dense fur', 'fur', 18, [0.62, 0.60, 0.57]],
    diet: 'sedge, moss, and twigs', social: 'group', ectotherm: false, divergedGyr: 3.82,
  },
  {
    name: 'pack wolf', source: 'earth-fauna', role: 'hunter', clade: 'clade:fauna:carnivore', era: 'complex',
    massKg: 42, heightM: 0.82, lengthM: 1.45, group: 6, tMid: 6, tSpan: 19, rainLo: 150, rainHi: 3200,
    seaCross: 0.06, mountainCross: 0.45, coat: ['guard fur', 'fur', 16, [0.34, 0.31, 0.27]],
    diet: 'grazers and hares', social: 'group', ectotherm: false, divergedGyr: 3.85,
  },
  {
    name: 'stalking cat', home: 'boughs', source: 'earth-fauna', role: 'hunter', clade: 'clade:fauna:carnivore', era: 'complex',
    massKg: 75, heightM: 0.88, lengthM: 1.75, group: 1, tMid: 21, tSpan: 13, rainLo: 220, rainHi: 6200,
    seaCross: 0.05, mountainCross: 0.35, coat: ['spotted coat', 'fur', 7, [0.46, 0.34, 0.18]],
    diet: 'browsers and grazers', social: 'solitary', ectotherm: false, divergedGyr: 3.86,
  },
];

export function earthLandFaunaBases(worldSeed: number, gravityMS2: number): SpeciesRecord[] {
  const gEarth = Math.max(0.2, gravityMS2 / 9.81);

  const out: SpeciesRecord[] = LAND_FAUNA_SPECS.map((sp): SpeciesRecord => {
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
        { name: 'legs', kind: 'limbs', quantities: { radiusM: quantity(legR, 'm', 0.001, 0.8), lengthM: quantity(sp.heightM * 0.65, 'm', 0.005, 4), count: quantity(sp.legs ?? 4, 'legs', 0, 12) }, tags: ['walking'] },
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
      ways: {
        locomotion: 'bipedal or columnar walk',
        diet: isHunter ? 'large herbivores' : 'ferns and conifers',
        activity: 'day',
        social: isHunter ? 'solitary' : 'herd',
        shelter: 'open plain',
        seasonal: 'active',
      },
      causes: [`Mesozoic age record (${k.from}-${k.to} Ma) from makers/life/flora/growth/clock.ts`],
    });
  }

  return out;
}

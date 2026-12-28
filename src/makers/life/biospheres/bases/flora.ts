import { byName } from '../../../../core/random/chain';
import { BUSHES, SPECIES } from '../../flora/growth/species';
import { leafFor } from '../../../land/terrain-processes/patterns/biomes';
import { GUTS, quantity, tolerance, type SpeciesNeeds, type SpeciesRecord } from '../record';
import {
  AT_HOME,
  EARTH_GRAVITY,
  EARTH_OXYGEN,
  EARTH_PRESSURE,
  FRESH_SALT,
  LAND_DEPTH,
  SALT_TOLERANT,
  makeBodyFromParams,
  makeCoat,
  rainFromWet,
} from './common';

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
      body: makeBodyFromParams({
        massKg: 0.35 * H, heightM: H, lengthM: H, canopyRadiusM: Math.max(0.15, H * 0.6),
        speedMS: 0, groupSize: 1, lai, generationYr: 1.5, ectotherm: true,
      }),
      coat: makeCoat('leaf blades', 'cuticle', 0.4, [0.13 * leaf[0], 0.28 * leaf[1], 0.08 * leaf[2]], ['herb']),
      parts: [{ name: 'shoot', kind: 'foliage', quantities: { heightM: quantity(H, 'm', 0.02, 4) }, tags: ['ground-layer'] }],
      ways: {
        locomotion: 'sessile',
        diet: 'sunlight',
        activity: 'day',
        social: 'colony',
        shelter: 'turf',
        seasonal: name === 'feather-moss' ? 'evergreen' : 'dormant',
      },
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
    body: makeBodyFromParams({
      massKg: 0.08, heightM: H, lengthM: H, canopyRadiusM: H * 0.9,
      speedMS: 0, groupSize: 6, lai: 0, generationYr: 1, ectotherm: true,
    }),
    coat: makeCoat('fruiting cap', 'chitin-cap', 3, color, ['fungi', 'spore']),
    parts: [
      { name: 'mycelium', kind: 'network', quantities: { reachM: quantity(1.8, 'm', 0.2, 20) }, tags: ['decomposer'] },
      { name: 'cap', kind: 'fruiting', quantities: { widthM: quantity(H, 'm', 0.02, 0.6) }, tags: ['spores'] },
    ],
    ways: { locomotion: 'sessile', diet: 'dead wood and litter', activity: 'always', social: 'colony', shelter: 'shade and humus', seasonal: 'dormant' },
    causes: ['Breaks down cellulose and lignin in shaded damp soils'],
  }));
}

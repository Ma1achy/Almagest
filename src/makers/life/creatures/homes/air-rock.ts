import { childOf } from '../../../../core/random/chain';
import { pow } from '../../../../core/math/det';
import { lith as growLith } from '../../alien/genomes/lith';
import { OTHERS, type OtherId, otherSky } from '../../alien/species/others';
import {
  HOME as DEFAULT_ROCK_WORLD,
  type Rec as RockWorldRec,
  airAt as rockAirAt,
  livesHere as rockLivesHere,
  lush as rockLush,
  pull as rockPull,
  unfit as rockUnfit,
} from '../../alien/rock-world/globe';
import { AIRS } from '../../fauna/aloft/air';
import { niches as aloftNiches } from '../../fauna/aloft/place';
import type { BuilderKind, PartRecord, SpeciesRecord } from '../growth/types';
import { makeBodyMetrics, makeNeeds, qty, tol, type HomePlacementReport, type HomeQuery } from './common';

export function giantsAirHome(query: Extract<HomeQuery, { readonly home: 'giants-air' }>): HomePlacementReport {
  const imaginedLife = query.imaginedLife ?? false;
  if (!imaginedLife) {
    return { home: 'giants-air', enabled: false, reasonIfEmpty: 'imaginedLife is off by default', species: [] };
  }
  const air = query.air ?? AIRS.thick!;
  const foundNiches = aloftNiches(air, { imaginedLife: true });
  if (foundNiches.length === 0) {
    return { home: 'giants-air', enabled: true, reasonIfEmpty: 'no cloud deck satisfies water, heat and food larder limits', species: [] };
  }
  const seed = query.seed ?? 0x414c4f46;
  const species: SpeciesRecord[] = [];
  for (let i = 0; i < foundNiches.length; i++) {
    const n = foundNiches[i]!;
    if (n.way === 'haze') continue;
    const meanSpanM = 0.5 * (n.size[0] + Math.min(n.size[1], n.size[0] * 4));
    const pPa = n.p * 1e5;
    const baseId = n.way === 'great float'
      ? air.star < 4000 ? 'aloft-sablecap' : 'aloft-hollowhill'
      : n.way === 'gas float'
        ? 'aloft-mistcomb'
        : n.way === 'swimmer'
          ? 'aloft-strainling'
          : n.way === 'guest'
            ? 'aloft-reeffan'
            : air.mu > 20 ? 'aloft-stayer' : 'aloft-nightjib';
    const isFloater = n.way === 'great float' || n.way === 'gas float';
    const massKg = isFloater
      ? Math.max(0.8, 0.45 * meanSpanM * meanSpanM)
      : Math.max(0.15, 0.18 * pow(meanSpanM, 2.4));
    const builderKind: BuilderKind | undefined = n.way === 'great float' ? 'float' : undefined;
    const parts: PartRecord[] = [
      { name: isFloater ? 'hydrogen-envelope' : 'fuselage-hull', kind: 'hull', quantities: { spanM: qty(meanSpanM, 'm') }, tags: [n.way] },
      {
        name: n.way === 'flier' ? 'tandem-sails' : 'trailing-comb-skirt',
        kind: n.way === 'flier' ? 'wing' : 'filter',
        quantities: { areaM2: qty(meanSpanM * meanSpanM * 0.35, 'm2') },
        tags: [n.way === 'flier' ? 'fly' : 'drift'],
      },
    ];
    species.push({
      id: `cloud-${n.way.replace(/\s+/g, '-')}-${i}`,
      seed: childOf(seed, 'species', i),
      base: baseId,
      kingdom: n.eats.includes('light') ? 'plant' : 'animal',
      media: { air: 1 },
      trophic: n.eats.includes('light') ? 'autotroph' : n.way === 'flier' ? 'carnivore' : 'filter',
      needs: makeNeeds({
        warmthC: tol(-35, -10, 45, 75, 'C'),
        pressurePa: tol(pPa * 0.35, pPa * 0.7, pPa * 1.4, pPa * 2.4, 'Pa'),
        gravityMS2: tol(1.5, air.g * 0.6, air.g * 1.3, 35, 'm/s2'),
        oxygenShare: tol(0, 0, 0.25, 0.4, 'share'),
        soilShare: tol(0, 0, 0, 0.1, 'share'),
      }),
      body: makeBodyMetrics(massKg, meanSpanM * 0.55, meanSpanM, meanSpanM * 0.5, isFloater ? 0.4 : 6.5, n.way === 'swimmer' ? 18 : 3),
      parts,
      ...(builderKind ? { builderKind } : {}),
      homeKind: 'giants-air',
      playerVisible: true,
      causes: [`aloft/place.ts niche '${n.way}' at ${n.p.toFixed(2)} bar eating ${n.eats}`],
    });
  }
  return { home: 'giants-air', enabled: true, species };
}

export function rockWorldHome(query: Extract<HomeQuery, { readonly home: 'rock-world' }>): HomePlacementReport {
  const imaginedLife = query.imaginedLife ?? query.world?.imaginedLife ?? false;
  const rec: RockWorldRec = { ...(query.world ?? DEFAULT_ROCK_WORLD), imaginedLife };
  if (!imaginedLife) {
    return { home: 'rock-world', enabled: false, reasonIfEmpty: 'imaginedLife is off by default', species: [] };
  }
  const reason = rockUnfit(rec);
  if (!rockLivesHere(rec) || reason !== null) {
    return { home: 'rock-world', enabled: true, reasonIfEmpty: reason ?? 'world failed livesHere rule', species: [] };
  }
  const depthM = query.basinDepthM ?? rec.basin * 0.75;
  const basinAir = rockAirAt(rec, depthM);
  const rho = basinAir.rho;
  const green = rockLush(rho, query.ventShare ?? 0.65);
  if (green < 0.02) {
    return { home: 'rock-world', enabled: true, reasonIfEmpty: 'supercritical CO2 density too low in this basin to dissolve silicones', species: [] };
  }
  const gMS2 = rockPull(rec);
  const species: SpeciesRecord[] = [];
  for (let lineIdx = 0; lineIdx < 3; lineIdx++) {
    const sample = growLith(
      { seed: rec.seed, g: gMS2 / 9.81, air: rho / 1.225, star: rec.teff, T: rec.T - 273.15, wet: rec.water, wind: 0.1, light: 0.001 },
      lineIdx + 1,
      1,
      180,
    );
    species.push({
      id: `clast-${rec.seed}-${lineIdx}`,
      seed: sample.seed,
      base: `lith-${rec.seed}-${lineIdx}`,
      kingdom: 'mineral',
      media: { land: 1 },
      trophic: 'chemotroph',
      needs: makeNeeds({
        warmthC: tol(150, 175, 275, 300, 'C'),
        coldestMonthC: tol(150, 170, 270, 300, 'C'),
        warmestMonthC: tol(150, 180, 285, 300, 'C'),
        rainMmYr: tol(0, 0, 0, 0.5, 'mm/yr'),
        pressurePa: tol(100 * 101325, basinAir.p * 0.7, basinAir.p * 1.4, 9e7, 'Pa'),
        gravityMS2: tol(1.5 * 9.81, gMS2 * 0.85, gMS2 * 1.4, 42, 'm/s2'),
        oxygenShare: tol(0, 0, 0, 1e4 / Math.max(1e5, basinAir.p), 'share'),
      }),
      body: makeBodyMetrics(sample.mass, sample.plan.H, sample.plan.R * 2, sample.plan.R, 0.004, 1),
      parts: [
        { name: 'silicate-hub', kind: 'hub', quantities: { radiusM: qty(sample.plan.R, 'm') }, tags: ['mineral'] },
        { name: 'radial-blocks', kind: 'leg', quantities: { count: qty(sample.plan.limbs.length, '1') }, tags: ['radial'] },
      ],
      homeKind: 'rock-world',
      playerVisible: false,
      causes: [`rock-world livesHere() at CO2 density ${rho.toFixed(0)} kg/m^3, lush=${green.toFixed(2)}`],
    });
  }
  return { home: 'rock-world', enabled: true, species };
}

export function otherChemistryHome(query: Extract<HomeQuery, { readonly home: 'other-chemistry' }>): HomePlacementReport {
  const imaginedLife = query.imaginedLife ?? false;
  if (!imaginedLife) {
    return { home: 'other-chemistry', enabled: false, reasonIfEmpty: 'imaginedLife is off by default', species: [] };
  }
  const seed = query.seed ?? 0x4f544852;
  const requestedPlaces: readonly (OtherId | 'sky-rope')[] = query.place ? [query.place] : [...OTHERS, 'sky-rope'];
  const species: SpeciesRecord[] = requestedPlaces.map((place, idx) => {
    if (place === 'sky-rope') {
      return {
        id: 'chem-sky-rope',
        seed: childOf(seed, 'species', idx),
        base: 'aloft-glimnet',
        kingdom: 'plant',
        media: { air: 1 },
        trophic: 'chemotroph',
        needs: makeNeeds({
          warmthC: tol(-55, -25, 15, 35, 'C'),
          pressurePa: tol(500, 2000, 25000, 80000, 'Pa'),
          oxygenShare: tol(0, 0, 0.05, 0.25, 'share'),
          soilShare: tol(0, 0, 0, 0, 'share'),
        }),
        body: makeBodyMetrics(42, 95, 180, 14, 0.2, 1),
        parts: [
          { name: 'upper-buoyant-bulb', kind: 'hull', quantities: { lengthM: qty(24, 'm') }, tags: ['float'] },
          { name: 'ninety-km-tether-strand', kind: 'tether', quantities: { lengthM: qty(160, 'm') }, tags: ['shear-harvest'] },
        ],
        builderKind: 'web',
        homeKind: 'other-chemistry',
        playerVisible: true,
        causes: ['90 km altitude wind-shear tethered sky-rope'],
      };
    }
    const sky = otherSky(place);
    const starK = sky.star[0];
    const isMat = place === 'moor' || place === 'pan' || place === 'slag';
    const tempCByPlace: Record<OtherId, number> = {
      slag: 330,
      brim: 135,
      clang: 42,
      tallow: -179,
      pan: 48,
      moor: 310,
      press: 210,
    };
    const tC = tempCByPlace[place];
    return {
      id: `chem-${place}`,
      seed: childOf(seed, 'species', idx),
      base: isMat ? 'wind-cilia-mat' : place === 'brim' || place === 'clang' ? 'wind-reed-organ' : 'weir',
      kingdom: isMat ? 'plant' : 'animal',
      media: place === 'clang' || place === 'tallow' || place === 'pan' ? { land: 0.5, water: 0.5 } : { land: 1 },
      trophic: 'chemotroph',
      needs: makeNeeds({
        warmthC: tol(tC - 35, tC - 15, tC + 15, tC + 35, 'C'),
        coldestMonthC: tol(tC - 45, tC - 20, tC + 10, tC + 30, 'C'),
        warmestMonthC: tol(tC - 25, tC - 10, tC + 25, tC + 45, 'C'),
        oxygenShare: tol(0, 0, 0.02, 0.12, 'share'),
        lightShare: tol(0, 0.01, 0.8, 1.5, 'share'),
      }),
      body: makeBodyMetrics(isMat ? 28 : 16, isMat ? 0.35 : 1.15, isMat ? 2.6 : 1.6, isMat ? 1.3 : 0.8, isMat ? 0 : 0.65, 3),
      parts: [
        { name: `${place}-body`, kind: isMat ? 'sheet' : 'trunk', quantities: { starTempK: qty(starK, 'K', 0.9, 1.1) }, tags: [place] },
      ],
      ...(isMat ? { builderKind: 'mat' as const } : {}),
      homeKind: 'other-chemistry',
      playerVisible: true,
      causes: [`others.ts '${place}' chemistry under ${starK} K star`],
    };
  });
  return { home: 'other-chemistry', enabled: true, species };
}

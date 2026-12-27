import { formulaElements, mixElementShares } from './elements';
import type { StuffSeed } from './numbers';
import { BEAST_GRID_UM, CRAFT_GRID_UM, METAL_7_GRID_UM, METAL_8_GRID_UM, ROCK_GRID_UM, THREE_GRID_UM, threeBandSent } from './grids';
import { hairLight } from '../hair';
import { LAND_LIGHT, LAND_UM as LAND_GRID_UM } from '../land-light';
import { leafLight } from '../leaves';
import { PAINT_UM, paintIn } from '../paint';

const SRC_GRAINS = 'PRIOR: Mavko, Mukerji & Dvorkin, The Rock Physics Handbook; Deer, Howie & Zussman mineral constants';
const SRC_ROCKS = 'PRIOR: Mavko et al. Rock Physics Handbook & Jaeger, Cook & Zimmerman, Fundamentals of Rock Mechanics';
const SRC_EARTHS = 'PRIOR: soil dynamics small-strain shear speed tables & Embleton, Piercy & Daigle (1983), JASA 74, 1239';
const SRC_SNOW = 'PRIOR: Mellor (1975), review of basic snow mechanics & Warren & Brandt (2008) ice constants';
const SRC_HANDBOOK = 'PRIOR: CRC Handbook of Chemistry and Physics & Ashby Materials Selection in Mechanical Design';
const SRC_LIVING = 'PRIOR: Niklas (1992) Plant Biomechanics & Wainwright et al. Mechanical Design in Organisms';
const SRC_BUILDINGS = 'architecture/matter.ts (cloud/architecture 3b760193d): likely values, not measured';
const SRC_PLANTS = 'living-ground/species.ts (cloud/living-places adea8756b): likely values, not measured';
const SRC_LEAVES = 'core/light/pigment.ts up to 0.75 um; beyond it leaf water absorption from memory';
const SRC_CRAFT = 'space-builders/src/mats.rs (cloud/space-stations 1352827d9): round values from memory';
const SRC_METALS = 'PRIOR: complex index from memory of Johnson & Christy (1974) and Palik handbook tables';
const SRC_CLOSE = 'cloud/ground-close src/kinds.rs in the visible from memory; infrared PRIOR';
const SRC_PAINT = 'cloud/spacecraft src/mats.rs, typed from memory';
const SRC_PRIOR = 'PRIOR: from memory of published handbook ranges';
const SRC_LAND = 'body/land/spectra.ts (cloud/planet-land-2), typed from memory of library spectra';
const SRC_HAIR = 'makers/stuffs/hair.ts: d Eon (2011) hair pigment absorption from memory';
const SRC_BEASTS = 'animals-2/coats/red-deer.coat (cloud/animals-2 540087f4c): visible and wet tissue from memory';
const SRC_MAKERS = 'cloud/ground-close bf3e85e17 (kinds.rs): three-channel maker basis, not measured';
const SRC_RADIO = 'PRIOR: Olhoeft & Strangway (1975) & Ulaby, Moore & Fung radar dielectric tables';

const EL_BASALT = mixElementShares([
  { elements: formulaElements('Ca Al2 Si2 O8'), massShare: 0.28 },
  { elements: formulaElements('Na Al Si3 O8'), massShare: 0.22 },
  { elements: formulaElements('Ca Mg Si2 O6'), massShare: 0.26 },
  { elements: formulaElements('Fe Si O3'), massShare: 0.14 },
  { elements: formulaElements('Fe3 O4'), massShare: 0.10 },
]);
const EL_SANDSTONE = mixElementShares([
  { elements: formulaElements('Si O2'), massShare: 0.84 },
  { elements: formulaElements('K Al Si3 O8'), massShare: 0.08 },
  { elements: formulaElements('K Al3 Si3 O12 H2'), massShare: 0.05 },
  { elements: formulaElements('Fe2 O3'), massShare: 0.03 },
]);
const EL_SHALE = mixElementShares([
  { elements: formulaElements('K Al3 Si3 O12 H2'), massShare: 0.52 },
  { elements: formulaElements('Si O2'), massShare: 0.28 },
  { elements: formulaElements('Mg3 Fe2 Al2 Si3 O18 H8'), massShare: 0.14 },
  { elements: formulaElements('C50 H55 N4 O22'), massShare: 0.06 },
]);
const EL_SOIL = mixElementShares([
  { elements: formulaElements('Si O2'), massShare: 0.48 },
  { elements: formulaElements('K Al3 Si3 O12 H2'), massShare: 0.34 },
  { elements: formulaElements('Fe O2 H'), massShare: 0.08 },
  { elements: formulaElements('C50 H55 N4 O22'), massShare: 0.10 },
]);
const EL_CELLULOSE = formulaElements('C6 H10 O5');
const EL_LEAF = mixElementShares([
  { elements: formulaElements('H2 O'), massShare: 0.72 },
  { elements: EL_CELLULOSE, massShare: 0.26 },
  { elements: formulaElements('C55 H72 Mg N4 O5'), massShare: 0.02 },
]);
const EL_KERATIN = formulaElements('C44 H70 N12 O14 S');
const EL_SODA_GLASS = mixElementShares([
  { elements: formulaElements('Si O2'), massShare: 0.73 },
  { elements: formulaElements('Na2 O'), massShare: 0.14 },
  { elements: formulaElements('Ca O'), massShare: 0.10 },
  { elements: formulaElements('Mg O'), massShare: 0.03 },
]);
const EL_FIRED_CLAY = mixElementShares([
  { elements: formulaElements('Al2 Si2 O7'), massShare: 0.62 },
  { elements: formulaElements('Si O2'), massShare: 0.30 },
  { elements: formulaElements('Fe2 O3'), massShare: 0.08 },
]);
const EL_LIME_MORTAR = mixElementShares([
  { elements: formulaElements('Ca C O3'), massShare: 0.35 },
  { elements: formulaElements('Si O2'), massShare: 0.65 },
]);
const EL_CONCRETE = mixElementShares([
  { elements: formulaElements('Ca3 Si2 O9 H4'), massShare: 0.32 },
  { elements: formulaElements('Si O2'), massShare: 0.68 },
]);
const EL_STEEL = mixElementShares([
  { elements: formulaElements('Fe'), massShare: 0.992 },
  { elements: formulaElements('C'), massShare: 0.008 },
]);
const EL_PAINT_ZINC = mixElementShares([
  { elements: formulaElements('Zn O'), massShare: 0.55 },
  { elements: formulaElements('C10 H16 O4'), massShare: 0.45 },
]);
const EL_PAINT_LEAD = mixElementShares([
  { elements: formulaElements('Pb3 O4'), massShare: 0.65 },
  { elements: formulaElements('C18 H30 O2'), massShare: 0.35 },
]);
const EL_PAINT_ORG = formulaElements('C12 H18 O4');

function landRowSeed(row: { readonly id: string; readonly rock: boolean; readonly sent: readonly number[] }): StuffSeed {
  const inertia = row.rock ? 2200 : 350;
  if (row.id === 'sandstone') {
    return {
      id: row.id, kind: 'rock', bonding: 'oxide-silicate', elements: EL_SANDSTONE, elementsSource: SRC_ROCKS,
      densityKgM3: 2300, grainDensityKgM3: 2650, bodySource: SRC_ROCKS, youngPa: 18e9, poisson: 0.2, lossFactor: 0.02, flowResistancePaSM2: 1e9,
      pullPa: 4e6, pushPa: 55e6, strengthSource: SRC_ROCKS, meltingK: 1870, heatHeldJKgK: 780, inertiaJm2Ks05: inertia, thermalSource: SRC_ROCKS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 7.4, opticsSource: SRC_LAND,
      grainM: 3e-4, hardnessMohs: 6.5, permittivity: 4.8, lossTangent: 0.008, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'shale') {
    return {
      id: row.id, kind: 'rock', bonding: 'oxide-silicate', elements: EL_SHALE, elementsSource: SRC_ROCKS,
      densityKgM3: 2450, grainDensityKgM3: 2680, bodySource: SRC_ROCKS, youngPa: 20e9, poisson: 0.25, lossFactor: 0.02,
      pullPa: 5e6, pushPa: 65e6, strengthSource: SRC_ROCKS, meltingK: 1450, heatHeldJKgK: 820, inertiaJm2Ks05: inertia, thermalSource: SRC_ROCKS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 7.9, opticsSource: SRC_LAND,
      grainM: 4e-6, hardnessMohs: 3.0, permittivity: 5.6, lossTangent: 0.02, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'leaves') {
    return {
      id: row.id, kind: 'plant', bonding: 'organic', elements: EL_LEAF, elementsSource: SRC_LIVING,
      densityKgM3: 800, grainDensityKgM3: 1150, bodySource: SRC_LIVING, youngPa: 2e8, poisson: 0.4, lossFactor: 0.1,
      pullPa: 6e6, pushPa: 4e6, strengthSource: SRC_LIVING, heatHeldJKgK: 2800, inertiaJm2Ks05: inertia, thermalSource: SRC_LIVING,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, opticsSource: SRC_LAND,
      grainM: 5e-5, permittivity: 18, lossTangent: 0.15, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'snow') {
    return {
      id: row.id, kind: 'ice', bonding: 'volatile-ice', formula: 'H2 O', elements: formulaElements('H2 O'), elementsSource: SRC_SNOW,
      densityKgM3: 400, grainDensityKgM3: 917, looseHeap: true, bodySource: SRC_SNOW, youngPa: 2e8, poisson: 0.25, lossFactor: 0.1, flowResistancePaSM2: 3e4,
      bed: { bearingPa: 1e5, pieceM: 5e-3, frozenTogether: true }, pullPa: 8e4, pushPa: 4e5, strengthSource: SRC_SNOW, meltingK: 273.15, boilingK: 373.15, heatHeldJKgK: 2090, inertiaJm2Ks05: inertia, thermalSource: SRC_SNOW,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, opticsSource: SRC_LAND,
      grainM: 1.2e-3, hardnessMohs: 1.5, permittivity: 1.75, lossTangent: 0.0008, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'dry ice') {
    return {
      id: row.id, kind: 'ice', bonding: 'volatile-ice', formula: 'C O2', elements: formulaElements('C O2'), elementsSource: SRC_HANDBOOK,
      densityKgM3: 1200, grainDensityKgM3: 1560, looseHeap: true, bodySource: SRC_HANDBOOK, youngPa: 1e9, poisson: 0.3, lossFactor: 0.05, flowResistancePaSM2: 3e4,
      bed: { bearingPa: 1e5, pieceM: 1e-3, frozenTogether: true }, pullPa: 4e5, pushPa: 2.5e6, strengthSource: SRC_HANDBOOK, meltingK: 216.58, boilingK: 194.7, heatHeldJKgK: 1350, inertiaJm2Ks05: inertia, thermalSource: SRC_HANDBOOK,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, opticsSource: SRC_LAND,
      grainM: 5e-4, hardnessMohs: 2.0, permittivity: 2.1, lossTangent: 0.0005, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'old ice' || row.id === 'ice stain' || row.id === 'first ice stain') {
    return {
      id: row.id, kind: 'ice', bonding: 'volatile-ice', formula: 'H2 O', elements: formulaElements('H2 O'), elementsSource: SRC_SNOW,
      densityKgM3: 880, grainDensityKgM3: 917, bodySource: SRC_SNOW, youngPa: 8e9, poisson: 0.33, lossFactor: 0.015,
      pullPa: 1.2e6, pushPa: 8e6, strengthSource: SRC_SNOW, meltingK: 273.15, boilingK: 373.15, heatHeldJKgK: 2090, inertiaJm2Ks05: inertia, thermalSource: SRC_SNOW,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, opticsSource: SRC_LAND,
      grainM: 3e-3, hardnessMohs: 1.8, permittivity: 3.05, lossTangent: 0.001, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'blue ice') {
    return {
      id: row.id, kind: 'ice', bonding: 'volatile-ice', formula: 'H2 O', elements: formulaElements('H2 O'), elementsSource: SRC_SNOW,
      densityKgM3: 917, grainDensityKgM3: 917, bodySource: SRC_SNOW, youngPa: 9.3e9, poisson: 0.33, lossFactor: 0.01,
      pullPa: 1.8e6, pushPa: 12e6, strengthSource: SRC_SNOW, meltingK: 273.15, boilingK: 373.15, heatHeldJKgK: 2090, inertiaJm2Ks05: inertia, thermalSource: SRC_SNOW,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, opticsSource: SRC_LAND,
      grainM: 8e-3, hardnessMohs: 1.8, permittivity: 3.15, lossTangent: 0.0009, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'gravel') {
    return {
      id: row.id, kind: 'soil', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_EARTHS,
      densityKgM3: 1800, grainDensityKgM3: 2650, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 2.8e8, poisson: 0.25, lossFactor: 0.05, flowResistancePaSM2: 1e4,
      bed: { bearingPa: 2e5, pieceM: 2e-2 }, pullPa: 1e3, pushPa: 6e5, strengthSource: SRC_EARTHS, meltingK: 1550, heatHeldJKgK: 800, heatLedWMK: 0.5, thermalSource: SRC_EARTHS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 8.1, opticsSource: SRC_LAND,
      grainM: 2e-2, hardnessMohs: 6.0, permittivity: 3.8, lossTangent: 0.01, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'dark sand') {
    return {
      id: row.id, kind: 'soil', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_EARTHS,
      densityKgM3: 1600, grainDensityKgM3: 2650, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 9e7, poisson: 0.25, lossFactor: 0.06, flowResistancePaSM2: 2e5,
      bed: { bearingPa: 6e4, pieceM: 9e-4 }, pullPa: 5e2, pushPa: 3e5, strengthSource: SRC_EARTHS, meltingK: 1500, heatHeldJKgK: 800, inertiaJm2Ks05: inertia, thermalSource: SRC_EARTHS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 8.3, opticsSource: SRC_LAND,
      grainM: 3e-4, hardnessMohs: 6.0, permittivity: 3.4, lossTangent: 0.012, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'stained soil' || row.id === 'shade') {
    return {
      id: row.id, kind: row.id === 'shade' ? 'synthetic' : 'soil', bonding: 'oxide-silicate', elements: EL_SOIL, elementsSource: SRC_EARTHS,
      densityKgM3: 1400, grainDensityKgM3: 2650, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 6e7, poisson: 0.3, lossFactor: 0.1, flowResistancePaSM2: 2e5,
      bed: { bearingPa: 1.5e5, pieceM: 4e-3 }, pullPa: 8e3, pushPa: 2e5, strengthSource: SRC_EARTHS, meltingK: 1500, heatHeldJKgK: 920, inertiaJm2Ks05: inertia, thermalSource: SRC_EARTHS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 7.9, opticsSource: SRC_LAND,
      grainM: 8e-5, permittivity: 3.6, lossTangent: 0.025, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'sulphur ash') {
    const elS = mixElementShares([{ elements: formulaElements('S'), massShare: 0.6 }, { elements: formulaElements('S O2'), massShare: 0.4 }]);
    return {
      id: row.id, kind: 'soil', bonding: 'sulphide-halide', elements: elS, elementsSource: SRC_EARTHS,
      densityKgM3: 1300, grainDensityKgM3: 2070, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 3.4e7, poisson: 0.3, lossFactor: 0.12, flowResistancePaSM2: 4e5,
      bed: { bearingPa: 2e4, pieceM: 5e-5 }, pullPa: 2e3, pushPa: 1.5e5, strengthSource: SRC_EARTHS, meltingK: 388, boilingK: 717.8, heatHeldJKgK: 710, inertiaJm2Ks05: inertia, thermalSource: SRC_HANDBOOK,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, opticsSource: SRC_LAND,
      grainM: 5e-5, hardnessMohs: 2.0, permittivity: 2.7, lossTangent: 0.004, radioSource: SRC_RADIO,
    };
  }
  if (!row.rock) {
    return {
      id: row.id, kind: 'soil', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_EARTHS,
      densityKgM3: 1300, grainDensityKgM3: 2650, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 3.4e7, poisson: 0.3, lossFactor: 0.12, flowResistancePaSM2: 4e5,
      bed: { bearingPa: 2e4, pieceM: 5e-5 }, pullPa: 1e3, pushPa: 1.8e5, strengthSource: SRC_EARTHS, meltingK: 1480, heatHeldJKgK: 800, inertiaJm2Ks05: inertia, thermalSource: SRC_EARTHS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 8.3, opticsSource: SRC_LAND,
      grainM: 4.5e-5, hardnessMohs: 6.0, permittivity: 2.8, lossTangent: 0.009, radioSource: SRC_RADIO,
    };
  }
  return {
    id: row.id, kind: 'rock', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_ROCKS,
    densityKgM3: 2900, grainDensityKgM3: 2980, bodySource: SRC_ROCKS, youngPa: 70e9, poisson: 0.25, lossFactor: 0.008,
    pullPa: 11e6, pushPa: 160e6, strengthSource: SRC_ROCKS, meltingK: 1470, boilingK: 3100, heatHeldJKgK: 840, inertiaJm2Ks05: inertia, thermalSource: SRC_ROCKS,
    wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 8.4, opticsSource: SRC_LAND,
    grainM: 1.2e-3, hardnessMohs: 6.0, permittivity: 7.5, lossTangent: 0.014, radioSource: SRC_RADIO,
  };
}

const MAKER_UM = [0.35, ...[...PAINT_UM].reverse(), 5, 8], makerSent = (k: 0 | 1 | 2) => MAKER_UM.map(um => um > 5 ? 0.05 : paintIn(um)[k]);
const LAND_ROWS = Object.entries(LAND_LIGHT).filter(([id]) => id !== 'basalt').map(([id, light]) => ({ id, ...light }));
const OAK_LEAF = leafLight({ chl: 46, car: 11, ant: 1, brown: 0.02 });
const FERN_LEAF = leafLight({ chl: 38, car: 10, ant: 0, brown: 0.01 });
const MOSS_LEAF = leafLight({ chl: 34, car: 11, ant: 0, brown: 0.03 });
const PALE_HAIR = hairLight('pale');
const RED_HAIR = hairLight('red');
const DARK_HAIR = hairLight('dark');

export const BASE_STUFF_SEEDS: readonly StuffSeed[] = [
  {
    id: 'grey', kind: 'synthetic', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_PRIOR,
    densityKgM3: 2900, grainDensityKgM3: 2980, bodySource: SRC_ROCKS, youngPa: 70e9, poisson: 0.25, lossFactor: 0.008,
    pullPa: 10e6, pushPa: 140e6, strengthSource: SRC_ROCKS, meltingK: 1470, heatHeldJKgK: 840, inertiaJm2Ks05: 1000, thermalSource: SRC_PRIOR,
    wavelengthUm: [0.1], sent: [0.2], index: 1.5, opticsSource: 'Made up: one even grey for things without a material yet.',
    permittivity: 6.0, lossTangent: 0.01, radioSource: SRC_RADIO,
  },
  {
    id: 'basalt', kind: 'rock', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_ROCKS,
    densityKgM3: 2900, grainDensityKgM3: 3020, bodySource: SRC_ROCKS, youngPa: 70e9, poisson: 0.25, lossFactor: 0.008,
    pullPa: 11e6, pushPa: 180e6, strengthSource: SRC_ROCKS, meltingK: 1470, boilingK: 3100, heatHeldJKgK: 840, inertiaJm2Ks05: 2000, thermalSource: SRC_ROCKS,
    wavelengthUm: LAND_GRID_UM, sent: LAND_LIGHT.basalt.sent, index: 1.6, christiansenUm: 8.45, opticsSource: SRC_LAND,
    grainM: 1.2e-3, hardnessMohs: 6.0, permittivity: 7.6, lossTangent: 0.015, radioSource: SRC_RADIO,
  },
  {
    id: 'fired clay', kind: 'ceramic', bonding: 'oxide-silicate', elements: EL_FIRED_CLAY, elementsSource: SRC_HANDBOOK,
    densityKgM3: 1900, grainDensityKgM3: 2650, bodySource: SRC_HANDBOOK, youngPa: 15e9, poisson: 0.2, lossFactor: 0.015, flowResistancePaSM2: 2e7,
    pullPa: 2.8e6, pushPa: 28e6, strengthSource: SRC_HANDBOOK, meltingK: 1750, heatHeldJKgK: 840, inertiaJm2Ks05: 1100, thermalSource: SRC_HANDBOOK,
    wavelengthUm: THREE_GRID_UM, sent: threeBandSent(0.265, 0.112, 0.068), index: 1.55, christiansenUm: 7.8, opticsSource: SRC_BUILDINGS,
    grainM: 5e-5, hardnessMohs: 4.5, permittivity: 4.6, lossTangent: 0.018, radioSource: SRC_RADIO,
  },
  {
    id: 'lime mortar', kind: 'ceramic', bonding: 'oxide-silicate', elements: EL_LIME_MORTAR, elementsSource: SRC_HANDBOOK,
    densityKgM3: 1700, grainDensityKgM3: 2660, bodySource: SRC_HANDBOOK, youngPa: 5e9, poisson: 0.2, lossFactor: 0.02, flowResistancePaSM2: 1e7,
    pullPa: 0.4e6, pushPa: 4.5e6, strengthSource: SRC_HANDBOOK, meltingK: 1610, heatHeldJKgK: 880, inertiaJm2Ks05: 1000, thermalSource: SRC_HANDBOOK,
    wavelengthUm: THREE_GRID_UM, sent: threeBandSent(0.31, 0.275, 0.215), index: 1.5, christiansenUm: 6.9, opticsSource: SRC_BUILDINGS,
    grainM: 4e-4, hardnessMohs: 3.0, permittivity: 4.4, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'weathered wood', kind: 'wood', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_LIVING,
    densityKgM3: 430, grainDensityKgM3: 1500, bodySource: SRC_HANDBOOK, youngPa: 7e9, poisson: 0.35, lossFactor: 0.02, flowResistancePaSM2: 3e7,
    pullPa: 45e6, pushPa: 28e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1650, inertiaJm2Ks05: 400, thermalSource: SRC_HANDBOOK,
    wavelengthUm: THREE_GRID_UM, sent: threeBandSent(0.105, 0.075, 0.05), index: 1.5, opticsSource: SRC_BUILDINGS,
    grainM: 4e-4, permittivity: 2.3, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'window glass', kind: 'ceramic', bonding: 'oxide-silicate', elements: EL_SODA_GLASS, elementsSource: SRC_HANDBOOK,
    densityKgM3: 2500, grainDensityKgM3: 2500, bodySource: SRC_HANDBOOK, youngPa: 70e9, poisson: 0.23, lossFactor: 0.0015,
    pullPa: 45e6, pushPa: 700e6, strengthSource: SRC_HANDBOOK, meltingK: 1300, boilingK: 2500, heatHeldJKgK: 840, heatLedWMK: 1, thermalSource: SRC_HANDBOOK,
    wavelengthUm: [0.38, 5, 8], sent: [0.004, 0.004, 0], index: 1.52, christiansenUm: 7.5, opticsSource: 'Index of soda-lime glass. Transparent face reflection.',
    hardnessMohs: 5.5, permittivity: 6.7, lossTangent: 0.004, radioSource: SRC_RADIO,
  },
  {
    id: 'oak leaf', kind: 'plant', bonding: 'organic', elements: EL_LEAF, elementsSource: SRC_LIVING,
    densityKgM3: 800, grainDensityKgM3: 1150, bodySource: SRC_LIVING, youngPa: 2e8, poisson: 0.4, lossFactor: 0.1,
    pullPa: 7e6, pushPa: 4e6, strengthSource: SRC_LIVING, heatHeldJKgK: 2800, inertiaJm2Ks05: 600, thermalSource: SRC_LIVING,
    ...OAK_LEAF, index: 1.42, opticsSource: SRC_LEAVES, grainM: 4e-5, permittivity: 18, lossTangent: 0.15, radioSource: SRC_RADIO,
  },
  {
    id: 'fern leaf', kind: 'plant', bonding: 'organic', elements: EL_LEAF, elementsSource: SRC_LIVING,
    densityKgM3: 800, grainDensityKgM3: 1150, bodySource: SRC_LIVING, youngPa: 2e8, poisson: 0.4, lossFactor: 0.1,
    pullPa: 6e6, pushPa: 3.5e6, strengthSource: SRC_LIVING, heatHeldJKgK: 2800, inertiaJm2Ks05: 600, thermalSource: SRC_LIVING,
    ...FERN_LEAF, index: 1.42, opticsSource: SRC_LEAVES, grainM: 4e-5, permittivity: 18, lossTangent: 0.15, radioSource: SRC_RADIO,
  },
  {
    id: 'oak bark', kind: 'wood', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_LIVING,
    densityKgM3: 500, grainDensityKgM3: 1450, bodySource: SRC_LIVING, youngPa: 5e8, poisson: 0.3, lossFactor: 0.05, flowResistancePaSM2: 3e6,
    pullPa: 8e6, pushPa: 12e6, strengthSource: SRC_LIVING, heatHeldJKgK: 1700, inertiaJm2Ks05: 400, thermalSource: SRC_LIVING,
    wavelengthUm: THREE_GRID_UM, sent: threeBandSent(0.2, 0.175, 0.14), index: 1.5, opticsSource: SRC_PLANTS,
    grainM: 5e-4, permittivity: 2.5, lossTangent: 0.04, radioSource: SRC_RADIO,
  },
  {
    id: 'oak furrow', kind: 'wood', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_LIVING,
    densityKgM3: 500, grainDensityKgM3: 1450, bodySource: SRC_LIVING, youngPa: 5e8, poisson: 0.3, lossFactor: 0.05, flowResistancePaSM2: 3e6,
    pullPa: 8e6, pushPa: 12e6, strengthSource: SRC_LIVING, heatHeldJKgK: 1700, inertiaJm2Ks05: 400, thermalSource: SRC_LIVING,
    wavelengthUm: THREE_GRID_UM, sent: threeBandSent(0.045, 0.036, 0.028), index: 1.5, opticsSource: SRC_PLANTS,
    grainM: 5e-4, permittivity: 2.5, lossTangent: 0.04, radioSource: SRC_RADIO,
  },
  {
    id: 'bark crust', kind: 'wood', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_LIVING,
    densityKgM3: 500, grainDensityKgM3: 1450, bodySource: SRC_LIVING, youngPa: 5e8, poisson: 0.3, lossFactor: 0.05, flowResistancePaSM2: 3e6,
    pullPa: 8e6, pushPa: 12e6, strengthSource: SRC_LIVING, heatHeldJKgK: 1700, inertiaJm2Ks05: 400, thermalSource: SRC_LIVING,
    wavelengthUm: THREE_GRID_UM, sent: threeBandSent(0.25, 0.25, 0.2), index: 1.5, opticsSource: SRC_PLANTS,
    grainM: 5e-4, permittivity: 2.5, lossTangent: 0.04, radioSource: SRC_RADIO,
  },
  {
    id: 'moss', kind: 'plant', bonding: 'organic', elements: EL_LEAF, elementsSource: SRC_LIVING,
    densityKgM3: 50, grainDensityKgM3: 1000, looseHeap: true, bodySource: SRC_LIVING, youngPa: 1e5, poisson: 0.2, lossFactor: 0.4, flowResistancePaSM2: 4e4,
    bed: { bearingPa: 2e4, pieceM: 5e-3 }, pullPa: 5e4, pushPa: 4e4, strengthSource: SRC_LIVING, heatHeldJKgK: 2600, heatLedWMK: 0.1, thermalSource: SRC_LIVING,
    ...MOSS_LEAF, index: 1.42, opticsSource: SRC_LEAVES, grainM: 1e-3, permittivity: 1.8, lossTangent: 0.08, radioSource: SRC_RADIO,
  },
  {
    id: 'glass cloth', kind: 'ceramic', bonding: 'oxide-silicate', formula: 'Si O2', elements: formulaElements('Si O2'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 1300, grainDensityKgM3: 2540, bodySource: SRC_HANDBOOK, youngPa: 1e8, poisson: 0.3, lossFactor: 0.1, flowResistancePaSM2: 5e4,
    pullPa: 220e6, pushPa: 15e6, strengthSource: SRC_HANDBOOK, meltingK: 1980, heatHeldJKgK: 750, inertiaJm2Ks05: 200, thermalSource: SRC_HANDBOOK,
    wavelengthUm: CRAFT_GRID_UM, sent: [0.35, 0.74, 0.78, 0.79, 0.8, 0.72, 0.6, 0.12], index: 1.42, christiansenUm: 7.4, opticsSource: SRC_CRAFT,
    grainM: 9e-6, hardnessMohs: 5.5, permittivity: 3.1, lossTangent: 0.002, radioSource: SRC_RADIO,
  },
  {
    id: 'zinc paint', kind: 'coat', bonding: 'organic', elements: EL_PAINT_ZINC, elementsSource: SRC_HANDBOOK,
    densityKgM3: 1400, grainDensityKgM3: 1450, bodySource: SRC_HANDBOOK, youngPa: 3e9, poisson: 0.35, lossFactor: 0.04,
    pullPa: 18e6, pushPa: 45e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1200, inertiaJm2Ks05: 1000, thermalSource: SRC_HANDBOOK,
    wavelengthUm: CRAFT_GRID_UM, sent: [0.12, 0.76, 0.82, 0.84, 0.85, 0.72, 0.5, 0.09], index: 1.5, opticsSource: SRC_CRAFT,
    permittivity: 4.2, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'oxide coat', kind: 'ceramic', bonding: 'oxide-silicate', formula: 'Al2 O3', elements: formulaElements('Al2 O3'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 3500, grainDensityKgM3: 3950, bodySource: SRC_HANDBOOK, youngPa: 2e11, poisson: 0.22, lossFactor: 0.003,
    pullPa: 240e6, pushPa: 2.1e9, strengthSource: SRC_HANDBOOK, meltingK: 2345, boilingK: 3250, heatHeldJKgK: 780, inertiaJm2Ks05: 3000, thermalSource: SRC_HANDBOOK,
    wavelengthUm: CRAFT_GRID_UM, sent: [0.2, 0.24, 0.24, 0.24, 0.24, 0.3, 0.32, 0.2], index: 1.6, opticsSource: SRC_CRAFT,
    grainM: 2e-6, hardnessMohs: 9.0, permittivity: 9.4, lossTangent: 0.0005, radioSource: SRC_RADIO,
  },
  {
    id: 'solar cell', kind: 'ceramic', bonding: 'metal', formula: 'Si', elements: formulaElements('Si'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 2330, grainDensityKgM3: 2330, bodySource: SRC_HANDBOOK, youngPa: 1.3e11, poisson: 0.22, lossFactor: 0.001,
    pullPa: 165e6, pushPa: 1.1e9, strengthSource: SRC_HANDBOOK, meltingK: 1687, boilingK: 3538, heatHeldJKgK: 705, heatLedWMK: 150, thermalSource: SRC_HANDBOOK,
    wavelengthUm: CRAFT_GRID_UM, sent: [0.03, 0.015, 0.01, 0.01, 0.03, 0.22, 0.22, 0.12], index: 1.5, opticsSource: SRC_CRAFT,
    grainM: 1e-2, hardnessMohs: 6.5, permittivity: 11.7, lossTangent: 0.005, conductivitySM: 1.5, radioSource: SRC_RADIO,
  },
  {
    id: 'amber film', kind: 'polymer', bonding: 'organic', formula: 'C22 H10 N2 O5', elements: formulaElements('C22 H10 N2 O5'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 1420, grainDensityKgM3: 1420, bodySource: SRC_HANDBOOK, youngPa: 2.5e9, poisson: 0.34, lossFactor: 0.03,
    pullPa: 230e6, pushPa: 120e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1090, heatLedWMK: 0.12, thermalSource: SRC_HANDBOOK,
    wavelengthUm: CRAFT_GRID_UM, sent: [0.03, 0.06, 0.22, 0.42, 0.5, 0.5, 0.45, 0.2], index: 1.55, opticsSource: SRC_CRAFT,
    permittivity: 3.4, lossTangent: 0.002, radioSource: SRC_RADIO,
  },
  {
    id: 'carbon', kind: 'ceramic', bonding: 'metal', formula: 'C', elements: formulaElements('C'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 1600, grainDensityKgM3: 2200, bodySource: SRC_HANDBOOK, youngPa: 6e10, poisson: 0.3, lossFactor: 0.005,
    pullPa: 350e6, pushPa: 450e6, strengthSource: SRC_HANDBOOK, meltingK: 3900, boilingK: 4300, heatHeldJKgK: 710, inertiaJm2Ks05: 1000, thermalSource: SRC_HANDBOOK,
    wavelengthUm: CRAFT_GRID_UM, sent: [0.03, 0.03, 0.03, 0.03, 0.04, 0.05, 0.06, 0.06], index: 1.5, opticsSource: SRC_CRAFT,
    grainM: 8e-6, hardnessMohs: 2.5, permittivity: 12, lossTangent: 0.25, conductivitySM: 6e4, radioSource: SRC_RADIO,
  },
  {
    id: 'grey rubber', kind: 'polymer', bonding: 'organic', formula: 'C5 H8', elements: formulaElements('C5 H8'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 1150, grainDensityKgM3: 1150, bodySource: SRC_HANDBOOK, youngPa: 5e6, poisson: 0.49, lossFactor: 0.1,
    pullPa: 18e6, pushPa: 30e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1900, inertiaJm2Ks05: 600, thermalSource: SRC_HANDBOOK,
    wavelengthUm: CRAFT_GRID_UM, sent: [0.06, 0.07, 0.075, 0.08, 0.1, 0.1, 0.1, 0.07], index: 1.5, opticsSource: SRC_CRAFT,
    permittivity: 2.8, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'yellow paint', kind: 'coat', bonding: 'organic', elements: EL_PAINT_ORG, elementsSource: SRC_HANDBOOK,
    densityKgM3: 1400, grainDensityKgM3: 1450, bodySource: SRC_HANDBOOK, youngPa: 3e9, poisson: 0.35, lossFactor: 0.04,
    pullPa: 18e6, pushPa: 45e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1300, inertiaJm2Ks05: 1000, thermalSource: SRC_HANDBOOK,
    wavelengthUm: CRAFT_GRID_UM, sent: [0.04, 0.06, 0.42, 0.62, 0.68, 0.6, 0.4, 0.1], index: 1.5, opticsSource: SRC_CRAFT,
    permittivity: 3.6, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'aluminium', kind: 'metal', bonding: 'metal', formula: 'Al', elements: formulaElements('Al'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 2700, grainDensityKgM3: 2700, bodySource: SRC_HANDBOOK, youngPa: 7e10, poisson: 0.33, lossFactor: 1e-4,
    pullPa: 270e6, pushPa: 270e6, cutPa: 165e6, strengthSource: SRC_HANDBOOK, meltingK: 933.5, boilingK: 2743, heatHeldJKgK: 900, heatLedWMK: 237, thermalSource: SRC_HANDBOOK,
    wavelengthUm: METAL_8_GRID_UM, sent: [0], metal: { n: [0.4, 0.62, 0.96, 1.47, 2.7, 1.4, 2.4, 26], k: [4.4, 5.5, 6.7, 7.8, 8.4, 16, 21, 90] }, index: 1, opticsSource: SRC_METALS,
    grainM: 5e-5, hardnessMohs: 2.75, permittivity: 1, lossTangent: 100, conductivitySM: 3.77e7, radioSource: SRC_HANDBOOK,
  },
  {
    id: 'steel', kind: 'metal', bonding: 'metal', elements: EL_STEEL, elementsSource: SRC_HANDBOOK,
    densityKgM3: 7850, grainDensityKgM3: 7850, bodySource: SRC_HANDBOOK, youngPa: 2e11, poisson: 0.3, lossFactor: 1e-4,
    pullPa: 420e6, pushPa: 420e6, cutPa: 250e6, strengthSource: SRC_HANDBOOK, meltingK: 1720, boilingK: 3134, heatHeldJKgK: 480, heatLedWMK: 45, thermalSource: SRC_HANDBOOK,
    wavelengthUm: METAL_8_GRID_UM, sent: [0], metal: { n: [1.7, 2.3, 2.9, 3, 3.1, 3.6, 4.1, 11], k: [2.7, 2.9, 3.1, 3.4, 4.3, 6.5, 8, 28] }, index: 1, opticsSource: SRC_METALS,
    grainM: 2.5e-5, hardnessMohs: 5.0, permittivity: 1, lossTangent: 100, conductivitySM: 6.2e6, radioSource: SRC_HANDBOOK,
  },
  {
    id: 'gold', kind: 'metal', bonding: 'metal', formula: 'Au', elements: formulaElements('Au'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 19300, grainDensityKgM3: 19300, bodySource: SRC_HANDBOOK, youngPa: 7.8e10, poisson: 0.42, lossFactor: 0.001,
    pullPa: 120e6, pushPa: 130e6, cutPa: 75e6, strengthSource: SRC_HANDBOOK, meltingK: 1337.3, boilingK: 3243, heatHeldJKgK: 129, heatLedWMK: 317, thermalSource: SRC_HANDBOOK,
    wavelengthUm: METAL_8_GRID_UM, sent: [0], metal: { n: [1.7, 1.38, 0.42, 0.17, 0.17, 0.5, 0.9, 12], k: [1.85, 1.92, 2.5, 3.15, 5.4, 11, 15, 69] }, index: 1, opticsSource: SRC_METALS,
    grainM: 4e-5, hardnessMohs: 2.5, permittivity: 1, lossTangent: 100, conductivitySM: 4.52e7, radioSource: SRC_HANDBOOK,
  },
  ...LAND_ROWS.map(landRowSeed),
  {
    id: 'quartz', kind: 'mineral', bonding: 'oxide-silicate', formula: 'Si O2', elements: formulaElements('Si O2'), elementsSource: SRC_GRAINS,
    densityKgM3: 2650, grainDensityKgM3: 2650, bodySource: SRC_GRAINS, youngPa: 95.6e9, poisson: 0.08, lossFactor: 0.001,
    pullPa: 48e6, pushPa: 1.1e9, strengthSource: SRC_GRAINS, meltingK: 1980, boilingK: 3220, heatHeldJKgK: 740, heatLedWMK: 7.7, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.38, 0.42, 0.44, 0.45, 0.47, 0.48, 0.48, 0.46, 0.2], index: 1.54, scatterPerM: 4000, christiansenUm: 7.35, opticsSource: SRC_CLOSE,
    grainM: 1.5e-3, hardnessMohs: 7.0, permittivity: 4.5, lossTangent: 0.0004, radioSource: SRC_RADIO,
  },
  {
    id: 'orthoclase', kind: 'mineral', bonding: 'oxide-silicate', formula: 'K Al Si3 O8', elements: formulaElements('K Al Si3 O8'), elementsSource: SRC_GRAINS,
    densityKgM3: 2560, grainDensityKgM3: 2560, bodySource: SRC_GRAINS, youngPa: 39.7e9, poisson: 0.32, lossFactor: 0.003,
    pullPa: 22e6, pushPa: 260e6, strengthSource: SRC_GRAINS, meltingK: 1420, heatHeldJKgK: 730, inertiaJm2Ks05: 2300, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.30, 0.42, 0.52, 0.60, 0.63, 0.65, 0.66, 0.62, 0.06], index: 1.52, christiansenUm: 7.80, opticsSource: SRC_CLOSE,
    grainM: 3e-3, hardnessMohs: 6.0, permittivity: 5.6, lossTangent: 0.002, radioSource: SRC_RADIO,
  },
  {
    id: 'albite', kind: 'mineral', bonding: 'oxide-silicate', formula: 'Na Al Si3 O8', elements: formulaElements('Na Al Si3 O8'), elementsSource: SRC_GRAINS,
    densityKgM3: 2620, grainDensityKgM3: 2620, bodySource: SRC_GRAINS, youngPa: 69e9, poisson: 0.35, lossFactor: 0.003,
    pullPa: 24e6, pushPa: 280e6, strengthSource: SRC_GRAINS, meltingK: 1390, heatHeldJKgK: 750, inertiaJm2Ks05: 2300, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.50, 0.60, 0.64, 0.65, 0.67, 0.68, 0.68, 0.64, 0.06], index: 1.53, christiansenUm: 7.75, opticsSource: SRC_CLOSE,
    grainM: 2e-3, hardnessMohs: 6.2, permittivity: 6.2, lossTangent: 0.003, radioSource: SRC_RADIO,
  },
  {
    id: 'biotite', kind: 'mineral', bonding: 'oxide-silicate', formula: 'K Mg2 Fe Al Si3 O12 H2', elements: formulaElements('K Mg2 Fe Al Si3 O12 H2'), elementsSource: SRC_GRAINS,
    densityKgM3: 3090, grainDensityKgM3: 3090, bodySource: SRC_GRAINS, youngPa: 33.8e9, poisson: 0.36, lossFactor: 0.005,
    pullPa: 12e6, pushPa: 140e6, strengthSource: SRC_GRAINS, meltingK: 1250, heatHeldJKgK: 770, inertiaJm2Ks05: 1900, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.033, 0.037, 0.044, 0.050, 0.060, 0.08, 0.12, 0.10, 0.07], index: 1.6, christiansenUm: 8.20, opticsSource: SRC_CLOSE,
    grainM: 1.5e-3, hardnessMohs: 2.8, permittivity: 6.4, lossTangent: 0.006, radioSource: SRC_RADIO,
  },
  {
    id: 'calcite', kind: 'mineral', bonding: 'oxide-silicate', formula: 'Ca C O3', elements: formulaElements('Ca C O3'), elementsSource: SRC_GRAINS,
    densityKgM3: 2710, grainDensityKgM3: 2710, bodySource: SRC_GRAINS, youngPa: 84.3e9, poisson: 0.32, lossFactor: 0.002,
    pullPa: 9e6, pushPa: 120e6, strengthSource: SRC_GRAINS, meltingK: 1610, heatHeldJKgK: 820, inertiaJm2Ks05: 2300, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.62, 0.74, 0.80, 0.83, 0.85, 0.85, 0.84, 0.74, 0.05], index: 1.6, scatterPerM: 3000, christiansenUm: 6.3, opticsSource: SRC_CLOSE,
    grainM: 1e-3, hardnessMohs: 3.0, permittivity: 8.2, lossTangent: 0.001, radioSource: SRC_RADIO,
  },
  {
    id: 'illite', kind: 'mineral', bonding: 'oxide-silicate', formula: 'K Al3 Si3 O12 H2', elements: formulaElements('K Al3 Si3 O12 H2'), elementsSource: SRC_GRAINS,
    densityKgM3: 2550, grainDensityKgM3: 2750, bodySource: SRC_GRAINS, youngPa: 24e9, poisson: 0.34, lossFactor: 0.01,
    pullPa: 3e6, pushPa: 35e6, strengthSource: SRC_GRAINS, meltingK: 1450, heatHeldJKgK: 860, inertiaJm2Ks05: 1500, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.16, 0.25, 0.35, 0.40, 0.45, 0.50, 0.52, 0.40, 0.05], index: 1.56, christiansenUm: 7.90, opticsSource: SRC_CLOSE,
    grainM: 2e-6, hardnessMohs: 2.0, permittivity: 5.8, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'goethite', kind: 'mineral', bonding: 'oxide-silicate', formula: 'Fe O2 H', elements: formulaElements('Fe O2 H'), elementsSource: SRC_GRAINS,
    densityKgM3: 4280, grainDensityKgM3: 4280, bodySource: SRC_GRAINS, youngPa: 150e9, poisson: 0.25, lossFactor: 0.005,
    pullPa: 18e6, pushPa: 210e6, strengthSource: SRC_GRAINS, meltingK: 600, heatHeldJKgK: 690, inertiaJm2Ks05: 2000, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.035, 0.055, 0.200, 0.330, 0.36, 0.48, 0.55, 0.50, 0.06], index: 2.2, opticsSource: SRC_CLOSE,
    grainM: 2e-5, hardnessMohs: 5.2, permittivity: 11.5, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'haematite', kind: 'mineral', bonding: 'oxide-silicate', formula: 'Fe2 O3', elements: formulaElements('Fe2 O3'), elementsSource: SRC_GRAINS,
    densityKgM3: 5260, grainDensityKgM3: 5260, bodySource: SRC_GRAINS, youngPa: 217e9, poisson: 0.14, lossFactor: 0.002,
    pullPa: 32e6, pushPa: 420e6, strengthSource: SRC_GRAINS, meltingK: 1840, heatHeldJKgK: 650, inertiaJm2Ks05: 2000, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.028, 0.032, 0.060, 0.215, 0.25, 0.45, 0.55, 0.55, 0.08], index: 2.7, opticsSource: SRC_CLOSE,
    grainM: 5e-5, hardnessMohs: 6.0, permittivity: 18.0, lossTangent: 0.04, radioSource: SRC_RADIO,
  },
  {
    id: 'humus', kind: 'soil', bonding: 'organic', formula: 'C50 H55 N4 O22', elements: formulaElements('C50 H55 N4 O22'), elementsSource: SRC_EARTHS,
    densityKgM3: 500, grainDensityKgM3: 1300, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 5e6, poisson: 0.3, lossFactor: 0.2, flowResistancePaSM2: 5e4,
    bed: { bearingPa: 3e4, pieceM: 3e-3 }, pullPa: 4e3, pushPa: 6e4, strengthSource: SRC_EARTHS, meltingK: 550, heatHeldJKgK: 1920, inertiaJm2Ks05: 700, thermalSource: SRC_EARTHS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.016, 0.021, 0.031, 0.050, 0.11, 0.20, 0.25, 0.22, 0.04], index: 1.5, opticsSource: SRC_CLOSE,
    grainM: 2e-4, hardnessMohs: 1.2, permittivity: 2.8, lossTangent: 0.05, radioSource: SRC_RADIO,
  },
  {
    id: 'flint', kind: 'rock', bonding: 'oxide-silicate', formula: 'Si O2', elements: formulaElements('Si O2'), elementsSource: SRC_GRAINS,
    densityKgM3: 2600, grainDensityKgM3: 2650, bodySource: SRC_GRAINS, youngPa: 75e9, poisson: 0.1, lossFactor: 0.002,
    pullPa: 42e6, pushPa: 650e6, strengthSource: SRC_GRAINS, meltingK: 1950, heatHeldJKgK: 740, inertiaJm2Ks05: 2300, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.07, 0.10, 0.115, 0.125, 0.14, 0.16, 0.17, 0.16, 0.15], index: 1.54, christiansenUm: 7.35, opticsSource: SRC_PRIOR,
    grainM: 5e-6, hardnessMohs: 7.0, permittivity: 4.5, lossTangent: 0.001, radioSource: SRC_RADIO,
  },
  {
    id: 'beach sand', kind: 'soil', bonding: 'oxide-silicate', elements: EL_SANDSTONE, elementsSource: SRC_EARTHS,
    densityKgM3: 1600, grainDensityKgM3: 2650, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 9e7, poisson: 0.25, lossFactor: 0.06, flowResistancePaSM2: 2e5,
    bed: { bearingPa: 6e4, pieceM: 9e-4 }, pullPa: 5e2, pushPa: 3e5, strengthSource: SRC_EARTHS, meltingK: 1900, heatHeldJKgK: 780, inertiaJm2Ks05: 600, thermalSource: SRC_EARTHS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.10, 0.20, 0.29, 0.37, 0.43, 0.48, 0.50, 0.44, 0.05], index: 1.53, christiansenUm: 7.4, opticsSource: SRC_PRIOR,
    grainM: 3.5e-4, hardnessMohs: 6.8, permittivity: 3.0, lossTangent: 0.003, radioSource: SRC_RADIO,
  },
  {
    id: 'fine snow', kind: 'ice', bonding: 'volatile-ice', formula: 'H2 O', elements: formulaElements('H2 O'), elementsSource: SRC_SNOW,
    densityKgM3: 150, grainDensityKgM3: 917, looseHeap: true, bodySource: SRC_SNOW, youngPa: 1e6, poisson: 0.2, lossFactor: 0.3, flowResistancePaSM2: 1e4,
    bed: { bearingPa: 3e3, pieceM: 4e-3, frozenTogether: true }, pullPa: 1.2e4, pushPa: 4e4, strengthSource: SRC_SNOW, meltingK: 273.15, boilingK: 373.15, heatHeldJKgK: 2090, inertiaJm2Ks05: 300, thermalSource: SRC_SNOW,
    wavelengthUm: ROCK_GRID_UM, sent: [0.96, 0.975, 0.97, 0.95, 0.88, 0.60, 0.14, 0.13, 0.01], index: 1.31, scatterPerM: 6000, opticsSource: SRC_PRIOR,
    grainM: 2e-4, hardnessMohs: 1.2, permittivity: 1.28, lossTangent: 0.0004, radioSource: SRC_RADIO,
  },
  {
    id: 'old snow', kind: 'ice', bonding: 'volatile-ice', formula: 'H2 O', elements: formulaElements('H2 O'), elementsSource: SRC_SNOW,
    densityKgM3: 400, grainDensityKgM3: 917, looseHeap: true, bodySource: SRC_SNOW, youngPa: 2e8, poisson: 0.25, lossFactor: 0.1, flowResistancePaSM2: 3e4,
    bed: { bearingPa: 1e5, pieceM: 5e-3, frozenTogether: true }, pullPa: 8e4, pushPa: 4e5, strengthSource: SRC_SNOW, meltingK: 273.15, boilingK: 373.15, heatHeldJKgK: 2090, inertiaJm2Ks05: 600, thermalSource: SRC_SNOW,
    wavelengthUm: ROCK_GRID_UM, sent: [0.90, 0.92, 0.90, 0.85, 0.70, 0.30, 0.04, 0.04, 0.01], index: 1.31, scatterPerM: 1500, opticsSource: SRC_PRIOR,
    grainM: 1.5e-3, hardnessMohs: 1.5, permittivity: 1.75, lossTangent: 0.0008, radioSource: SRC_RADIO,
  },
  {
    id: 'bubbly ice', kind: 'ice', bonding: 'volatile-ice', formula: 'H2 O', elements: formulaElements('H2 O'), elementsSource: SRC_SNOW,
    densityKgM3: 880, grainDensityKgM3: 917, bodySource: SRC_HANDBOOK, youngPa: 8e9, poisson: 0.33, lossFactor: 0.015,
    pullPa: 1.4e6, pushPa: 9e6, strengthSource: SRC_SNOW, meltingK: 273.15, boilingK: 373.15, heatHeldJKgK: 2090, inertiaJm2Ks05: 2000, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.62, 0.66, 0.60, 0.44, 0.22, 0.03, 0.02, 0.01, 0.01], index: 1.31, scatterPerM: 60, opticsSource: SRC_PRIOR,
    grainM: 3e-3, hardnessMohs: 1.8, permittivity: 3.05, lossTangent: 0.0009, radioSource: SRC_RADIO,
  },
  {
    id: 'clear ice', kind: 'ice', bonding: 'volatile-ice', formula: 'H2 O', elements: formulaElements('H2 O'), elementsSource: SRC_SNOW,
    densityKgM3: 917, grainDensityKgM3: 917, bodySource: SRC_HANDBOOK, youngPa: 9.3e9, poisson: 0.33, lossFactor: 0.01,
    pullPa: 2.0e6, pushPa: 12e6, strengthSource: SRC_SNOW, meltingK: 273.15, boilingK: 373.15, heatHeldJKgK: 2090, inertiaJm2Ks05: 2100, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.14, 0.17, 0.11, 0.035, 0.01, 0.005, 0.005, 0.005, 0.01], index: 1.31, scatterPerM: 2, opticsSource: SRC_PRIOR,
    grainM: 8e-3, hardnessMohs: 1.8, permittivity: 3.15, lossTangent: 0.0009, radioSource: SRC_RADIO,
  },
  {
    id: 'burnt clay', kind: 'ceramic', bonding: 'oxide-silicate', elements: EL_FIRED_CLAY, elementsSource: SRC_HANDBOOK,
    densityKgM3: 1900, grainDensityKgM3: 2650, bodySource: SRC_HANDBOOK, youngPa: 15e9, poisson: 0.2, lossFactor: 0.015, flowResistancePaSM2: 2e7,
    pullPa: 2.8e6, pushPa: 28e6, strengthSource: SRC_HANDBOOK, meltingK: 1750, heatHeldJKgK: 840, inertiaJm2Ks05: 1200, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.05, 0.075, 0.125, 0.27, 0.35, 0.40, 0.38, 0.35, 0.07], index: 1.55, christiansenUm: 7.8, opticsSource: SRC_PAINT,
    grainM: 5e-5, hardnessMohs: 4.5, permittivity: 4.6, lossTangent: 0.018, radioSource: SRC_RADIO,
  },
  {
    id: 'hard burnt clay', kind: 'ceramic', bonding: 'oxide-silicate', elements: EL_FIRED_CLAY, elementsSource: SRC_HANDBOOK,
    densityKgM3: 2200, grainDensityKgM3: 2680, bodySource: SRC_HANDBOOK, youngPa: 25e9, poisson: 0.2, lossFactor: 0.01, flowResistancePaSM2: 5e7,
    pullPa: 5.5e6, pushPa: 55e6, strengthSource: SRC_HANDBOOK, meltingK: 1800, heatHeldJKgK: 840, inertiaJm2Ks05: 1500, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.04, 0.055, 0.080, 0.15, 0.20, 0.26, 0.27, 0.25, 0.08], index: 1.6, christiansenUm: 7.8, opticsSource: SRC_PRIOR,
    grainM: 3e-5, hardnessMohs: 5.5, permittivity: 5.2, lossTangent: 0.014, radioSource: SRC_RADIO,
  },
  {
    id: 'clean lime mortar', kind: 'ceramic', bonding: 'oxide-silicate', elements: EL_LIME_MORTAR, elementsSource: SRC_HANDBOOK,
    densityKgM3: 1700, grainDensityKgM3: 2660, bodySource: SRC_HANDBOOK, youngPa: 5e9, poisson: 0.2, lossFactor: 0.02, flowResistancePaSM2: 1e7,
    pullPa: 0.45e6, pushPa: 5e6, strengthSource: SRC_HANDBOOK, meltingK: 1610, heatHeldJKgK: 880, inertiaJm2Ks05: 1100, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.30, 0.42, 0.49, 0.54, 0.58, 0.60, 0.58, 0.48, 0.06], index: 1.55, christiansenUm: 6.9, opticsSource: SRC_PRIOR,
    grainM: 4e-4, hardnessMohs: 3.0, permittivity: 4.4, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'lime plaster', kind: 'ceramic', bonding: 'oxide-silicate', formula: 'Ca C O3', elements: formulaElements('Ca C O3'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 1400, grainDensityKgM3: 2710, bodySource: SRC_HANDBOOK, youngPa: 4e9, poisson: 0.2, lossFactor: 0.02, flowResistancePaSM2: 1e7,
    pullPa: 0.35e6, pushPa: 3.5e6, strengthSource: SRC_HANDBOOK, meltingK: 1610, heatHeldJKgK: 860, inertiaJm2Ks05: 900, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.45, 0.66, 0.74, 0.78, 0.81, 0.80, 0.76, 0.60, 0.06], index: 1.55, christiansenUm: 6.3, opticsSource: SRC_PRIOR,
    grainM: 6e-5, hardnessMohs: 2.8, permittivity: 3.8, lossTangent: 0.018, radioSource: SRC_RADIO,
  },
  {
    id: 'ochre wash', kind: 'coat', bonding: 'oxide-silicate', elements: mixElementShares([{ elements: formulaElements('Ca C O3'), massShare: 0.85 }, { elements: formulaElements('Fe O2 H'), massShare: 0.15 }]), elementsSource: SRC_HANDBOOK,
    densityKgM3: 1400, grainDensityKgM3: 2850, bodySource: SRC_HANDBOOK, youngPa: 4e9, poisson: 0.2, lossFactor: 0.02, flowResistancePaSM2: 1e7,
    pullPa: 0.3e6, pushPa: 3e6, strengthSource: SRC_HANDBOOK, meltingK: 1550, heatHeldJKgK: 850, inertiaJm2Ks05: 900, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.16, 0.27, 0.50, 0.63, 0.64, 0.68, 0.68, 0.55, 0.06], index: 1.55, opticsSource: SRC_PRIOR,
    grainM: 2e-5, hardnessMohs: 2.5, permittivity: 4.0, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'early wood', kind: 'wood', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_HANDBOOK,
    densityKgM3: 450, grainDensityKgM3: 1500, bodySource: SRC_HANDBOOK, youngPa: 10e9, poisson: 0.35, lossFactor: 0.01, flowResistancePaSM2: 5e7,
    pullPa: 75e6, pushPa: 38e6, cutPa: 8e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1700, inertiaJm2Ks05: 400, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.12, 0.27, 0.42, 0.53, 0.66, 0.66, 0.45, 0.30, 0.06], index: 1.53, opticsSource: SRC_PRIOR,
    grainM: 3.5e-4, permittivity: 2.2, lossTangent: 0.025, radioSource: SRC_RADIO,
  },
  {
    id: 'late wood', kind: 'wood', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_HANDBOOK,
    densityKgM3: 750, grainDensityKgM3: 1500, bodySource: SRC_HANDBOOK, youngPa: 15e9, poisson: 0.35, lossFactor: 0.01, flowResistancePaSM2: 1e8,
    pullPa: 105e6, pushPa: 55e6, cutPa: 12e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1700, inertiaJm2Ks05: 600, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.05, 0.12, 0.22, 0.33, 0.50, 0.55, 0.38, 0.25, 0.06], index: 1.53, opticsSource: SRC_PRIOR,
    grainM: 2.5e-4, permittivity: 2.8, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'knot wood', kind: 'wood', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_HANDBOOK,
    densityKgM3: 1000, grainDensityKgM3: 1500, bodySource: SRC_HANDBOOK, youngPa: 8e9, poisson: 0.35, lossFactor: 0.02,
    pullPa: 30e6, pushPa: 65e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1650, inertiaJm2Ks05: 700, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.03, 0.065, 0.12, 0.20, 0.38, 0.48, 0.34, 0.22, 0.06], index: 1.53, opticsSource: SRC_PRIOR,
    grainM: 2e-4, permittivity: 3.1, lossTangent: 0.035, radioSource: SRC_RADIO,
  },
  {
    id: 'grey wood', kind: 'wood', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_HANDBOOK,
    densityKgM3: 430, grainDensityKgM3: 1500, bodySource: SRC_HANDBOOK, youngPa: 7e9, poisson: 0.35, lossFactor: 0.02, flowResistancePaSM2: 3e7,
    pullPa: 42e6, pushPa: 26e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1650, inertiaJm2Ks05: 400, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.13, 0.21, 0.25, 0.28, 0.36, 0.42, 0.34, 0.24, 0.06], index: 1.5, scatterPerM: 15000, opticsSource: SRC_PRIOR,
    grainM: 4e-4, permittivity: 2.2, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'iron', kind: 'metal', bonding: 'metal', formula: 'Fe', elements: formulaElements('Fe'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 7870, grainDensityKgM3: 7870, bodySource: SRC_HANDBOOK, youngPa: 2.05e11, poisson: 0.29, lossFactor: 0.002,
    pullPa: 220e6, pushPa: 240e6, cutPa: 140e6, strengthSource: SRC_HANDBOOK, meltingK: 1811, boilingK: 3134, heatHeldJKgK: 449, heatLedWMK: 72, thermalSource: SRC_HANDBOOK,
    wavelengthUm: METAL_7_GRID_UM, sent: [0], metal: { n: [2.45, 2.90, 2.90, 3.05, 3.2, 3.9, 6.5], k: [2.75, 3.00, 3.20, 3.90, 4.9, 7.6, 32] }, index: 1, opticsSource: SRC_METALS,
    grainM: 4e-5, hardnessMohs: 4.0, permittivity: 1, lossTangent: 100, conductivitySM: 1.0e7, radioSource: SRC_HANDBOOK,
  },
  {
    id: 'copper', kind: 'metal', bonding: 'metal', formula: 'Cu', elements: formulaElements('Cu'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 8960, grainDensityKgM3: 8960, bodySource: SRC_HANDBOOK, youngPa: 1.17e11, poisson: 0.34, lossFactor: 0.002,
    pullPa: 210e6, pushPa: 210e6, cutPa: 130e6, strengthSource: SRC_HANDBOOK, meltingK: 1357.8, boilingK: 2835, heatHeldJKgK: 385, heatLedWMK: 395, thermalSource: SRC_HANDBOOK,
    wavelengthUm: METAL_7_GRID_UM, sent: [0], metal: { n: [1.15, 1.02, 0.21, 0.25, 0.36, 1.0, 13], k: [2.45, 2.59, 3.65, 5.6, 8.3, 15, 69] }, index: 1, opticsSource: SRC_METALS,
    grainM: 4e-5, hardnessMohs: 3.0, permittivity: 1, lossTangent: 100, conductivitySM: 5.96e7, radioSource: SRC_HANDBOOK,
  },
  {
    id: 'mill scale', kind: 'mineral', bonding: 'oxide-silicate', formula: 'Fe3 O4', elements: formulaElements('Fe3 O4'), elementsSource: SRC_GRAINS,
    densityKgM3: 5200, grainDensityKgM3: 5200, bodySource: SRC_GRAINS, youngPa: 2.3e11, poisson: 0.26, lossFactor: 0.003,
    pullPa: 25e6, pushPa: 320e6, strengthSource: SRC_GRAINS, meltingK: 1870, heatHeldJKgK: 670, inertiaJm2Ks05: 3500, thermalSource: SRC_GRAINS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.045, 0.052, 0.056, 0.060, 0.07, 0.10, 0.13, 0.16, 0.25], index: 2.4, opticsSource: SRC_PRIOR,
    grainM: 3e-5, hardnessMohs: 5.8, permittivity: 28, lossTangent: 0.1, conductivitySM: 200, radioSource: SRC_RADIO,
  },
  {
    id: 'rust', kind: 'mineral', bonding: 'oxide-silicate', formula: 'Fe2 O3', elements: formulaElements('Fe2 O3'), elementsSource: SRC_GRAINS,
    densityKgM3: 3500, grainDensityKgM3: 4300, bodySource: SRC_PRIOR, youngPa: 5e10, poisson: 0.25, lossFactor: 0.02,
    pullPa: 3e6, pushPa: 35e6, strengthSource: SRC_PRIOR, meltingK: 1800, heatHeldJKgK: 680, inertiaJm2Ks05: 1500, thermalSource: SRC_PRIOR,
    wavelengthUm: ROCK_GRID_UM, sent: [0.025, 0.036, 0.075, 0.20, 0.30, 0.45, 0.52, 0.50, 0.08], index: 2.0, scatterPerM: 25000, opticsSource: SRC_PRIOR,
    grainM: 1e-5, hardnessMohs: 3.0, permittivity: 10.5, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'copper green', kind: 'mineral', bonding: 'oxide-silicate', formula: 'Cu2 C O5 H2', elements: formulaElements('Cu2 C O5 H2'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 3900, grainDensityKgM3: 4000, bodySource: SRC_PRIOR, youngPa: 6e10, poisson: 0.3, lossFactor: 0.01,
    pullPa: 6e6, pushPa: 65e6, strengthSource: SRC_PRIOR, meltingK: 473, heatHeldJKgK: 720, inertiaJm2Ks05: 1500, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.10, 0.24, 0.33, 0.20, 0.12, 0.20, 0.30, 0.22, 0.08], index: 1.8, scatterPerM: 37500, opticsSource: SRC_PRIOR,
    grainM: 1e-5, hardnessMohs: 3.8, permittivity: 7.2, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'white paint', kind: 'coat', bonding: 'organic', elements: mixElementShares([{ elements: formulaElements('Ti O2'), massShare: 0.45 }, { elements: EL_PAINT_ORG, massShare: 0.55 }]), elementsSource: SRC_HANDBOOK,
    densityKgM3: 1400, grainDensityKgM3: 1450, bodySource: SRC_HANDBOOK, youngPa: 3e9, poisson: 0.35, lossFactor: 0.04,
    pullPa: 18e6, pushPa: 45e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1250, inertiaJm2Ks05: 700, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.12, 0.75, 0.82, 0.84, 0.85, 0.80, 0.72, 0.50, 0.09], index: 1.5, opticsSource: SRC_PAINT,
    permittivity: 4.5, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'grey primer', kind: 'coat', bonding: 'organic', elements: EL_PAINT_ZINC, elementsSource: SRC_HANDBOOK,
    densityKgM3: 1400, grainDensityKgM3: 1450, bodySource: SRC_HANDBOOK, youngPa: 3e9, poisson: 0.35, lossFactor: 0.04,
    pullPa: 18e6, pushPa: 45e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1250, inertiaJm2Ks05: 700, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.12, 0.25, 0.27, 0.27, 0.28, 0.28, 0.27, 0.24, 0.08], index: 1.5, opticsSource: SRC_PRIOR,
    permittivity: 4.1, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'red lead', kind: 'coat', bonding: 'oxide-silicate', elements: EL_PAINT_LEAD, elementsSource: SRC_HANDBOOK,
    densityKgM3: 2400, grainDensityKgM3: 2600, bodySource: SRC_HANDBOOK, youngPa: 3e9, poisson: 0.35, lossFactor: 0.04,
    pullPa: 14e6, pushPa: 38e6, strengthSource: SRC_HANDBOOK, meltingK: 773, heatHeldJKgK: 900, inertiaJm2Ks05: 700, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.03, 0.05, 0.065, 0.26, 0.33, 0.33, 0.30, 0.25, 0.08], index: 1.9, opticsSource: SRC_PAINT,
    permittivity: 5.8, lossTangent: 0.025, radioSource: SRC_RADIO,
  },
  {
    id: 'dirt', kind: 'soil', bonding: 'oxide-silicate', elements: EL_SOIL, elementsSource: SRC_EARTHS,
    densityKgM3: 1400, grainDensityKgM3: 2650, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 6e7, poisson: 0.3, lossFactor: 0.1, flowResistancePaSM2: 2e5,
    bed: { bearingPa: 1.5e5, pieceM: 4e-3 }, pullPa: 5e3, pushPa: 1.8e5, strengthSource: SRC_EARTHS, meltingK: 1500, heatHeldJKgK: 920, inertiaJm2Ks05: 400, thermalSource: SRC_EARTHS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.05, 0.07, 0.09, 0.115, 0.16, 0.21, 0.23, 0.22, 0.05], index: 1.5, scatterPerM: 18750, christiansenUm: 7.9, opticsSource: SRC_PRIOR,
    grainM: 5e-5, permittivity: 3.5, lossTangent: 0.025, radioSource: SRC_RADIO,
  },
  {
    id: 'grey lichen', kind: 'plant', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_LIVING,
    densityKgM3: 600, grainDensityKgM3: 1350, bodySource: SRC_LIVING, youngPa: 1e8, poisson: 0.3, lossFactor: 0.1, flowResistancePaSM2: 1e5,
    pullPa: 1.5e6, pushPa: 3e6, strengthSource: SRC_LIVING, heatHeldJKgK: 2100, inertiaJm2Ks05: 300, thermalSource: SRC_LIVING,
    wavelengthUm: ROCK_GRID_UM, sent: [0.14, 0.21, 0.31, 0.31, 0.45, 0.50, 0.40, 0.28, 0.03], index: 1.5, scatterPerM: 3750, opticsSource: SRC_CLOSE,
    grainM: 3e-4, permittivity: 4.5, lossTangent: 0.06, radioSource: SRC_RADIO,
  },
  {
    id: 'orange lichen', kind: 'plant', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_LIVING,
    densityKgM3: 600, grainDensityKgM3: 1350, bodySource: SRC_LIVING, youngPa: 1e8, poisson: 0.3, lossFactor: 0.1, flowResistancePaSM2: 1e5,
    pullPa: 1.5e6, pushPa: 3e6, strengthSource: SRC_LIVING, heatHeldJKgK: 2100, inertiaJm2Ks05: 300, thermalSource: SRC_LIVING,
    wavelengthUm: ROCK_GRID_UM, sent: [0.03, 0.045, 0.26, 0.48, 0.55, 0.55, 0.42, 0.28, 0.03], index: 1.5, scatterPerM: 3750, opticsSource: SRC_CLOSE,
    grainM: 3e-4, permittivity: 4.5, lossTangent: 0.06, radioSource: SRC_RADIO,
  },
  {
    id: 'moss coat', kind: 'plant', bonding: 'organic', elements: EL_LEAF, elementsSource: SRC_LIVING,
    densityKgM3: 50, grainDensityKgM3: 1000, looseHeap: true, bodySource: SRC_LIVING, youngPa: 1e5, poisson: 0.2, lossFactor: 0.4, flowResistancePaSM2: 4e4,
    bed: { bearingPa: 2e4, pieceM: 5e-3 }, pullPa: 4e4, pushPa: 3e4, strengthSource: SRC_LIVING, heatHeldJKgK: 2600, heatLedWMK: 0.1, thermalSource: SRC_LIVING,
    wavelengthUm: ROCK_GRID_UM, sent: [0.016, 0.022, 0.072, 0.040, 0.35, 0.33, 0.16, 0.07, 0.02], index: 1.45, scatterPerM: 375, opticsSource: SRC_CLOSE,
    grainM: 1e-3, permittivity: 1.8, lossTangent: 0.08, radioSource: SRC_RADIO,
  },
  {
    id: 'leaf tissue', kind: 'plant', bonding: 'organic', elements: EL_LEAF, elementsSource: SRC_LIVING,
    densityKgM3: 800, grainDensityKgM3: 1150, bodySource: SRC_LIVING, youngPa: 2e8, poisson: 0.4, lossFactor: 0.1,
    pullPa: 6e6, pushPa: 4e6, strengthSource: SRC_LIVING, heatHeldJKgK: 2800, inertiaJm2Ks05: 600, thermalSource: SRC_LIVING,
    wavelengthUm: ROCK_GRID_UM, sent: [0.030, 0.034, 0.100, 0.042, 0.46, 0.43, 0.27, 0.11, 0.03], index: 1.45,
    scatterPerM: 12000, lossPerM: [9000, 9000, 2600, 7000, 60, 200, 900, 3000, 50000], opticsSource: SRC_PAINT,
    grainM: 4e-5, permittivity: 18, lossTangent: 0.15, radioSource: SRC_RADIO,
  },
  {
    id: 'leaf vein', kind: 'plant', bonding: 'organic', elements: EL_LEAF, elementsSource: SRC_LIVING,
    densityKgM3: 800, grainDensityKgM3: 1250, bodySource: SRC_LIVING, youngPa: 2e8, poisson: 0.4, lossFactor: 0.1,
    pullPa: 18e6, pushPa: 9e6, strengthSource: SRC_LIVING, heatHeldJKgK: 2500, inertiaJm2Ks05: 700, thermalSource: SRC_LIVING,
    wavelengthUm: ROCK_GRID_UM, sent: [0.07, 0.14, 0.25, 0.19, 0.48, 0.44, 0.28, 0.13, 0.03], index: 1.45, scatterPerM: 9000, opticsSource: SRC_PRIOR,
    grainM: 1.5e-4, permittivity: 14, lossTangent: 0.12, radioSource: SRC_RADIO,
  },
  {
    id: 'dead leaf', kind: 'plant', bonding: 'organic', elements: EL_CELLULOSE, elementsSource: SRC_LIVING,
    densityKgM3: 400, grainDensityKgM3: 1400, bodySource: SRC_LIVING, youngPa: 5e8, poisson: 0.35, lossFactor: 0.08, flowResistancePaSM2: 4e4,
    bed: { bearingPa: 2e4, pieceM: 4e-2, tears: true }, pullPa: 8e6, pushPa: 5e6, strengthSource: SRC_LIVING, heatHeldJKgK: 1600, inertiaJm2Ks05: 300, thermalSource: SRC_LIVING,
    wavelengthUm: ROCK_GRID_UM, sent: [0.035, 0.055, 0.115, 0.21, 0.42, 0.52, 0.45, 0.30, 0.05], index: 1.5, opticsSource: SRC_PRIOR,
    grainM: 8e-5, permittivity: 2.4, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'slate', kind: 'rock', bonding: 'oxide-silicate', elements: EL_SHALE, elementsSource: SRC_ROCKS,
    densityKgM3: 2750, grainDensityKgM3: 2780, bodySource: SRC_ROCKS, youngPa: 80e9, poisson: 0.25, lossFactor: 0.006,
    pullPa: 12e6, pushPa: 150e6, cutPa: 18e6, strengthSource: SRC_ROCKS, meltingK: 1500, heatHeldJKgK: 790, inertiaJm2Ks05: 2000, thermalSource: SRC_ROCKS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.060, 0.070, 0.078, 0.080, 0.09, 0.11, 0.13, 0.12, 0.08], index: 1.6, christiansenUm: 7.9, opticsSource: SRC_PRIOR,
    grainM: 1.5e-5, hardnessMohs: 4.0, permittivity: 6.6, lossTangent: 0.012, radioSource: SRC_RADIO,
  },
  {
    id: 'cement', kind: 'ceramic', bonding: 'oxide-silicate', elements: EL_CONCRETE, elementsSource: SRC_HANDBOOK,
    densityKgM3: 2300, grainDensityKgM3: 2680, bodySource: SRC_HANDBOOK, youngPa: 30e9, poisson: 0.2, lossFactor: 0.01, flowResistancePaSM2: 3e7,
    pullPa: 3.5e6, pushPa: 35e6, strengthSource: SRC_HANDBOOK, meltingK: 1720, heatHeldJKgK: 880, inertiaJm2Ks05: 1400, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.16, 0.24, 0.29, 0.32, 0.35, 0.37, 0.36, 0.30, 0.06], index: 1.55, christiansenUm: 7.5, opticsSource: SRC_PRIOR,
    grainM: 2e-4, hardnessMohs: 4.5, permittivity: 6.2, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'bitumen', kind: 'polymer', bonding: 'organic', formula: 'C100 H140 S2 O', elements: formulaElements('C100 H140 S2 O'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 1030, grainDensityKgM3: 1040, bodySource: SRC_HANDBOOK, youngPa: 5e8, poisson: 0.4, lossFactor: 0.3,
    pullPa: 1.5e6, pushPa: 5e6, strengthSource: SRC_HANDBOOK, meltingK: 340, boilingK: 650, heatHeldJKgK: 1750, inertiaJm2Ks05: 900, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.030, 0.034, 0.038, 0.043, 0.055, 0.07, 0.08, 0.075, 0.05], index: 1.6, opticsSource: SRC_PRIOR,
    permittivity: 2.7, lossTangent: 0.015, radioSource: SRC_RADIO,
  },
  {
    id: 'white glaze', kind: 'ceramic', bonding: 'oxide-silicate', elements: EL_SODA_GLASS, elementsSource: SRC_HANDBOOK,
    densityKgM3: 2400, grainDensityKgM3: 2450, bodySource: SRC_HANDBOOK, youngPa: 65e9, poisson: 0.2, lossFactor: 0.003,
    pullPa: 40e6, pushPa: 500e6, strengthSource: SRC_HANDBOOK, meltingK: 1380, heatHeldJKgK: 800, inertiaJm2Ks05: 1500, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.40, 0.68, 0.75, 0.77, 0.78, 0.76, 0.72, 0.60, 0.08], index: 1.52, christiansenUm: 7.5, opticsSource: SRC_PRIOR,
    hardnessMohs: 6.0, permittivity: 6.4, lossTangent: 0.005, radioSource: SRC_RADIO,
  },
  {
    id: 'blue glaze', kind: 'ceramic', bonding: 'oxide-silicate', elements: EL_SODA_GLASS, elementsSource: SRC_HANDBOOK,
    densityKgM3: 2400, grainDensityKgM3: 2450, bodySource: SRC_HANDBOOK, youngPa: 65e9, poisson: 0.2, lossFactor: 0.003,
    pullPa: 40e6, pushPa: 500e6, strengthSource: SRC_HANDBOOK, meltingK: 1380, heatHeldJKgK: 800, inertiaJm2Ks05: 1500, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.12, 0.30, 0.13, 0.05, 0.30, 0.30, 0.28, 0.22, 0.08], index: 1.52, christiansenUm: 7.5, opticsSource: SRC_PRIOR,
    hardnessMohs: 6.0, permittivity: 6.4, lossTangent: 0.005, radioSource: SRC_RADIO,
  },
  {
    id: 'black glazed silica', kind: 'ceramic', bonding: 'oxide-silicate', formula: 'Si O2', elements: formulaElements('Si O2'), elementsSource: SRC_HANDBOOK,
    densityKgM3: 144, grainDensityKgM3: 2200, bodySource: 'PRIOR: Shuttle LI-900 silica fibre tile, 144 kg/m3', youngPa: 1.7e8, poisson: 0.2, lossFactor: 0.01, flowResistancePaSM2: 1e6,
    pullPa: 1.7e5, pushPa: 4.5e5, strengthSource: SRC_HANDBOOK, meltingK: 1980, heatHeldJKgK: 628, heatLedWMK: 0.04, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.035, 0.036, 0.037, 0.038, 0.045, 0.055, 0.065, 0.08, 0.12], index: 1.5, christiansenUm: 7.35, opticsSource: SRC_PAINT,
    grainM: 2e-6, hardnessMohs: 5.5, permittivity: 1.18, lossTangent: 0.0005, radioSource: SRC_RADIO,
  },
  {
    id: 'salt', kind: 'mineral', bonding: 'sulphide-halide', formula: 'Na Cl', elements: formulaElements('Na Cl'), elementsSource: SRC_GRAINS,
    densityKgM3: 2165, grainDensityKgM3: 2165, bodySource: SRC_GRAINS, youngPa: 37.3e9, poisson: 0.25, lossFactor: 0.003,
    pullPa: 2.0e6, pushPa: 28e6, strengthSource: SRC_GRAINS, meltingK: 1074, boilingK: 1738, heatHeldJKgK: 880, inertiaJm2Ks05: 1500, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.68, 0.77, 0.80, 0.81, 0.82, 0.80, 0.74, 0.68, 0.10], index: 1.54, scatterPerM: 800, opticsSource: SRC_CLOSE,
    grainM: 3e-3, hardnessMohs: 2.5, permittivity: 5.9, lossTangent: 0.0003, radioSource: SRC_RADIO,
  },
  {
    id: 'dry mud', kind: 'soil', bonding: 'oxide-silicate', elements: EL_SOIL, elementsSource: SRC_EARTHS,
    densityKgM3: 1600, grainDensityKgM3: 2650, bodySource: SRC_EARTHS, youngPa: 1e9, poisson: 0.25, lossFactor: 0.05, flowResistancePaSM2: 5e6,
    pullPa: 0.3e6, pushPa: 2.2e6, strengthSource: SRC_EARTHS, meltingK: 1500, heatHeldJKgK: 880, inertiaJm2Ks05: 700, thermalSource: SRC_EARTHS,
    wavelengthUm: ROCK_GRID_UM, sent: [0.12, 0.19, 0.27, 0.34, 0.41, 0.47, 0.48, 0.40, 0.05], index: 1.55, christiansenUm: 7.9, opticsSource: SRC_PRIOR,
    grainM: 1e-5, hardnessMohs: 2.0, permittivity: 4.1, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'green paint', kind: 'coat', bonding: 'organic', elements: EL_PAINT_ORG, elementsSource: SRC_HANDBOOK,
    densityKgM3: 1400, grainDensityKgM3: 1450, bodySource: SRC_HANDBOOK, youngPa: 3e9, poisson: 0.35, lossFactor: 0.04,
    pullPa: 18e6, pushPa: 45e6, strengthSource: SRC_HANDBOOK, heatHeldJKgK: 1300, inertiaJm2Ks05: 700, thermalSource: SRC_HANDBOOK,
    wavelengthUm: ROCK_GRID_UM, sent: [0.03, 0.045, 0.085, 0.050, 0.20, 0.30, 0.28, 0.22, 0.09], index: 1.5, opticsSource: SRC_PRIOR,
    permittivity: 3.7, lossTangent: 0.02, radioSource: SRC_RADIO,
  },
  {
    id: 'pale hair', kind: 'animal', bonding: 'organic', elements: EL_KERATIN, elementsSource: SRC_LIVING,
    densityKgM3: 1300, grainDensityKgM3: 1320, bodySource: SRC_LIVING, youngPa: 4e9, poisson: 0.35, lossFactor: 0.05,
    pullPa: 180e6, pushPa: 60e6, strengthSource: SRC_LIVING, heatHeldJKgK: 1500, heatLedWMK: 0.2, thermalSource: SRC_LIVING,
    ...PALE_HAIR, index: 1.55, opticsSource: SRC_HAIR, grainM: 6e-5, hardnessMohs: 2.5, permittivity: 3.8, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'red hair', kind: 'animal', bonding: 'organic', elements: EL_KERATIN, elementsSource: SRC_LIVING,
    densityKgM3: 1300, grainDensityKgM3: 1320, bodySource: SRC_LIVING, youngPa: 4e9, poisson: 0.35, lossFactor: 0.05,
    pullPa: 180e6, pushPa: 60e6, strengthSource: SRC_LIVING, heatHeldJKgK: 1500, heatLedWMK: 0.2, thermalSource: SRC_LIVING,
    ...RED_HAIR, index: 1.55, opticsSource: SRC_HAIR, grainM: 6e-5, hardnessMohs: 2.5, permittivity: 3.8, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'dark hair', kind: 'animal', bonding: 'organic', elements: EL_KERATIN, elementsSource: SRC_LIVING,
    densityKgM3: 1300, grainDensityKgM3: 1320, bodySource: SRC_LIVING, youngPa: 4e9, poisson: 0.35, lossFactor: 0.05,
    pullPa: 180e6, pushPa: 60e6, strengthSource: SRC_LIVING, heatHeldJKgK: 1500, heatLedWMK: 0.2, thermalSource: SRC_LIVING,
    ...DARK_HAIR, index: 1.55, opticsSource: SRC_HAIR, grainM: 6e-5, hardnessMohs: 2.5, permittivity: 3.8, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'dark hide', kind: 'animal', bonding: 'organic', elements: mixElementShares([{ elements: formulaElements('H2 O'), massShare: 0.55 }, { elements: EL_KERATIN, massShare: 0.45 }]), elementsSource: SRC_LIVING,
    densityKgM3: 1100, grainDensityKgM3: 1200, bodySource: SRC_LIVING, youngPa: 5e7, poisson: 0.45, lossFactor: 0.15,
    pullPa: 25e6, pushPa: 15e6, strengthSource: SRC_LIVING, heatHeldJKgK: 2900, inertiaJm2Ks05: 1100, thermalSource: SRC_LIVING,
    wavelengthUm: BEAST_GRID_UM, sent: [0.02, 0.021, 0.024, 0.25, 0.05, 0.04], index: 1.42, opticsSource: SRC_BEASTS,
    grainM: 1e-4, permittivity: 24, lossTangent: 0.2, radioSource: SRC_RADIO,
  },
  {
    id: 'horn', kind: 'animal', bonding: 'organic', elements: EL_KERATIN, elementsSource: SRC_LIVING,
    densityKgM3: 1300, grainDensityKgM3: 1320, bodySource: SRC_LIVING, youngPa: 4e9, poisson: 0.35, lossFactor: 0.05,
    pullPa: 95e6, pushPa: 110e6, strengthSource: SRC_LIVING, heatHeldJKgK: 1500, inertiaJm2Ks05: 700, thermalSource: SRC_LIVING,
    wavelengthUm: BEAST_GRID_UM, sent: [0.032, 0.038, 0.045, 0.3, 0.1, 0.05], index: 1.54, opticsSource: SRC_BEASTS,
    grainM: 5e-5, hardnessMohs: 2.5, permittivity: 4.2, lossTangent: 0.03, radioSource: SRC_RADIO,
  },
  {
    id: 'antler', kind: 'animal', bonding: 'oxide-silicate', elements: mixElementShares([{ elements: formulaElements('Ca5 P3 O13 H'), massShare: 0.58 }, { elements: EL_KERATIN, massShare: 0.42 }]), elementsSource: SRC_LIVING,
    densityKgM3: 1800, grainDensityKgM3: 2050, bodySource: SRC_LIVING, youngPa: 15e9, poisson: 0.3, lossFactor: 0.03,
    pullPa: 135e6, pushPa: 170e6, strengthSource: SRC_LIVING, heatHeldJKgK: 1260, inertiaJm2Ks05: 900, thermalSource: SRC_LIVING,
    wavelengthUm: BEAST_GRID_UM, sent: [0.058, 0.105, 0.17, 0.4, 0.15, 0.05], index: 1.55, opticsSource: SRC_BEASTS,
    grainM: 1e-4, hardnessMohs: 4.0, permittivity: 7.2, lossTangent: 0.05, radioSource: SRC_RADIO,
  },
  {
    id: 'maker colour 1', kind: 'synthetic', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_MAKERS,
    densityKgM3: 2900, grainDensityKgM3: 2980, bodySource: SRC_ROCKS, youngPa: 70e9, poisson: 0.25, lossFactor: 0.008,
    pullPa: 10e6, pushPa: 150e6, strengthSource: SRC_ROCKS, meltingK: 1470, heatHeldJKgK: 840, inertiaJm2Ks05: 1500, thermalSource: SRC_MAKERS,
    wavelengthUm: MAKER_UM, sent: makerSent(0), index: 1.5, opticsSource: SRC_MAKERS,
    permittivity: 6.0, lossTangent: 0.01, radioSource: SRC_RADIO,
  },
  {
    id: 'maker colour 2', kind: 'synthetic', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_MAKERS,
    densityKgM3: 2900, grainDensityKgM3: 2980, bodySource: SRC_ROCKS, youngPa: 70e9, poisson: 0.25, lossFactor: 0.008,
    pullPa: 10e6, pushPa: 150e6, strengthSource: SRC_ROCKS, meltingK: 1470, heatHeldJKgK: 840, inertiaJm2Ks05: 1500, thermalSource: SRC_MAKERS,
    wavelengthUm: MAKER_UM, sent: makerSent(1), index: 1.5, opticsSource: SRC_MAKERS,
    permittivity: 6.0, lossTangent: 0.01, radioSource: SRC_RADIO,
  },
  {
    id: 'maker colour 3', kind: 'synthetic', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_MAKERS,
    densityKgM3: 2900, grainDensityKgM3: 2980, bodySource: SRC_ROCKS, youngPa: 70e9, poisson: 0.25, lossFactor: 0.008,
    pullPa: 10e6, pushPa: 150e6, strengthSource: SRC_ROCKS, meltingK: 1470, heatHeldJKgK: 840, inertiaJm2Ks05: 1500, thermalSource: SRC_MAKERS,
    wavelengthUm: MAKER_UM, sent: makerSent(2), index: 1.5, opticsSource: SRC_MAKERS,
    permittivity: 6.0, lossTangent: 0.01, radioSource: SRC_RADIO,
  },
  {
    id: 'maker dark', kind: 'synthetic', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_MAKERS,
    densityKgM3: 2900, grainDensityKgM3: 2980, bodySource: SRC_ROCKS, youngPa: 70e9, poisson: 0.25, lossFactor: 0.008,
    pullPa: 10e6, pushPa: 150e6, strengthSource: SRC_ROCKS, meltingK: 1470, heatHeldJKgK: 840, inertiaJm2Ks05: 1500, thermalSource: SRC_MAKERS,
    wavelengthUm: MAKER_UM, sent: [0, 0, 0, 0, 0, 0], index: 1.5, opticsSource: SRC_MAKERS,
    permittivity: 6.0, lossTangent: 0.01, radioSource: SRC_RADIO,
  },
];

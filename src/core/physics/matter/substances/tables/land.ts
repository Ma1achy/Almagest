import { formulaElements, mixElementShares } from './elements';
import type { StuffSeed } from './numbers';
import { LAND_LIGHT, LAND_UM as LAND_GRID_UM } from '../land-light';
import {
  SRC_ROCKS,
  SRC_EARTHS,
  SRC_SNOW,
  SRC_HANDBOOK,
  SRC_LIVING,
  SRC_LAND,
  SRC_PANCAM,
  SRC_RETURNED,
  SRC_RADIO,
  EL_BASALT,
  EL_SANDSTONE,
  EL_SHALE,
  EL_SOIL,
  EL_LEAF,
} from './ingredients';

const RETURNED = new Set(['highland', 'lunar plain', 'titanium plain', 'young highland', 'young plain', 'fresh rock']);
const RUSTY = new Set(['rust dust', 'rusty soil', 'rusty sand', 'rusty rock', 'dusty rock', 'rusty beds']);
const lightFrom = (id: string) => RETURNED.has(id) ? SRC_RETURNED : RUSTY.has(id) ? SRC_PANCAM : SRC_LAND;

export function landRowSeed(row: { readonly id: string; readonly rock: boolean; readonly sent: readonly number[] }): StuffSeed {
  const inertia = row.rock ? 2200 : 350;
  if (row.id === 'sandstone' || row.id === 'rusty beds') {
    return {
      id: row.id, kind: 'rock', bonding: 'oxide-silicate', elements: EL_SANDSTONE, elementsSource: SRC_ROCKS,
      densityKgM3: 2300, grainDensityKgM3: 2650, bodySource: SRC_ROCKS, youngPa: 18e9, poisson: 0.2, lossFactor: 0.02, flowResistancePaSM2: 1e9,
      pullPa: 4e6, pushPa: 55e6, strengthSource: SRC_ROCKS, meltingK: 1870, heatHeldJKgK: 780, inertiaJm2Ks05: inertia, thermalSource: SRC_ROCKS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 7.4, opticsSource: lightFrom(row.id),
      grainM: 3e-4, hardnessMohs: 6.5, permittivity: 4.8, lossTangent: 0.008, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'shale') {
    return {
      id: row.id, kind: 'rock', bonding: 'oxide-silicate', elements: EL_SHALE, elementsSource: SRC_ROCKS,
      densityKgM3: 2450, grainDensityKgM3: 2680, bodySource: SRC_ROCKS, youngPa: 20e9, poisson: 0.25, lossFactor: 0.02,
      pullPa: 5e6, pushPa: 65e6, strengthSource: SRC_ROCKS, meltingK: 1450, heatHeldJKgK: 820, inertiaJm2Ks05: inertia, thermalSource: SRC_ROCKS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 7.9, opticsSource: lightFrom(row.id),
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
      bed: { bearingPa: 1e5, pieceM: 5e-3, frozenTogether: true }, pullPa: 8e4, pushPa: 4e5, strengthSource: SRC_SNOW,
      meltingK: 273.15, boilingK: 373.15, heatHeldJKgK: 2090, inertiaJm2Ks05: inertia, thermalSource: SRC_SNOW,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, opticsSource: SRC_LAND,
      grainM: 1.2e-3, hardnessMohs: 1.5, permittivity: 1.75, lossTangent: 0.0008, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'dry ice') {
    return {
      id: row.id, kind: 'ice', bonding: 'volatile-ice', formula: 'C O2', elements: formulaElements('C O2'), elementsSource: SRC_HANDBOOK,
      densityKgM3: 1200, grainDensityKgM3: 1560, looseHeap: true, bodySource: SRC_HANDBOOK, youngPa: 1e9, poisson: 0.3, lossFactor: 0.05, flowResistancePaSM2: 3e4,
      bed: { bearingPa: 1e5, pieceM: 1e-3, frozenTogether: true }, pullPa: 4e5, pushPa: 2.5e6,
      strengthSource: SRC_HANDBOOK, meltingK: 216.58, boilingK: 194.7, heatHeldJKgK: 1350, inertiaJm2Ks05: inertia,
      thermalSource: SRC_HANDBOOK,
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
  if (row.id === 'dark sand' || row.id === 'rusty sand') {
    return {
      id: row.id, kind: 'soil', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_EARTHS,
      densityKgM3: 1600, grainDensityKgM3: 2650, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 9e7, poisson: 0.25, lossFactor: 0.06, flowResistancePaSM2: 2e5,
      bed: { bearingPa: 6e4, pieceM: 9e-4 }, pullPa: 5e2, pushPa: 3e5, strengthSource: SRC_EARTHS, meltingK: 1500, heatHeldJKgK: 800, inertiaJm2Ks05: inertia, thermalSource: SRC_EARTHS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 8.3, opticsSource: lightFrom(row.id),
      grainM: 3e-4, hardnessMohs: 6.0, permittivity: 3.4, lossTangent: 0.012, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'stained soil' || row.id === 'rusty soil' || row.id === 'shade') {
    return {
      id: row.id, kind: row.id === 'shade' ? 'synthetic' : 'soil', bonding: 'oxide-silicate', elements: EL_SOIL, elementsSource: SRC_EARTHS,
      densityKgM3: 1400, grainDensityKgM3: 2650, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 6e7, poisson: 0.3, lossFactor: 0.1, flowResistancePaSM2: 2e5,
      bed: { bearingPa: 1.5e5, pieceM: 4e-3 }, pullPa: 8e3, pushPa: 2e5, strengthSource: SRC_EARTHS, meltingK: 1500, heatHeldJKgK: 920, inertiaJm2Ks05: inertia, thermalSource: SRC_EARTHS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 7.9, opticsSource: lightFrom(row.id),
      grainM: 8e-5, permittivity: 3.6, lossTangent: 0.025, radioSource: SRC_RADIO,
    };
  }
  if (row.id === 'sulphur ash') {
    const elS = mixElementShares([{ elements: formulaElements('S'), massShare: 0.6 }, { elements: formulaElements('S O2'), massShare: 0.4 }]);
    return {
      id: row.id, kind: 'soil', bonding: 'sulphide-halide', elements: elS, elementsSource: SRC_EARTHS,
      densityKgM3: 1300, grainDensityKgM3: 2070, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 3.4e7, poisson: 0.3, lossFactor: 0.12, flowResistancePaSM2: 4e5,
      bed: { bearingPa: 2e4, pieceM: 5e-5 }, pullPa: 2e3, pushPa: 1.5e5, strengthSource: SRC_EARTHS, meltingK: 388,
      boilingK: 717.8, heatHeldJKgK: 710, inertiaJm2Ks05: inertia, thermalSource: SRC_HANDBOOK,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, opticsSource: SRC_LAND,
      grainM: 5e-5, hardnessMohs: 2.0, permittivity: 2.7, lossTangent: 0.004, radioSource: SRC_RADIO,
    };
  }
  if (!row.rock) {
    return {
      id: row.id, kind: 'soil', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_EARTHS,
      densityKgM3: 1300, grainDensityKgM3: 2650, looseHeap: true, bodySource: SRC_EARTHS, youngPa: 3.4e7, poisson: 0.3, lossFactor: 0.12, flowResistancePaSM2: 4e5,
      bed: { bearingPa: 2e4, pieceM: 5e-5 }, pullPa: 1e3, pushPa: 1.8e5, strengthSource: SRC_EARTHS, meltingK: 1480, heatHeldJKgK: 800, inertiaJm2Ks05: inertia, thermalSource: SRC_EARTHS,
      wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 8.3, opticsSource: lightFrom(row.id),
      grainM: 4.5e-5, hardnessMohs: 6.0, permittivity: 2.8, lossTangent: 0.009, radioSource: SRC_RADIO,
    };
  }
  return {
    id: row.id, kind: 'rock', bonding: 'oxide-silicate', elements: EL_BASALT, elementsSource: SRC_ROCKS,
    densityKgM3: 2900, grainDensityKgM3: 2980, bodySource: SRC_ROCKS, youngPa: 70e9, poisson: 0.25, lossFactor: 0.008,
    pullPa: 11e6, pushPa: 160e6, strengthSource: SRC_ROCKS, meltingK: 1470, boilingK: 3100, heatHeldJKgK: 840, inertiaJm2Ks05: inertia, thermalSource: SRC_ROCKS,
    wavelengthUm: LAND_GRID_UM, sent: row.sent, index: 1.5, christiansenUm: 8.4, opticsSource: lightFrom(row.id),
    grainM: 1.2e-3, hardnessMohs: 6.0, permittivity: 7.5, lossTangent: 0.014, radioSource: SRC_RADIO,
  };
}
export const LAND_ROWS = Object.entries(LAND_LIGHT).filter(([id]) => id !== 'basalt').map(([id, light]) => ({ id, ...light }));

import {
  MINERALS,
  MINERAL_ATOMIC_MASS_U,
  MINERAL_ELEMENTS,
  elementIndexOf,
  elementsOfMix,
  normalizeMix,
  radarPermittivityOfMix,
  type MineralElement,
  type MineralMix,
  type MineralName,
  type MineralRecord,
} from './catalogue';

// source: planet-elements/optics.ts (cloud/planet-elements 3ae538810) fits against returned lunar soils
export const OPTICS_FIT = { uv: 0.352, glass: 0.133, titanium: 0.104, grey: 20.95 } as const;

// source: Johnson & Christy (1974) and Palik optical constants of metallic iron [wavelengthUm, n, k]
const IRON_OPTICAL = [
  [0.35, 2.0, 2.45], [0.42, 2.45, 2.75], [0.50, 2.75, 2.90], [0.60, 2.90, 3.05],
  [0.70, 2.95, 3.25], [0.80, 3.00, 3.50], [1.00, 3.20, 4.10], [1.30, 3.40, 5.00],
  [1.70, 3.60, 6.10], [2.50, 4.10, 8.20],
] as const;

export interface SoilOptics {
  readonly grainSizeUm: number;
  readonly nanophaseIronPerFeO: number;
  readonly impactGlassShare: number;
  readonly dustIronShare?: number;
}

// source: planet-elements/optics.ts (cloud/planet-elements 3ae538810) lunar soil calibration
export const LUNAR_SOIL_OPTICS: SoilOptics = {
  grainSizeUm: 46.3,
  nanophaseIronPerFeO: 0.00908,
  impactGlassShare: 0.552,
  dustIronShare: 0.00033,
};

function interpolateTable(table: readonly (readonly number[])[], x: number, col: number): number {
  let i = 0;
  while (i < table.length - 2 && x > table[i + 1]![0]!) i++;
  const lo = table[i]!;
  const hi = table[i + 1]!;
  const t = Math.min(Math.max((x - lo[0]!) / (hi[0]! - lo[0]!), 0), 1);
  return lo[col]! + (hi[col]! - lo[col]!) * t;
}

export function mineralAbsorptionCm(mineral: MineralRecord, wavelengthUm: number): number {
  const optic = mineral.optic;
  let alpha = optic.greyAbsorptionCm;
  for (const [centre, width, strength] of optic.bands ?? []) {
    alpha += strength * Math.exp(-(((wavelengthUm - centre) / width) ** 2));
  }
  for (const [centre, softness, strength] of optic.edges ?? []) {
    alpha += strength / (1 + Math.exp((wavelengthUm - centre) / softness));
  }
  if (optic.uvSlope) {
    alpha += (mineral.christiansenUm > 0 ? OPTICS_FIT.uv : 1)
      * optic.uvSlope[0] * Math.exp((0.35 - wavelengthUm) / optic.uvSlope[1]);
  }
  return alpha;
}

// source: Hapke (2001) nanophase iron absorption in 1/cm
export function nanophaseIronAlphaCm(
  wavelengthUm: number,
  ironShare: number,
  hostDensityGCm3: number,
  hostIndex = 1.6,
): number {
  const n = interpolateTable(IRON_OPTICAL, wavelengthUm, 1);
  const k = interpolateTable(IRON_OPTICAL, wavelengthUm, 2);
  const realPart = n * n - k * k + 2 * hostIndex * hostIndex;
  const imagPart = 2 * n * k;
  const factor = hostIndex ** 3 * n * k / (realPart * realPart + imagPart * imagPart);
  return 36 * Math.PI * factor * ironShare * hostDensityGCm3 / 7.87 / (wavelengthUm * 1e-4);
}

// source: planet-elements/optics.ts (cloud/planet-elements 3ae538810) impact glass absorption model
function glassAbsorptionCm(wavelengthUm: number, feoShare: number, tio2Share: number): number {
  return 6
    + feoShare * (
      30 * OPTICS_FIT.grey
      + 130 * Math.exp(-(((wavelengthUm - 1.07) / 0.24) ** 2))
      + 60 * Math.exp(-(((wavelengthUm - 1.90) / 0.35) ** 2))
      + 330 * OPTICS_FIT.glass * Math.exp((0.35 - wavelengthUm) / 0.1)
    )
    + feoShare * tio2Share * 9000 * OPTICS_FIT.titanium * Math.exp((0.35 - wavelengthUm) / 0.12);
}

// source: Hapke (1981) slab grain single-scattering albedo
function slabSingleScatter(refractiveIndex: number, alphaCm: number, wavelengthUm: number, grainUm: number): number {
  const k = alphaCm * wavelengthUm * 1e-4 / (4 * Math.PI);
  const fresnel = ((refractiveIndex - 1) ** 2 + k * k) / ((refractiveIndex + 1) ** 2 + k * k);
  const outerReflect = fresnel + 0.05;
  const innerReflect = 1 - 4 / (refractiveIndex * (refractiveIndex + 1) ** 2);
  const transmit = Math.exp(-alphaCm * grainUm * 1e-4);
  return outerReflect + (1 - outerReflect) * (1 - innerReflect) * transmit / (1 - innerReflect * transmit);
}

const CRYSTAL_PHASES = new Set([
  'plagioclase', 'orthopyroxene', 'clinopyroxene', 'olivine', 'silica', 'spinel', 'ilmenite',
]);

export function scatterMix(
  mix: MineralMix,
  soil: SoilOptics,
  exposureState: number,
  wavelengthUm: number,
): { readonly singleScatter: number; readonly crossSectionCm2G: number } {
  const clean = normalizeMix(mix);
  const elems = elementsOfMix(clean);
  const feShare = elems[elementIndexOf('Fe')]!;
  const tiShare = elems[elementIndexOf('Ti')]!;
  const metal = clean.kamacite ?? 0;
  const feoShare = Math.max(
    0,
    feShare - metal * 0.93 - 1.3 * (clean.rust ?? 0) - (clean.haematite ?? 0) * 0.7
      - (clean.magnetite ?? 0) * 0.72 - (clean.troilite ?? 0) * 0.635 - (clean.pyrite ?? 0) * 0.466,
  ) * 1.286;
  const tio2Share = tiShare * 1.668;
  const age = Math.min(1, Math.max(0, exposureState));
  const nanophaseIron = age * (soil.nanophaseIronPerFeO * feoShare + (soil.dustIronShare ?? 0));
  const glassFraction = age * soil.impactGlassShare;

  const phases = new Map<string, { volume: number; alpha: number; index: number; grain: number; metal: boolean }>();
  for (const key in clean) {
    if (key === 'rust') continue;
    const mineral = MINERALS[key as MineralName];
    const volume = clean[key as MineralName]! / mineral.densityGCm3;
    const entry = phases.get(mineral.phase) ?? { volume: 0, alpha: 0, index: 0, grain: 0, metal: !!mineral.optic.metal };
    entry.volume += volume;
    entry.alpha += volume * mineralAbsorptionCm(mineral, wavelengthUm);
    entry.index += volume * mineral.optic.refractiveIndex;
    entry.grain += volume * mineral.relativeGrain;
    phases.set(mineral.phase, entry);
  }

  const rustShare = clean.rust ?? 0;
  let coatingAlpha = rustShare > 0 ? rustShare * mineralAbsorptionCm(MINERALS.rust, wavelengthUm) : 0;
  if (nanophaseIron > 0) coatingAlpha += nanophaseIronAlphaCm(wavelengthUm, nanophaseIron, 2.9);

  let crossSum = 0;
  let scatterSum = 0;
  let meltedVolume = 0;
  for (const [phase, entry] of phases) {
    const index = entry.index / entry.volume;
    const grainUm = entry.grain / entry.volume * soil.grainSizeUm;
    const melted = CRYSTAL_PHASES.has(phase) ? glassFraction : 0;
    meltedVolume += entry.volume * melted;
    const cross = entry.volume * (1 - melted) / grainUm;
    let w: number;
    if (entry.metal) {
      const n = interpolateTable(IRON_OPTICAL, wavelengthUm, 1);
      const k = interpolateTable(IRON_OPTICAL, wavelengthUm, 2);
      w = Math.min(1, ((n - 1) ** 2 + k * k) / ((n + 1) ** 2 + k * k) * 0.92) * Math.exp(-coatingAlpha * 4e-4);
    } else {
      w = slabSingleScatter(index, entry.alpha / entry.volume + coatingAlpha, wavelengthUm, grainUm);
    }
    crossSum += cross;
    scatterSum += cross * w;
  }

  if (meltedVolume > 0) {
    const cross = meltedVolume / soil.grainSizeUm;
    crossSum += cross;
    scatterSum += cross * slabSingleScatter(
      1.62,
      glassAbsorptionCm(wavelengthUm, feoShare, tio2Share) + coatingAlpha * 1.15,
      wavelengthUm,
      soil.grainSizeUm,
    );
  }
  return { singleScatter: crossSum > 0 ? Math.min(1, Math.max(0, scatterSum / crossSum)) : 0, crossSectionCm2G: crossSum };
}

// source: Hapke (1981) isotropic multiple-scattering H-function at standard 30 deg incidence, 0 deg emission
function hapkeH(mu: number, gamma: number): number {
  return (1 + 2 * mu) / (1 + 2 * gamma * mu);
}

export function hapkeReflectance(singleScatter: number): number {
  const w = Math.min(0.99999, Math.max(0, singleScatter));
  const gamma = Math.sqrt(1 - w);
  const mu0 = 0.8660254037844387;
  const mu = 1;
  return (w / 4) * (1 / (mu0 + mu)) * hapkeH(mu0, gamma) * hapkeH(mu, gamma);
}

export const reflectanceAt = (
  mix: MineralMix,
  soil: SoilOptics,
  exposureState: number,
  wavelengthUm: number,
): number => hapkeReflectance(scatterMix(mix, soil, exposureState, wavelengthUm).singleScatter);

// source: planet-elements/probes.ts (cloud/planet-elements 3ae538810) thermal-neutron absorption cross-sections in barns
export const THERMAL_NEUTRON_BARN: Partial<Record<MineralElement, number>> = {
  H: 0.333, C: 0.0035, N: 1.9, O: 0.0002, Na: 0.53, Mg: 0.063, Al: 0.231, Si: 0.171,
  P: 0.172, S: 0.53, Cl: 33.5, K: 2.1, Ca: 0.43, Ti: 6.09, Fe: 2.56, Ni: 4.49, Th: 7.4, U: 7.6,
};

// source: planet-elements/probes.ts (cloud/planet-elements 3ae538810) macroscopic thermal-neutron absorption cross-section cm2/g
export function thermalNeutronAbsorptionCm2G(elements: ArrayLike<number>): number {
  let sigma = 0;
  for (let i = 0; i < MINERAL_ELEMENTS.length; i++) {
    const element = MINERAL_ELEMENTS[i]!;
    const barn = THERMAL_NEUTRON_BARN[element] ?? 0;
    if (barn > 0) sigma += elements[i]! / MINERAL_ATOMIC_MASS_U[element] * barn * 0.602214;
  }
  return sigma + elements[elementIndexOf('Th')]! * 1e6 * 2.6e-4;
}

// source: Feldman et al. (1998) epithermal neutron counting rate vs hydrogen mass share
export const epithermalNeutronRate = (hydrogenShare: number): number => 1 / (1 + 42 * Math.max(0, hydrogenShare));

export interface XrayRatios {
  readonly mgOverSi: number;
  readonly alOverSi: number;
  readonly caOverSi: number;
  readonly feOverSi: number;
  readonly sOverSi: number;
}

export function xrayFluorescenceRatios(elements: ArrayLike<number>): XrayRatios {
  const si = Math.max(elements[elementIndexOf('Si')]!, 1e-6);
  return {
    mgOverSi: elements[elementIndexOf('Mg')]! / si,
    alOverSi: elements[elementIndexOf('Al')]! / si,
    caOverSi: elements[elementIndexOf('Ca')]! / si,
    feOverSi: elements[elementIndexOf('Fe')]! / si,
    sOverSi: elements[elementIndexOf('S')]! / si,
  };
}

export interface RadarSignature {
  readonly permittivity: number;
  readonly fresnelReflectivity: number;
  readonly backscatter: number;
}

// source: normal-incidence Fresnel power reflectivity |(sqrt(eps) - 1) / (sqrt(eps) + 1)|^2
export function radarSignature(mix: MineralMix, porosity: number, roughness: number): RadarSignature {
  const permittivity = radarPermittivityOfMix(mix, porosity);
  const root = Math.sqrt(Math.max(1, permittivity));
  const fresnelReflectivity = ((root - 1) / (root + 1)) ** 2;
  const backscatter = Math.min(1, fresnelReflectivity * (0.35 + 1.8 * Math.min(1, Math.max(0, roughness))));
  return { permittivity, fresnelReflectivity, backscatter };
}

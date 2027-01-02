import { lightSpeedUmS } from '../../../../../core/physics/constants';
import type { Pigment } from '../../../../../core/physics/light/colour/pigment';
import { E511 } from '../../../../../core/physics/light/gas/lines';
import { EV, H } from '../../../../../core/physics/light/spectrum/domain';
import { exitanceWm2, temperatureKFromFlux } from '../../../../../core/physics/light/stellar';
import type { LampLine } from '../../../../built/kit/parts';
import type { Material } from '../../../../land/surfaces/materials';
import { surfaceReflectanceAtNu, type SurfaceMaterialId } from '../../material-law';
import type { Vec3 } from '../../records';
import { radioBeaconBand } from './catalog';
import type { EmitterRecord, ExcitedSpectrum, SurfaceLayer, SurfaceOptics } from './record';

const ICY_MATERIALS = new Set(['snow', 'oldSnow', 'blueIce', 'seaIce', 'oldIce', 'co2Ice']);

export interface GroundEmitterInput {
  readonly address: string;
  readonly areaM2: number;
  readonly material: SurfaceMaterialId;
  readonly temperatureK: number;
  readonly wetness?: number;
  readonly roughness?: number;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
  readonly radioactiveCrust?: boolean;
  readonly normal?: Vec3;
}

export function groundEmitter(r: GroundEmitterInput): EmitterRecord {
  const areaM2 = Math.max(0, r.areaM2);
  const optics: SurfaceOptics = {
    form: 'material',
    material: r.material,
    wetness: r.wetness ?? 0,
    roughness: r.roughness ?? 0.35,
  };
  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);
  // source: Natural silicate crustal radiogenic gamma-ray lines (40K 1.461 MeV, 232Th/208Tl 2.615 MeV, 238U/214Bi 1.764 MeV; Prettyman et al. 2006 JGR 111, E12007).
  const hasRadiogenic = r.radioactiveCrust ?? (!ICY_MATERIALS.has(r.material) && !r.material.endsWith('-metal'));
  const k40Hz = (1.4608e6 * EV) / H;
  const bi214Hz = (1.7645e6 * EV) / H;
  const tl208Hz = (2.6145e6 * EV) / H;

  return {
    id: r.address,
    address: r.address,
    family: 'ground',
    areaM2,
    shape: { form: 'surface', ...(r.normal && { normal: r.normal }) },
    surfaces: [{
      name: `Thermal ground emission (${r.material})`,
      mechanism: 'Kirchhoff thermal emission (1 - R(nu)) * pi * B_nu(T) across infrared, submm and radio',
      areaShare: 1,
      temperatureK: r.temperatureK,
      optics,
      reflectsIncident: incidentWm2 > 0,
      reflectionName: `Reflected illumination (${r.material})`,
      reflectionMechanism: 'Diffuse mineral/ice/metal surface reflectance',
      reflectionBasis: 'extrapolated',
      reflectionSource: 'makers/land/surfaces/materials.ts SPECTRA + Lekner & Dorf 1988 wetness',
      basis: 'theory',
      source: 'makers/land/surfaces/materials.ts + Salisbury & D\'Aria 1992 + Ulaby et al. 1982',
    }],
    ...(incidentWm2 > 0 && { incident: { irradianceWm2: incidentWm2, starTemperatureK: r.incidentStarK ?? 5772 } }),
    excitedGroups: hasRadiogenic && areaM2 > 0
      ? [{
          name: 'Crustal radiogenic gamma lines',
          mechanism: 'Natural 40K, 238U and 232Th decay gamma lines escaping top ~30 cm of silicate rock',
          bands: [
            { form: 'line', name: '40K 1.461 MeV crustal decay', nuCenterHz: k40Hz, sigmaHz: k40Hz * 1e-4, watts: areaM2 * 1.1e-10, basis: 'measured', source: 'Prettyman et al. 2006' },
            { form: 'line', name: '214Bi (238U) 1.765 MeV decay', nuCenterHz: bi214Hz, sigmaHz: bi214Hz * 1e-4, watts: areaM2 * 4.5e-11, basis: 'measured', source: 'Prettyman et al. 2006' },
            { form: 'line', name: '208Tl (232Th) 2.615 MeV decay', nuCenterHz: tl208Hz, sigmaHz: tl208Hz * 1e-4, watts: areaM2 * 5.5e-11, basis: 'measured', source: 'Prettyman et al. 2006' },
          ],
          basis: 'measured',
          source: 'Prettyman et al. 2006 planetary gamma-ray spectroscopy + UNSCEAR 2000',
        }]
      : [],
    takesOptics: optics,
    takesSource: 'makers/shared/light/material-law.ts + makers/land/surfaces/materials.ts',
    darkBecause: `Dark, because unilluminated ${r.material} ground at ${Math.round(r.temperatureK)} K has zero thermal photons`,
    source: 'makers/land/surfaces/materials.ts',
  };
}

export interface SeaEmitterInput {
  readonly address: string;
  readonly areaM2: number;
  readonly depthM: number;
  readonly temperatureK: number;
  readonly liquid: 'water' | 'methane' | 'lava';
  readonly chlorophyllMgM3?: number;
  readonly cdomPerM?: number;
  readonly siltGM3?: number;
  readonly chalkPerM?: number;
  readonly salinityPsu?: number;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
  readonly normal?: Vec3;
}

// source: Normal-incidence Fresnel indices for water (1.334 vis, 1.24 IR, Masuda et al. 1988), methane (1.29 vis, 1.72 radar, Mitchell et al. 2015), silicate lava (1.576 -> R = 0.05).
const LIQUID_PROFILES: Readonly<Record<SeaEmitterInput['liquid'], { readonly label: string; readonly nVis: number; readonly nIr: number; readonly nRadio: number; readonly waterLike: boolean; readonly methaneLike: boolean }>> = {
  water: { label: 'Ocean', nVis: 1.334, nIr: 1.24, nRadio: 8.9, waterLike: true, methaneLike: false },
  methane: { label: 'Hydrocarbon', nVis: 1.29, nIr: 1.29, nRadio: 1.72, waterLike: false, methaneLike: true },
  lava: { label: 'Molten lava', nVis: 1.5762, nIr: 1.5762, nRadio: 1.5762, waterLike: false, methaneLike: false },
};

export function seaEmitter(r: SeaEmitterInput): EmitterRecord {
  const areaM2 = Math.max(0, r.areaM2);
  const depthM = Math.max(0, r.depthM);
  const profile = LIQUID_PROFILES[r.liquid];
  const optics: SurfaceOptics = {
    form: 'dielectric-liquid',
    refractiveIndexVis: profile.nVis,
    refractiveIndexIr: profile.nIr,
    refractiveIndexRadio: profile.nRadio,
    salinityPsu: r.salinityPsu,
    chlorophyllMgM3: r.chlorophyllMgM3,
    cdomPerM: r.cdomPerM,
    siltGM3: r.siltGM3,
    chalkPerM: r.chalkPerM,
    depthM,
    waterLike: profile.waterLike,
    methaneLike: profile.methaneLike,
  };
  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);

  return {
    id: r.address,
    address: r.address,
    family: 'seas',
    areaM2,
    shape: { form: 'surface', ...(r.normal && { normal: r.normal }) },
    surfaces: [{
      name: `${profile.label} thermal surface emission`,
      mechanism: 'Kirchhoff thermal emission modulated by Fresnel and Debye dielectric emissivity',
      areaShare: 1,
      temperatureK: r.temperatureK,
      optics,
      reflectsIncident: incidentWm2 > 0,
      reflectionName: 'Sea glint and subsurface water-leaving light',
      reflectionMechanism: 'Fresnel surface reflection plus Rayleigh/chlorophyll/silt subsurface backscatter',
      reflectionBasis: 'measured',
      reflectionSource: 'Pope & Fry 1997 + Bricaud et al. 1995 (makers/land/planet-sites/living/water.ts)',
      basis: 'measured',
      source: 'Masuda et al. 1988 IR sea emissivity + Klein & Swift 1977 microwave permittivity',
    }],
    ...(incidentWm2 > 0 && { incident: { irradianceWm2: incidentWm2, starTemperatureK: r.incidentStarK ?? 5772 } }),
    takesOptics: optics,
    takesDepthM: depthM,
    takesSource: 'makers/land/planet-sites/living/water.ts Pope & Fry 1997 + Klein & Swift 1977',
    darkBecause: `Dark, because ${r.liquid} sea at ${Math.round(r.temperatureK)} K without high-energy illumination emits zero photons`,
    source: 'Pope & Fry 1997 + Masuda et al. 1988 + Klein & Swift 1977',
  };
}

export interface LivingBodyEmitterInput {
  readonly address: string;
  readonly organism: 'plant-canopy' | 'warm-animal' | 'ectotherm' | 'bioluminescent';
  readonly areaM2: number;
  readonly massKg?: number;
  readonly temperatureK: number;
  readonly leafPigment?: Pigment;
  readonly leafLayers?: number;
  readonly coatReflectanceVis?: number;
  readonly bioluminescenceW?: number;
  readonly bioluminescenceUm?: number;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
  readonly normal?: Vec3;
}

const DEFAULT_GREEN_LEAF: Pigment = { chl: 42, car: 10, ant: 1, brown: 0.02, body: 0.6 };

const ORGANISM_PROFILES: Readonly<Record<LivingBodyEmitterInput['organism'], { readonly isCanopy: boolean; readonly endothermic: boolean; readonly thermalName: string; readonly thermalMechanism: string }>> = {
  'plant-canopy': {
    isCanopy: true,
    endothermic: false,
    thermalName: 'Plant canopy thermal radiation',
    thermalMechanism: 'Kirchhoff thermal emission at tissue/leaf temperature',
  },
  'warm-animal': {
    isCanopy: false,
    endothermic: true,
    thermalName: 'Endothermic warm-body thermal radiation',
    thermalMechanism: 'Metabolically sustained Planck thermal emission peaking near 10 um',
  },
  ectotherm: {
    isCanopy: false,
    endothermic: false,
    thermalName: 'Organism thermal radiation',
    thermalMechanism: 'Kirchhoff thermal emission at tissue/leaf temperature',
  },
  bioluminescent: {
    isCanopy: false,
    endothermic: false,
    thermalName: 'Organism thermal radiation',
    thermalMechanism: 'Kirchhoff thermal emission at tissue/leaf temperature',
  },
};

export function livingBodyEmitter(r: LivingBodyEmitterInput): EmitterRecord {
  const areaM2 = Math.max(0, r.areaM2);
  const profile = ORGANISM_PROFILES[r.organism];
  const pigment = r.leafPigment ?? DEFAULT_GREEN_LEAF;
  const layers = r.leafLayers ?? 2.5;
  const coatVis = Math.min(0.85, Math.max(0.02, r.coatReflectanceVis ?? 0.12));
  const optics: SurfaceOptics = profile.isCanopy
    ? { form: 'leaf-slab', pigment, layers }
    : { form: 'coat', visibleReflectance: coatVis };

  // source: Kleiber's 3/4-power basal metabolic heat law P_met = 3.4 * M_kg^0.75 W (Kleiber 1932, Hilgardia 6, 315).
  const massKg = Math.max(0.001, r.massKg ?? 40);
  const metabolicW = profile.endothermic ? 3.4 * Math.pow(massKg, 0.75) : 0;
  const surfaceTempK =
    profile.endothermic && areaM2 > 0
      ? Math.max(r.temperatureK, 298 + Math.min(10, metabolicW / (areaM2 * 15)))
      : r.temperatureK;

  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);
  const excitedGroups: NonNullable<EmitterRecord['excitedGroups']>[number][] = [];

  if (incidentWm2 > 0 && profile.isCanopy && pigment.chl > 1) {
    // source: Solar-induced chlorophyll fluorescence (SIF) double peak at 685 nm & 740 nm (Mohammed et al. 2019, RSE 231, 111177).
    const sifTotalW = 0.005 * areaM2 * incidentWm2;
    excitedGroups.push({
      name: 'Solar-induced chlorophyll fluorescence',
      mechanism: 'Photosystem I/II red and far-red chlorophyll fluorescence (685-740 nm)',
      bands: [
        { form: 'line', name: 'Chlorophyll PSII 685 nm fluorescence', nuCenterHz: lightSpeedUmS / 0.685, sigmaHz: 6e12, watts: 0.45 * sifTotalW, basis: 'measured', source: 'Mohammed et al. 2019' },
        { form: 'line', name: 'Chlorophyll PSI/PSII 740 nm fluorescence', nuCenterHz: lightSpeedUmS / 0.740, sigmaHz: 1.0e13, watts: 0.55 * sifTotalW, basis: 'measured', source: 'Mohammed et al. 2019' },
      ],
      shape: { form: 'surface' },
      basis: 'measured',
      source: 'Mohammed et al. 2019, RSE 231, 111177',
    });
  }

  if ((r.bioluminescenceW ?? 0) > 0) {
    const bioUm = r.bioluminescenceUm ?? 0.49;
    const nu0 = lightSpeedUmS / bioUm;
    excitedGroups.push({
      name: 'Bioluminescence',
      mechanism: 'Enzymatic luciferin oxidation cold visible emission',
      bands: [{ form: 'line', name: 'Luciferin-luciferase bioluminescence', nuCenterHz: nu0, sigmaHz: nu0 * 0.05, watts: r.bioluminescenceW!, basis: 'measured', source: 'Widder 2010, Science 328, 704' }],
      basis: 'measured',
      source: 'Widder 2010, Science 328, 704 marine/terrestrial bioluminescence',
    });
  }

  return {
    id: r.address,
    address: r.address,
    family: 'living-bodies',
    areaM2,
    shape: profile.isCanopy ? { form: 'surface', ...(r.normal && { normal: r.normal }) } : { form: 'sphere' },
    surfaces: [{
      name: profile.thermalName,
      mechanism: profile.thermalMechanism,
      areaShare: 1,
      temperatureK: surfaceTempK,
      optics,
      reflectsIncident: incidentWm2 > 0,
      includeForwardScatterInReflection: profile.isCanopy,
      reflectionName: profile.isCanopy ? 'Canopy pigment reflection and NIR red-edge scatter' : 'Coat and hide reflected light',
      reflectionMechanism: profile.isCanopy
        ? 'Kubelka-Munk chlorophyll absorption with mesophyll red-edge reflection and translucency'
        : 'Keratin/pigment diffuse reflection',
      reflectionBasis: 'measured',
      reflectionSource: profile.isCanopy
        ? 'core/physics/light/colour/pigment.ts PROSPECT + Jacquemoud & Baret 1990'
        : 'core/physics/matter/substances/index.ts',
      basis: 'measured',
      source: 'Hammel 1956 fur IR emissivity + Kleiber 1932 + core/physics/light/spectrum/domain.ts planck',
    }],
    ...(incidentWm2 > 0 && { incident: { irradianceWm2: incidentWm2, starTemperatureK: r.incidentStarK ?? 5772 } }),
    excitedGroups,
    takesOptics: optics,
    takesSource: profile.isCanopy
      ? 'core/physics/light/colour/pigment.ts Kubelka-Munk leaf slab + leaf water bands'
      : 'Hammel 1956 coat IR emissivity + ICRU 44 tissue opacity',
    darkBecause: `Dark, because biological tissue at ${Math.round(surfaceTempK)} K produces no high-energy photons`,
    source: 'Hammel 1956 + Kleiber 1932 + Widder 2010',
  };
}

export interface FireEmitterInput {
  readonly address: string;
  readonly fireKind: 'wildfire' | 'hearth' | 'lava-fissure';
  readonly areaM2: number;
  readonly flameTemperatureK: number;
  readonly emberTemperatureK?: number;
  readonly sootOpticalDepthV: number;
  readonly smokeColumnTauV?: number;
}

const FIRE_PROFILES: Readonly<Record<FireEmitterInput['fireKind'], { readonly defaultEmberK: number; readonly bedName: string; readonly biomassLines: boolean }>> = {
  wildfire: { defaultEmberK: 980, bedName: 'Glowing char and ember bed', biomassLines: true },
  hearth: { defaultEmberK: 980, bedName: 'Glowing char and ember bed', biomassLines: true },
  'lava-fissure': { defaultEmberK: 1350, bedName: 'Molten lava fissure core', biomassLines: false },
};

// source: Biomass fire potassium doublet (766.5/769.9 nm) and hot CO2 4.26 um vibrational spike (Wooster et al. 2021, RSE 267, 112694).
function biomassBands(areaM2: number): readonly ExcitedSpectrum[] {
  const kDoubletHz = lightSpeedUmS / 0.7682;
  const co2BandHz = lightSpeedUmS / 4.26;
  return [
    { form: 'line', name: 'K I 766.5/769.9 nm biomass flame doublet', nuCenterHz: kDoubletHz, sigmaHz: kDoubletHz * 0.004, watts: areaM2 * 45, basis: 'measured', source: 'Wooster et al. 2021 wildfire spectroscopy' },
    { form: 'line', name: 'Hot CO2 4.26 um combustion band', nuCenterHz: co2BandHz, sigmaHz: co2BandHz * 0.03, watts: areaM2 * 650, basis: 'measured', source: 'Wooster et al. 2021 wildfire spectroscopy' },
  ];
}

export function fireEmitter(r: FireEmitterInput): EmitterRecord {
  const areaM2 = Math.max(0, r.areaM2);
  const profile = FIRE_PROFILES[r.fireKind];
  const active = areaM2 > 0 && (r.flameTemperatureK > 0 || (r.emberTemperatureK ?? 0) > 0);
  const emberK = r.emberTemperatureK ?? profile.defaultEmberK;
  const flameK = Math.max(emberK, r.flameTemperatureK);
  const sootTauV = Math.max(0, r.sootOpticalDepthV);
  const totalTauV = Math.max(0, sootTauV + (r.smokeColumnTauV ?? 1.5 * sootTauV));
  // source: Fresh black-carbon flame soot single-scatter albedo ~0.24, organic smoke ~0.62 in visible (Bond & Bergstrom 2006).
  const visAlbedo = (r.smokeColumnTauV ?? 0) > sootTauV ? 0.62 : 0.24;

  return {
    id: r.address,
    address: r.address,
    family: 'fires',
    areaM2,
    shape: { form: 'surface' },
    surfaces: active
      ? [{
          name: profile.bedName,
          mechanism: 'High-emissivity solid char/silicate melt Planck thermal continuum',
          areaShare: 1,
          temperatureK: emberK,
          emissivityOverride: 0.94,
          optics: { form: 'constant', reflectance: 0.06, basis: 'measured', source: 'Modest 2013 char/melt thermal emission' },
          basis: 'measured',
          source: 'Modest 2013 char/melt thermal emission + makers/land/terrain/lava-places',
        }]
      : [],
    volumes: active && sootTauV > 0
      ? [{
          name: 'Sooty luminous flame plume',
          mechanism: 'Rayleigh-limit incandescent soot particles in hot combustion gas',
          thicknessM: 1,
          temperatureK: flameK,
          attenuatesBelow: true,
          shape: { form: 'sphere' },
          optics: { form: 'soot-power', tauV: sootTauV, angstromExponent: 1.22, visibleSingleAlbedo: 0.24, irSingleAlbedo: 0.02, asymmetryG: 0.55, source: 'Modest 2013 Radiative Heat Transfer soot kappa ~ lambda^-1.22' },
          basis: 'theory',
          source: 'Modest 2013 Radiative Heat Transfer soot kappa ~ lambda^-1.22',
        }]
      : [],
    excitedGroups: active && profile.biomassLines
      ? [{
          name: 'Flame potassium and CO2 gas bands',
          mechanism: 'Thermally excited alkali K I doublet and CO2 4.3 um asymmetric stretch',
          bands: biomassBands(areaM2),
          shape: { form: 'sphere' },
          temperatureK: flameK,
          basis: 'measured',
          source: 'Wooster et al. 2021 wildfire spectroscopy',
        }]
      : [],
    takesOptics: {
      form: 'soot-power',
      tauV: totalTauV,
      angstromExponent: 1.22,
      visibleSingleAlbedo: visAlbedo,
      irSingleAlbedo: 0.02,
      asymmetryG: 0.55,
      source: 'Bond & Bergstrom 2006 soot optics + Modest 2013',
    },
    takesDepthM: 1,
    takesSource: 'Bond & Bergstrom 2006 soot optics + Modest 2013',
    darkBecause: active
      ? `Dark, because combustion and lava temperatures (${Math.round(flameK)} K) emit zero extreme-UV, X-ray or gamma-ray photons`
      : 'Dark, because no active combustion or molten lava stands at this address',
    source: 'Modest 2013 + Bond & Bergstrom 2006',
  };
}

export interface TownEmitterInput {
  readonly address: string;
  readonly areaM2: number;
  readonly population: number;
  readonly powerPerPersonW?: number;
  readonly ambientTemperatureK: number;
  readonly measured?: { readonly lampPowerW: number; readonly wasteHeatW: number };
  readonly nightLightingShare?: number;
  readonly lampTemperatureK?: number;
  readonly radioLeakageShare?: number;
  readonly beaconWatts?: number;
  readonly beaconAxis?: Vec3;
  readonly roofMaterial?: Material;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
  readonly normal?: Vec3;
}

export function townEmitter(r: TownEmitterInput): EmitterRecord {
  const areaM2 = Math.max(0, r.areaM2);
  const roof = r.roofMaterial ?? 'redRock';
  const roofOptics: SurfaceOptics = { form: 'material', material: roof, wetness: 0, roughness: 0.45 };
  const takesOptics: SurfaceOptics = {
    form: 'blend',
    parts: [
      { weight: 0.92, optics: roofOptics },
      { weight: 0.08, optics: { form: 'material', material: 'aluminium-metal', wetness: 0, roughness: 0.3 } },
    ],
    basis: 'extrapolated',
    source: 'Urban roof/street material mixture (stone/clay + 8% metal)',
  };

  const hasActivity = !!r.measured || r.population > 0 || (r.beaconWatts ?? 0) > 0 || (r.incidentIrradianceWm2 ?? 0) > 0;
  if (!hasActivity) {
    return {
      id: r.address,
      address: r.address,
      family: 'towns',
      areaM2,
      shape: { form: 'surface', ...(r.normal && { normal: r.normal }) },
      surfaces: [],
      takesOptics,
      takesSource: 'Urban roof/street material mixture (stone/clay + 8% metal)',
      darkBecause: 'Dark, because no settlement stands at this address (population = 0)',
      source: 'Oke 1982',
    };
  }

  const perPersonW = Math.max(0, r.powerPerPersonW ?? 2500);
  const civicPowerW = Math.max(0, r.population) * perPersonW;
  const lampShare = Math.min(0.25, Math.max(0, r.nightLightingShare ?? 0.015));
  const radioShare = Math.min(0.10, Math.max(0, r.radioLeakageShare ?? 2e-4));
  const nightLampPowerW = r.measured?.lampPowerW ?? civicPowerW * lampShare;
  const radioLeakageW = r.measured ? 0 : civicPowerW * radioShare;
  const wasteHeatW = r.measured?.wasteHeatW ?? Math.max(0, civicPowerW - nightLampPowerW - radioLeakageW);

  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);
  const visAlbedo = surfaceReflectanceAtNu(roof, lightSpeedUmS / 0.55).reflectance;
  const absorbedSolarW = areaM2 * incidentWm2 * (1 - visAlbedo);
  // source: First-Law urban energy balance (Oke 1982, QJRMS 108, 1 urban heat island).
  const ambientFluxWm2 = exitanceWm2(Math.max(10, r.ambientTemperatureK), 0.94);
  const townThermalFluxWm2 = areaM2 > 0 ? ambientFluxWm2 + (wasteHeatW + absorbedSolarW) / areaM2 : ambientFluxWm2;
  const townTempK = temperatureKFromFlux(townThermalFluxWm2, 0.94);

  const surfaces: SurfaceLayer[] = [];
  if (areaM2 > 0) {
    surfaces.push({
      name: 'Urban roofs, streets and waste heat',
      mechanism: 'Planck thermal radiation of built surfaces and anthropogenic waste heat',
      areaShare: 1,
      temperatureK: townTempK,
      optics: roofOptics,
      reflectsIncident: incidentWm2 > 0,
      reflectionName: 'Reflected light from roofs and paving',
      reflectionMechanism: 'Diffuse reflection from clay, stone, concrete and metal roofs',
      reflectionBasis: 'extrapolated',
      reflectionSource: 'makers/land/surfaces/materials.ts',
      basis: 'theory',
      source: 'Oke 1982 urban energy balance + makers/shared/light/material-law.ts',
    });
  }

  const excitedGroups: NonNullable<EmitterRecord['excitedGroups']>[number][] = [];
  if (nightLampPowerW > 0) {
    const lampK = Math.max(1800, r.lampTemperatureK ?? 3000);
    // source: Outdoor street/window lighting: ~80% warm continuum + 20% Na-D / LED 455 nm lines (Elvidge et al. 2010, Sensors 10, 3961).
    surfaces.push({
      name: 'Street and window lighting',
      mechanism: 'Upward artificial lamp continuum and sodium/LED emission peaks',
      powerDrivenW: 0.8 * nightLampPowerW,
      temperatureK: lampK,
      emissivityOverride: 1,
      optics: { form: 'constant', reflectance: 0, basis: 'measured', source: 'Elvidge et al. 2010' },
      basis: 'measured',
      source: 'Elvidge et al. 2010 night-light spectra',
    });
    const naHz = lightSpeedUmS / 0.5893;
    const ledBlueHz = lightSpeedUmS / 0.455;
    excitedGroups.push({
      name: 'Street and window lighting peaks',
      mechanism: 'High-pressure sodium 589 nm and white-LED 455 nm peaks',
      bands: [
        { form: 'line', name: 'High-pressure sodium 589 nm line', nuCenterHz: naHz, sigmaHz: naHz * 0.015, watts: 0.12 * nightLampPowerW, basis: 'measured', source: 'Elvidge et al. 2010' },
        { form: 'line', name: 'White-LED 455 nm blue pump peak', nuCenterHz: ledBlueHz, sigmaHz: ledBlueHz * 0.03, watts: 0.08 * nightLampPowerW, basis: 'measured', source: 'Elvidge et al. 2010' },
      ],
      temperatureK: lampK,
      basis: 'measured',
      source: 'Elvidge et al. 2010 night-light spectra',
    });
  }

  if (radioLeakageW > 0) {
    // source: Broadcast VHF/UHF TV, cellular and radar leakage over 30 MHz - 30 GHz (Sullivan et al. 1978, Science 199, 377).
    excitedGroups.push({
      name: 'Broadcast and radar radio leakage',
      mechanism: 'VHF/UHF communications, cellular and radar leakage above the ionosphere',
      bands: [{ form: 'log-flat-hz', name: 'VHF/UHF broadcast radio leakage', nuLoHz: 3e7, nuHiHz: 3e10, watts: radioLeakageW, basis: 'measured', source: 'Sullivan et al. 1978, Science 199, 377' }],
      basis: 'measured',
      source: 'Sullivan et al. 1978, Science 199, 377',
    });
  }

  if ((r.beaconWatts ?? 0) > 0) {
    excitedGroups.push({
      name: 'Directed 1420 MHz planetary beacon',
      mechanism: 'Narrowband dish transmission near the 21 cm water-hole frequency',
      bands: [radioBeaconBand(r.beaconWatts!)],
      shape: { form: 'aperture', axis: r.beaconAxis ?? [0, 0, 1], halfAngleRad: 0.01, bipolar: false },
      basis: 'theory',
      source: 'Cocconi & Morrison 1959, Nature 184, 844',
    });
  }

  return {
    id: r.address,
    address: r.address,
    family: 'towns',
    areaM2,
    shape: { form: 'surface', ...(r.normal && { normal: r.normal }) },
    surfaces,
    ...(incidentWm2 > 0 && { incident: { irradianceWm2: incidentWm2, starTemperatureK: r.incidentStarK ?? 5772 } }),
    excitedGroups,
    takesOptics,
    takesSource: 'Urban roof/street material mixture (stone/clay + 8% metal)',
    darkBecause: `Dark, because town '${r.address}' (${r.population} inhabitants, ${Math.round(townTempK)} K) produces no UV, X-ray or gamma-ray emission`,
    source: 'Oke 1982 + Elvidge et al. 2010',
  };
}

export interface RadiatorEmitterInput {
  readonly address: string;
  readonly radiatorOnly: true;
  readonly areaM2: number;
  readonly reactorPowerW: number;
  readonly radiatorTemperatureK: number;
}

export interface ShipEmitterInput {
  readonly address: string;
  readonly hullAreaM2: number;
  readonly hullMaterial: 'aluminium' | 'gold' | 'white-paint' | 'carbon' | 'solar-cell';
  readonly hullTemperatureK: number;
  readonly reactorPowerW: number;
  readonly radiatorTemperatureK: number;
  readonly driveKind?: 'none' | 'chemical' | 'fusion' | 'pion';
  readonly thrustPowerW?: number;
  readonly driveAxis?: Vec3;
  readonly searchlightLumens?: number;
  readonly radarWatts?: number;
  readonly incidentIrradianceWm2?: number;
  readonly incidentStarK?: number;
  readonly lines?: readonly LampLine[];
}

const HULL_MATERIALS: Readonly<Record<ShipEmitterInput['hullMaterial'], SurfaceMaterialId>> = {
  aluminium: 'aluminium-metal',
  gold: 'gold-metal',
  'white-paint': 'snow',
  carbon: 'lavaRock',
  'solar-cell': 'basalt',
};

function radiatorLayer(reactorPowerW: number, radiatorTemperatureK: number): readonly SurfaceLayer[] {
  if (!(reactorPowerW > 0 && radiatorTemperatureK > 0)) return [];
  // source: High-emissivity (epsilon = 0.92 carbon/oxide) droplet or panel radiators rejecting reactor waste heat P = eps * sigma * A * T^4.
  return [{
    name: 'Waste-heat radiator panels',
    mechanism: 'High-emissivity radiator panels rejecting onboard reactor/life-support heat',
    powerDrivenW: reactorPowerW,
    temperatureK: radiatorTemperatureK,
    emissivityOverride: 0.92,
    optics: { form: 'constant', reflectance: 0.08, basis: 'theory', source: 'First-Law radiator balance' },
    shape: { form: 'sphere' },
    basis: 'theory',
    source: 'First-Law radiator balance P = epsilon * sigma * A * T^4',
  }];
}

interface PlumePreset {
  readonly surface?: (thrustW: number, axis: readonly [number, number, number]) => SurfaceLayer;
  readonly excited?: (thrustW: number, axis: readonly [number, number, number]) => NonNullable<EmitterRecord['excitedGroups']>[number];
}

const PLUME_PRESETS: Readonly<Record<NonNullable<ShipEmitterInput['driveKind']>, PlumePreset>> = {
  none: {},
  chemical: {
    surface: (thrustW, axis) => ({
      name: 'Chemical rocket exhaust plume',
      mechanism: '3100 K H2O/CO2/soot nozzle and afterburning exhaust plume',
      powerDrivenW: 0.08 * thrustW,
      temperatureK: 3100,
      emissivityOverride: 1,
      optics: { form: 'constant', reflectance: 0, basis: 'measured', source: 'Sutton & Biblarz Rocket Propulsion Elements' },
      shape: { form: 'aperture', axis, halfAngleRad: 0.45, bipolar: false },
      basis: 'measured',
      source: 'Sutton & Biblarz Rocket Propulsion Elements plume radiation',
    }),
  },
  fusion: {
    excited: (thrustW, axis) => ({
      name: 'Magnetic-nozzle fusion plasma plume',
      mechanism: '2.5e7 K deuterium-helium3 bremsstrahlung exhaust cone',
      bands: [{ form: 'free-free', name: 'Fusion plasma bremsstrahlung', temperatureK: 2.5e7, watts: 0.04 * thrustW, basis: 'theory', source: 'core/physics/light/gas/freefree.ts' }],
      shape: { form: 'aperture', axis, halfAngleRad: 0.35, bipolar: false },
      temperatureK: 2.5e7,
      basis: 'theory',
      source: 'core/physics/light/gas/freefree.ts thermal bremsstrahlung',
    }),
  },
  pion: {
    // source: Proton-antiproton annihilation: ~38% neutral pions decaying to ~70-200 MeV gamma rays + e+e- 511 keV line (Kelner et al. 2006; E511).
    excited: (thrustW, axis) => {
      const line511Hz = E511 / H;
      const bands: readonly ExcitedSpectrum[] = [
        { form: 'log-normal-ev', name: 'pi0 -> 2gamma continuum', peakEv: 135e6, widthLn: 0.75, evLo: 5e6, evHi: 900e6, watts: 0.38 * thrustW, basis: 'theory', source: 'Kelner et al. 2006' },
        { form: 'line', name: 'Positron annihilation 511 keV line', nuCenterHz: line511Hz, sigmaHz: line511Hz * 2e-3, watts: 0.005 * thrustW, basis: 'theory', source: 'core/physics/light/gas/lines.ts E511' },
      ];
      return {
        name: 'Antimatter pion-decay gamma exhaust',
        mechanism: 'Proton-antiproton pi0 -> 2gamma ~135 MeV continuum and 511 keV line',
        bands,
        shape: { form: 'aperture', axis, halfAngleRad: 0.5, bipolar: false },
        basis: 'theory',
        source: 'Kelner et al. 2006 pi0 decay + core/physics/light/gas/lines.ts E511',
      };
    },
  },
};

export function shipEmitter(r: ShipEmitterInput | RadiatorEmitterInput): EmitterRecord {
  if ('radiatorOnly' in r) {
    return {
      id: r.address,
      address: r.address,
      family: 'ships',
      areaM2: r.areaM2,
      shape: { form: 'sphere' },
      surfaces: radiatorLayer(r.reactorPowerW, r.radiatorTemperatureK),
      takesMissing: 'radiator surface optics',
      darkBecause: 'Dark, because the radiator emits no power in this band.',
      source: 'First-Law radiator balance',
    };
  }

  const hullAreaM2 = Math.max(0, r.hullAreaM2);
  const mat = HULL_MATERIALS[r.hullMaterial];
  const hullOptics: SurfaceOptics = { form: 'material', material: mat, wetness: 0, roughness: 0.15 };
  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);
  const surfaces: SurfaceLayer[] = [];

  if (hullAreaM2 > 0 && r.hullTemperatureK > 0) {
    surfaces.push({
      name: `Craft hull thermal emission (${r.hullMaterial})`,
      mechanism: 'Kirchhoff hull thermal radiation modulated by metallic/coating emissivity',
      areaShare: 1,
      temperatureK: r.hullTemperatureK,
      optics: hullOptics,
      shape: { form: 'sphere' },
      basis: 'theory',
      source: 'core/physics/matter/substances/index.ts CRAFT + makers/shared/light/material-law.ts',
    });
  }

  if (incidentWm2 > 0 && hullAreaM2 > 0) {
    surfaces.push({
      name: 'Sunlit hull reflection',
      areaM2: hullAreaM2,
      temperatureK: 0,
      optics: hullOptics,
      reflectsIncident: true,
      reflectionName: 'Sunlit hull reflection',
      reflectionMechanism: 'Specular and diffuse reflection of starlight from spacecraft hull',
      reflectionBasis: 'extrapolated',
      reflectionSource: 'core/physics/matter/substances/index.ts CRAFT',
      shape: { form: 'sunlit-hemisphere' },
      source: 'core/physics/matter/substances/index.ts CRAFT',
    });
  }

  surfaces.push(...radiatorLayer(r.reactorPowerW, r.radiatorTemperatureK));
  const excitedGroups: NonNullable<EmitterRecord['excitedGroups']>[number][] = [];

  const thrustW = Math.max(0, r.thrustPowerW ?? 0);
  const preset = PLUME_PRESETS[r.driveKind ?? 'none'];
  if (thrustW > 0) {
    const axis = r.driveAxis ?? [0, 0, -1];
    if (preset.surface) surfaces.push(preset.surface(thrustW, axis));
    if (preset.excited) excitedGroups.push(preset.excited(thrustW, axis));
  }

  if ((r.searchlightLumens ?? 0) > 0) {
    // source: Carried lamp conversion ~100 lm/W at 5000 K LED/xenon (engine/light/carried-lamps.ts).
    surfaces.push({
      name: 'Docking and navigation searchlight',
      mechanism: '5000 K collimated spacecraft lamp beam',
      powerDrivenW: r.searchlightLumens! / 100,
      temperatureK: 5000,
      emissivityOverride: 1,
      optics: { form: 'constant', reflectance: 0, basis: 'measured', source: 'engine/light/carried-lamps.ts' },
      shape: { form: 'aperture', axis: [0, 0, 1], halfAngleRad: 0.2, bipolar: false },
      basis: 'measured',
      source: 'engine/light/carried-lamps.ts',
    });
  }

  for (const line of r.lines ?? []) {
    excitedGroups.push({
      name: line.name,
      mechanism: 'Lamp spectral line',
      bands: [{ form: 'line', name: line.name, nuCenterHz: line.nuCenterHz, sigmaHz: line.sigmaHz, watts: line.totalWatts, basis: 'theory', source: 'Installed lamp spectrum' }],
      shape: line.beam ? { form: 'aperture', axis: line.beam.axis, halfAngleRad: line.beam.halfAngleRad, bipolar: false } : { form: 'sphere' },
      basis: 'theory',
      source: 'Installed lamp spectrum',
    });
  }

  if ((r.radarWatts ?? 0) > 0) {
    excitedGroups.push({
      name: 'Navigation and rendezvous radar',
      mechanism: 'X-band 9.4 GHz coherent dish radar',
      bands: [{ form: 'line', name: 'X-band 9.4 GHz navigation radar', nuCenterHz: 9.4e9, sigmaHz: 5e6, watts: r.radarWatts!, basis: 'measured', source: 'Standard 9.4 GHz marine/spacecraft X-band radar' }],
      shape: { form: 'aperture', axis: [0, 0, 1], halfAngleRad: 0.05, bipolar: false },
      basis: 'measured',
      source: 'Standard 9.4 GHz marine/spacecraft X-band radar',
    });
  }

  return {
    id: r.address,
    address: r.address,
    family: 'ships',
    areaM2: hullAreaM2,
    shape: { form: 'sphere' },
    surfaces,
    ...(incidentWm2 > 0 && { incident: { irradianceWm2: incidentWm2, starTemperatureK: r.incidentStarK ?? 5772, areaFactor: 0.25 } }),
    excitedGroups,
    takesOptics: hullOptics,
    takesSource: 'makers/shared/light/material-law.ts spacecraft hull reflectance',
    darkBecause: `Dark, because coasting spacecraft '${r.address}' (${Math.round(r.hullTemperatureK)} K hull, ${Math.round(r.radiatorTemperatureK)} K radiator) emits no photons`,
    source: 'core/physics/matter/substances/index.ts CRAFT',
  };
}

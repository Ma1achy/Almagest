import { astronomicalUnitM, lightSpeedUmS, protonKg, solarLuminosityW } from '../../../../../core/physics/constants';
import { FULL_SPECTRUM_BAND, integrateBandWatts, planckRadianceSiWPerM2SrHz } from '../../../../../core/physics/light/spectrum/bands';
import { exitanceWm2, irradianceWm2, starIrradianceWm2, temperatureKFromFlux } from '../../../../../core/physics/light/stellar';
import type { Gases } from '../../../../../universe/systems/air/sea';
import { EARTH_KG, gravity } from '../../../../../universe/systems/record';
import type { GroundMean } from '../../../../land/planet-sites/living/gives';
import type { Material } from '../../../../land/surfaces/materials';
import type { Illuminant } from '../../records';
import { radioBeaconBand } from './catalog';
import { surfaceOpticsAtNu } from './optics';
import type { EmitterRecord, ExcitedSpectrum, SurfaceLayer, SurfaceOptics } from './record';

const MU0 = 4e-7 * Math.PI;
const PROTON_KG = protonKg;

// source: NASA Jupiter Fact Sheet, mass in kg.
export const JUPITER_KG = 1.898e27;
const SUN_W = solarLuminosityW;
const AU_M = astronomicalUnitM;

export type WorldMakeId = 'rock' | 'cloud' | 'sea' | 'ice' | 'neptune' | 'giant' | 'soot';

export interface WorldEmitterInput extends Illuminant {
  readonly address: string;
  readonly seed: number;
  readonly worldMake: WorldMakeId;
  readonly size?: 'small' | 'dwarf';
  readonly waterShare?: number;
  readonly massKg: number;
  readonly radiusM: number;
  readonly warmthK: number;
  readonly pressurePa: number;
  readonly rotationDayS: number;
  readonly ageGyr: number;
  readonly traceReflections?: boolean;
  readonly otherSuns?: readonly Illuminant[];
  readonly starAgeGyr?: number;
  readonly tidalHeatWm2?: number;
  readonly gases?: Gases;
  readonly ground?: GroundMean;
  readonly nightCityPowerW?: number;
  readonly cometActive?: boolean;
}

export interface SwarmEmitterInput {
  readonly measured?: { readonly starTotalW: number; readonly interceptedW: number; readonly temperatureK: number };
  readonly address: string;
  readonly coverageFraction: number;
  readonly orbitRadiusM: number;
  readonly starTemperatureK: number;
  readonly starRadiusM: number;
  readonly panelReflectanceVis?: number;
  readonly panelEmissivityIr?: number;
  readonly beaconWatts?: number;
}

interface WorldSurfaceDefaults {
  readonly baseMaterial: (warmthK: number) => Material;
  readonly giantLike: boolean;
  readonly internalHeat: boolean;
  readonly cloudReflectance?: number;
  readonly seaShare?: number;
  readonly defaultCh4?: number;
  readonly stormFlashW?: number;
  readonly dipoleScale?: number;
}

const WORLD_SURFACE_DEFAULTS: Readonly<Record<WorldMakeId, WorldSurfaceDefaults>> = {
  ice: { baseMaterial: () => 'oldIce', giantLike: false, internalHeat: false },
  sea: { baseMaterial: w => (w < 268 ? 'seaIce' : 'soil'), giantLike: false, internalHeat: false, seaShare: 0.7 },
  cloud: { baseMaterial: () => 'snow', giantLike: true, internalHeat: false, cloudReflectance: 0.72, defaultCh4: 0 },
  giant: { baseMaterial: () => 'snow', giantLike: true, internalHeat: true, cloudReflectance: 0.50, defaultCh4: 0.002, stormFlashW: 4e9, dipoleScale: 1 },
  neptune: { baseMaterial: () => 'snow', giantLike: true, internalHeat: true, cloudReflectance: 0.50, defaultCh4: 0.02, stormFlashW: 5e7, dipoleScale: 0.3 },
  soot: { baseMaterial: () => 'lavaRock', giantLike: false, internalHeat: false },
  rock: { baseMaterial: w => (w > 1000 ? 'lavaRock' : 'basalt'), giantLike: false, internalHeat: false },
};

// source: Giant planet Kelvin-Helmholtz internal heat flux (Jupiter ~5.4 W m^-2 at 4.5 Gyr, scaling as M^1.6 / age^1.2; kinds/cosmos/aurora/magnetism.ts).
const giantCoolingW = (r: Pick<WorldEmitterInput, 'massKg' | 'ageGyr'>) =>
  3.35e17 * Math.pow(r.massKg / JUPITER_KG, 1.6) * Math.pow(4.5 / Math.max(r.ageGyr, 0.1), 1.2);

// source: ESTIMATE, the mean ground of 106 icy, 198 small and sooty, 45 dwarf, 28 aired and 16 airless rocky worlds and 3 of lava, weighed by session/deep-field/ground-mean.ts; within a class most send back within a tenth of this
const USUAL_GROUND = {
  ice: { 'old ice': .74, 'ice stain': .26 },
  soot: { basalt: .37, 'dark sand': .25, dust: .24, 'stained soil': .14 },
  small: { 'dark sand': .33, dust: .32, 'stained soil': .18, basalt: .17 },
  dwarf: { 'dark sand': .5, 'stained soil': .38, basalt: .12 },
  aired: { dust: .54, 'dark sand': .22, basalt: .19, 'stained soil': .05 },
  airless: { highland: .77, 'lunar plain': .09, 'titanium plain': .04, 'young highland': .1 },
  lava: { 'lava rock': .61, 'hot basalt': .22, 'black lava crust': .13, basalt: .02, 'sulphur ash': .02 },
} as const satisfies Readonly<Record<string, Readonly<Record<string, number>>>>;
// source: engine/simulate/worlds/grown.ts groundLaw, airless ground stays as the impacts left it
const AIRLESS_PA = 50, MOLTEN_K = 1000;
// source: measured, of 263 rocky worlds without a sea of their own 255 are told right whether a shell of ice covers them
const SHELL_WATER = .001, SHELL_BELOW_K = 260;
function usualGround({ worldMake, size, waterShare = 0, warmthK, pressurePa }: WorldEmitterInput): Readonly<Record<string, number>> | undefined {
  if (worldMake === 'soot') return USUAL_GROUND.soot;
  if (worldMake !== 'rock' && worldMake !== 'ice') return undefined;
  if (size === 'small') return USUAL_GROUND.small;
  if (worldMake === 'ice' || waterShare > SHELL_WATER && warmthK < SHELL_BELOW_K) return USUAL_GROUND.ice;
  return USUAL_GROUND[size === 'dwarf' ? 'dwarf' : warmthK > MOLTEN_K ? 'lava' : pressurePa < AIRLESS_PA ? 'airless' : 'aired'];
}

function worldOpticsOf(r: WorldEmitterInput): SurfaceOptics {
  const def = WORLD_SURFACE_DEFAULTS[r.worldMake];
  const ch4 = r.gases?.ch4 ?? def.defaultCh4 ?? 0, usual = usualGround(r);
  const shares = r.ground ? r.ground.substances.map(({ id, share }) => [id, share] as const) : usual && Object.entries(usual);
  return {
    form: 'world-surface',
    baseMaterial: def.baseMaterial(r.warmthK),
    ground: shares && { form: 'blend', source: r.ground ? 'The shares of the ground of this world' : 'The usual ground of worlds of this kind', parts: shares.map(([substanceId, weight]) => ({ weight, optics: { form: 'substance', substanceId } })) },
    giantLike: def.giantLike,
    cloudReflectance: def.cloudReflectance,
    seaShare: r.ground?.seaShare ?? def.seaShare,
    gases: r.gases,
    pressurePa: r.pressurePa,
    ch4Dip: ch4 > 0 ? 0.45 : 0.85,
  };
}

// source: Day-night temperature swing adapted from kinds/land/planet/living/ground/heat.ts swing(p).
function dayNightTemperatures(r: WorldEmitterInput, optics: SurfaceOptics, subsolarWm2: number): {
  readonly dayK: number;
  readonly nightK: number;
} {
  const def = WORLD_SURFACE_DEFAULTS[r.worldMake];
  const grav = Math.max(0.05, gravity({ mass: r.massKg, radius: r.radiusM }));
  const giantInternalW = def.internalHeat ? giantCoolingW(r) : 0;
  const internalFluxWm2 =
    (r.tidalHeatWm2 ?? 0) + (giantInternalW > 0 ? giantInternalW / (4 * Math.PI * r.radiusM * r.radiusM) : 0);

  const bondAlbedo = surfaceOpticsAtNu(optics, lightSpeedUmS / 0.55).reflected;
  const totalMeanWm2 = 0.25 * (1 - bondAlbedo) * subsolarWm2 + internalFluxWm2;
  const eqMeanK = totalMeanWm2 > 0 ? temperatureKFromFlux(totalMeanWm2, 0.95) : r.warmthK;
  const baseMeanK = Math.max(r.warmthK, eqMeanK);

  if (def.internalHeat) {
    const hotSwing = Math.min(280, 0.18 * Math.max(0, baseMeanK - 400));
    const dayK = baseMeanK + hotSwing;
    const nightK = Math.pow(Math.max(30 ** 4, 2 * baseMeanK ** 4 - dayK ** 4), 0.25);
    return { dayK, nightK };
  }

  const damp = 1 + Math.pow(r.pressurePa / grav / 80, 0.55);
  const dayFactor = Math.min(3, Math.pow(Math.max(600, r.rotationDayS) / 86400, 0.25));
  const halfSwing = Math.min(0.45 * baseMeanK, (140 / damp) * dayFactor * (def.seaShare ? 1.0 : 1.25));
  const nightK = Math.max(15, baseMeanK - halfSwing);
  const dayK = Math.pow(Math.max(nightK ** 4, 2 * baseMeanK ** 4 - nightK ** 4), 0.25);
  return { dayK, nightK };
}

// source: Planetary magnetic dynamo & solar-wind magnetospheric auroral/radio coupling (kinds/cosmos/aurora/magnetism.ts + Zarka 1998 radiometric Bode law).
function magnetospherePowers(r: WorldEmitterInput, subsolarWm2: number): {
  readonly surfaceFieldT: number;
  readonly auroralUvOptW: number;
  readonly auroralXrayW: number;
  readonly cyclotronRadioW: number;
  readonly cyclotronMaxHz: number;
} {
  const def = WORLD_SURFACE_DEFAULTS[r.worldMake];
  let surfaceFieldT = 0;
  if (def.internalHeat) {
    const lumIntW = giantCoolingW(r);
    surfaceFieldT =
      4.2e-4 *
      Math.pow((r.massKg / JUPITER_KG) * (lumIntW / 3.35e17) ** 2 * (7.149e7 / r.radiusM) ** 7, 1 / 6) *
      (def.dipoleScale ?? 1);
  } else {
    const coreFlux = 0.03 * Math.sqrt(r.massKg / EARTH_KG) * Math.pow(4.5 / Math.max(r.ageGyr, 0.3), 1.2) - 0.012;
    if (coreFlux > 0 && r.rotationDayS < 60 * 86400) {
      surfaceFieldT = (Math.sqrt(2 * MU0 * 0.63 * Math.cbrt(1.1e4) * Math.pow(coreFlux, 2 / 3)) / 3.5) * 0.55;
    }
  }
  if (!(surfaceFieldT > 1e-7) || !(r.starDistanceM > 0)) {
    return { surfaceFieldT: 0, auroralUvOptW: 0, auroralXrayW: 0, cyclotronRadioW: 0, cyclotronMaxHz: 0 };
  }
  const youngWind = Math.min(60, Math.pow(4.6 / Math.max(r.starAgeGyr ?? 4.6, 0.1), 1.5));
  const vWindMS = 4.3e5;
  const nWindM3 = (6.5e6 * youngWind * subsolarWm2) / irradianceWm2(SUN_W, AU_M);
  const pWindPa = PROTON_KG * nWindM3 * vWindMS * vWindMS;
  const magnetopauseRadii = Math.pow(2.88 * surfaceFieldT, 1 / 3) / Math.pow(2 * MU0 * Math.max(pWindPa, 1e-18), 1 / 6);
  if (magnetopauseRadii <= 1.05) {
    return { surfaceFieldT: 0, auroralUvOptW: 0, auroralXrayW: 0, cyclotronRadioW: 0, cyclotronMaxHz: 0 };
  }
  const windKineticW = 0.5 * PROTON_KG * nWindM3 * vWindMS ** 3 * Math.PI * (magnetopauseRadii * r.radiusM) ** 2;
  // source: Polar electron gyrofrequency f_ce = 28 GHz/T * (2 * B_eq).
  const cyclotronMaxHz = 2.799249e10 * (2 * surfaceFieldT);
  return {
    surfaceFieldT,
    auroralUvOptW: 2.5e-3 * windKineticW,
    auroralXrayW: 3e-6 * windKineticW,
    cyclotronRadioW: 2e-5 * windKineticW,
    cyclotronMaxHz,
  };
}

function nightCityLayer(nightCityPowerW: number): SurfaceLayer {
  return {
    name: 'Nightside settlement lights',
    mechanism: 'Upward artificial lighting escaping nightside cities',
    powerDrivenW: nightCityPowerW,
    temperatureK: 3200,
    emissivityOverride: 1,
    optics: { form: 'constant', reflectance: 0, basis: 'theory', source: 'Nightside civilisation lamp leakage' },
    shape: { form: 'shaded-hemisphere' },
    basis: 'theory',
    source: 'Nightside civilisation lamp leakage',
  };
}

export function withNightCityPower(record: EmitterRecord, nightCityPowerW: number): EmitterRecord {
  const kept = (record.surfaces ?? []).filter(layer => layer.name !== 'Nightside settlement lights');
  return {
    ...record,
    surfaces: nightCityPowerW > 0 ? [...kept, nightCityLayer(nightCityPowerW)] : kept,
  };
}

// source: OURS, where the air of a world is drawn its clouds are in it, and what lies under them sends back by itself
export function underItsClouds(record: EmitterRecord): EmitterRecord | undefined {
  const clouded = ({ optics }: SurfaceLayer) => optics.form === 'world-surface' && !optics.giantLike && !!optics.seaShare && optics.pressurePa > 0;
  return record.surfaces?.some(clouded) ? { ...record, surfaces: record.surfaces.map(layer => clouded(layer) ? { ...layer, optics: { ...layer.optics, pressurePa: 0 } as SurfaceOptics } : layer) } : undefined;
}

export function withoutIncidentReflection(record: EmitterRecord): EmitterRecord {
  if (!record.surfaces?.some(layer => layer.reflectsIncident)) return record;
  return {
    ...record,
    surfaces: record.surfaces.map(layer => (layer.reflectsIncident ? { ...layer, reflectsIncident: false } : layer)),
  };
}

export function worldEmitter(r: WorldEmitterInput): EmitterRecord {
  const def = WORLD_SURFACE_DEFAULTS[r.worldMake];
  const globeAreaM2 = 4 * Math.PI * r.radiusM * r.radiusM;
  const hemisphereAreaM2 = 2 * Math.PI * r.radiusM * r.radiusM;
  const optics = worldOpticsOf(r);
  const suns = [r, ...(r.otherSuns ?? [])].map(sun => ({
    starTemperatureK: sun.starTemperatureK,
    irradianceWm2: sun.starDistanceM > 0 ? starIrradianceWm2(sun.starRadiusM, sun.starTemperatureK, sun.starDistanceM) : 0,
  }));
  const subsolarFluxWm2 = suns.reduce((sum, sun) => sum + sun.irradianceWm2, 0);
  const { dayK, nightK } = dayNightTemperatures(r, optics, subsolarFluxWm2);

  const surfaces: SurfaceLayer[] = [
    {
      name: 'Dayside thermal emission',
      mechanism: 'Planck thermal radiation of solar-heated dayside hemisphere',
      areaM2: hemisphereAreaM2,
      temperatureK: dayK,
      optics,
      reflectsIncident: !r.traceReflections && subsolarFluxWm2 > 0,
      reflectionName: 'Dayside reflected starlight',
      reflectionMechanism: 'Wavelength-dependent spherical albedo of clouds, air, sea and regolith',
      reflectionBasis: 'theory',
      reflectionSource: 'makers/shared/light/material-law.ts + Schmitt et al. 1991 X-ray scattering',
      shape: { form: 'sunlit-hemisphere' },
      basis: 'theory',
      source: 'kinds/land/planet/living/ground/heat.ts + core/physics/light/spectrum/domain.ts planck',
    },
    {
      name: 'Nightside thermal emission',
      mechanism: def.internalHeat
        ? 'Nightside thermal infrared sustained by Kelvin-Helmholtz internal heat'
        : 'Planck thermal radiation of cooling nightside hemisphere',
      areaM2: hemisphereAreaM2,
      temperatureK: nightK,
      optics,
      shape: { form: 'shaded-hemisphere' },
      basis: 'theory',
      source: 'engine/simulate/worlds/light/heat.ts + kinds/land/planet/living/ground/heat.ts',
    },
  ];

  if ((r.nightCityPowerW ?? 0) > 0) {
    surfaces.push(nightCityLayer(r.nightCityPowerW!));
  }

  const stormFlashW = def.stormFlashW ?? (r.pressurePa > 20000 && def.seaShare ? 5e7 : 0);
  if (stormFlashW > 0) {
    // source: Convective storm lightning flashes (9500 K optical plasma, kinds/land/planet/giants/night.ts).
    surfaces.push({
      name: 'Nightside storm lightning',
      mechanism: '9500 K convective storm lightning plasma flashes',
      powerDrivenW: stormFlashW,
      temperatureK: 9500,
      emissivityOverride: 1,
      optics: { form: 'constant', reflectance: 0, basis: 'measured', source: 'kinds/land/planet/giants/night.ts flashOf' },
      shape: { form: 'shaded-hemisphere' },
      basis: 'measured',
      source: 'kinds/land/planet/giants/night.ts flashOf',
    });
  }

  const excitedGroups: NonNullable<EmitterRecord['excitedGroups']>[number][] = [];
  const mag = magnetospherePowers(r, subsolarFluxWm2);
  if (mag.surfaceFieldT > 0) {
    const auroraBands: readonly ExcitedSpectrum[] = def.internalHeat
      ? [
          { form: 'line', name: 'H2 Lyman/Werner FUV aurora', nuCenterHz: lightSpeedUmS / 0.125, sigmaHz: 2e14, watts: 0.75 * mag.auroralUvOptW, basis: 'measured', source: 'kinds/cosmos/aurora/magnetism.ts' },
          { form: 'line', name: 'H-alpha auroral oval', nuCenterHz: lightSpeedUmS / 0.6563, sigmaHz: 5e11, watts: 0.18 * mag.auroralUvOptW, basis: 'measured', source: 'kinds/cosmos/aurora/magnetism.ts' },
          { form: 'line', name: 'H3+ 3.4 um IR aurora', nuCenterHz: lightSpeedUmS / 3.42, sigmaHz: 4e12, watts: 0.07 * mag.auroralUvOptW, basis: 'measured', source: 'kinds/cosmos/aurora/magnetism.ts' },
          { form: 'exp-ev', name: 'Auroral soft X-rays', evLo: 150, evHi: 3000, scaleEv: 450, watts: mag.auroralXrayW, basis: 'measured', source: 'kinds/cosmos/aurora/magnetism.ts' },
        ]
      : [
          { form: 'line', name: '[O I] 557.7 nm aurora', nuCenterHz: lightSpeedUmS / 0.5577, sigmaHz: 4e11, watts: 0.45 * mag.auroralUvOptW, basis: 'measured', source: 'kinds/cosmos/aurora/magnetism.ts' },
          { form: 'line', name: 'N2 LBH FUV aurora', nuCenterHz: lightSpeedUmS / 0.145, sigmaHz: 1.5e14, watts: 0.40 * mag.auroralUvOptW, basis: 'measured', source: 'kinds/cosmos/aurora/magnetism.ts' },
          { form: 'line', name: '[O I] 630.0 nm red aurora', nuCenterHz: lightSpeedUmS / 0.630, sigmaHz: 4e11, watts: 0.15 * mag.auroralUvOptW, basis: 'measured', source: 'kinds/cosmos/aurora/magnetism.ts' },
          { form: 'exp-ev', name: 'Auroral soft X-rays', evLo: 150, evHi: 3000, scaleEv: 450, watts: mag.auroralXrayW, basis: 'measured', source: 'kinds/cosmos/aurora/magnetism.ts' },
        ];
    excitedGroups.push({
      name: 'Auroral oval UV, optical and soft X-ray emission',
      mechanism: 'Magnetospheric electron precipitation and heavy-ion charge-exchange aurora',
      bands: auroraBands,
      shape: { form: 'aperture', axis: [0, 0, 1], halfAngleRad: 0.55, bipolar: true },
      basis: 'measured',
      source: 'kinds/cosmos/aurora/magnetism.ts ovalOf + kinds/land/planet/giants/night.ts auroraOf',
    });

    const radioLoHz = Math.max(1e4, 0.01 * mag.cyclotronMaxHz);
    if (mag.cyclotronMaxHz > radioLoHz) {
      excitedGroups.push({
        name: 'Auroral cyclotron maser radio emission',
        mechanism: 'Coherent electron-cyclotron maser instability up to polar gyrofrequency',
        bands: [{ form: 'log-flat-hz', name: 'Auroral cyclotron maser', nuLoHz: radioLoHz, nuHiHz: mag.cyclotronMaxHz, watts: mag.cyclotronRadioW, basis: 'measured', source: 'Zarka 1998, JGR 103, 20159' }],
        shape: { form: 'aperture', axis: [0, 0, 1], halfAngleRad: 0.65, bipolar: true },
        basis: 'measured',
        source: 'Zarka 1998, JGR 103, 20159 radiometric Bode law',
      });
    }
  }

  if (r.cometActive && subsolarFluxWm2 > 10) {
    // source: Solar-wind heavy-ion charge-exchange soft X-rays from comet coma (Lisse et al. 1996, Science 274, 205).
    const comaXrayW = 4e8 * (subsolarFluxWm2 / 1361) * Math.min(4, (r.radiusM / 2000) ** 2);
    excitedGroups.push({
      name: 'Coma solar-wind charge-exchange X-rays',
      mechanism: 'Highly ionised O7+/C6+ solar-wind charge transfer on outgassed water/CO coma',
      bands: [{ form: 'flat-ev', name: 'Coma CX soft X-rays', evLo: 150, evHi: 1200, watts: comaXrayW, basis: 'measured', source: 'Lisse et al. 1996, Science 274, 205' }],
      shape: { form: 'sphere' },
      basis: 'measured',
      source: 'Lisse et al. 1996, Science 274, 205',
    });
  }

  return {
    id: r.address,
    address: r.address,
    family: 'worlds-day-night',
    seed: r.seed,
    areaM2: globeAreaM2,
    shape: { form: 'sphere' },
    surfaces,
    ...(subsolarFluxWm2 > 0 && {
      incident: {
        irradianceWm2: suns[0]!.irradianceWm2,
        starTemperatureK: suns[0]!.starTemperatureK,
        additionalSuns: suns.slice(1),
        areaFactor: 0.5,
      },
    }),
    excitedGroups,
    takesOptics: optics,
    takesSource: 'Planetary cross-section spherical albedo + Kirchhoff absorption',
    darkBecause: `Dark, because world '${r.address}' (T_day = ${Math.round(dayK)} K, T_night = ${Math.round(nightK)} K) produces no high-energy gamma-ray photons`,
    source: 'kinds/land/planet/living/ground/heat.ts + kinds/cosmos/aurora/magnetism.ts',
  };
}

function panelOpticsOf(r: SwarmEmitterInput): SurfaceOptics {
  return {
    form: 'two-band',
    visibleReflectance: Math.min(0.95, Math.max(0, r.panelReflectanceVis ?? 0.04)),
    irEmissivity: Math.min(1, Math.max(0.05, r.panelEmissivityIr ?? 0.96)),
    transitionUm: [2.2, 5.0],
    basis: 'theory',
    source: 'Wright et al. 2014 ApJ 792, 26 AGENT Dyson-swarm collector optics',
  };
}

// source: Wright et al. 2014 (ApJ 792, 26) AGENT Dyson swarm radiative equilibrium; two-sided collector radiating area f*(2 - f)*4*pi*R^2.
export function swarmEquilibrium(r: SwarmEmitterInput): {
  readonly starTotalW: number;
  readonly absorbedW: number;
  readonly radiatingAreaM2: number;
  readonly collectorTempK: number;
} {
  if (r.measured) {
    const { starTotalW, interceptedW, temperatureK } = r.measured;
    return { starTotalW, absorbedW: interceptedW, collectorTempK: temperatureK, radiatingAreaM2: interceptedW / exitanceWm2(temperatureK) };
  }
  const f = Math.min(1, Math.max(0, r.coverageFraction));
  const starAreaM2 = 4 * Math.PI * r.starRadiusM * r.starRadiusM;
  const panel = panelOpticsOf(r);

  const starSpecWPerHz = (nuHz: number) => Math.PI * starAreaM2 * planckRadianceSiWPerM2SrHz(nuHz, r.starTemperatureK);
  const starTotalW = integrateBandWatts(FULL_SPECTRUM_BAND, starSpecWPerHz).watts;
  if (!(f > 0) || !(starTotalW > 0)) {
    return { starTotalW, absorbedW: 0, radiatingAreaM2: 0, collectorTempK: 0 };
  }

  const absorbedW = integrateBandWatts(
    FULL_SPECTRUM_BAND,
    nuHz => f * surfaceOpticsAtNu(panel, nuHz).emissivity * starSpecWPerHz(nuHz),
  ).watts;

  const radiatingAreaM2 = f * (2 - f) * 4 * Math.PI * r.orbitRadiusM * r.orbitRadiusM;
  let loK = 2.7;
  let hiK = Math.max(1000, r.starTemperatureK);
  for (let iter = 0; iter < 46; iter++) {
    const midK = 0.5 * (loK + hiK);
    const emittedW = integrateBandWatts(
      FULL_SPECTRUM_BAND,
      nuHz => radiatingAreaM2 * Math.PI * surfaceOpticsAtNu(panel, nuHz).emissivity * planckRadianceSiWPerM2SrHz(nuHz, midK),
    ).watts;
    if (emittedW < absorbedW) loK = midK;
    else hiK = midK;
  }
  return { starTotalW, absorbedW, radiatingAreaM2, collectorTempK: 0.5 * (loK + hiK) };
}

export function swarmEmitter(r: SwarmEmitterInput): EmitterRecord {
  const f = Math.min(1, Math.max(0, r.coverageFraction));
  const shellAreaM2 = 4 * Math.PI * r.orbitRadiusM * r.orbitRadiusM;
  const panel = panelOpticsOf(r);
  const screenOptics: SurfaceOptics = {
    form: 'screen',
    coverageShare: f,
    panel,
    source: 'Geometric covering fraction f of orbital collector swarm',
  };

  if (!(f > 0) && !((r.beaconWatts ?? 0) > 0)) {
    return {
      id: r.address,
      address: r.address,
      family: 'swarms',
      areaM2: shellAreaM2,
      shape: { form: 'sphere' },
      surfaces: [],
      takesOptics: screenOptics,
      takesSource: 'Geometric covering fraction f of orbital collector swarm',
      darkBecause: 'Dark, because no orbital collector swarm has been built around this star (coverage = 0)',
      source: 'Wright et al. 2014',
    };
  }

  const eq = swarmEquilibrium(r);
  const starAreaM2 = 4 * Math.PI * r.starRadiusM * r.starRadiusM;
  const surfaces: SurfaceLayer[] = [];

  if (f > 0 && eq.collectorTempK > 0) {
    surfaces.push({
      name: 'Collector swarm waste-heat thermal radiation',
      mechanism: 'First-Law Planck thermal re-radiation of intercepted starlight at collector equilibrium temperature',
      areaM2: eq.radiatingAreaM2,
      temperatureK: eq.collectorTempK,
      optics: panel,
      basis: 'theory',
      source: 'Wright et al. 2014 ApJ 792, 26 AGENT Dyson-swarm formalism',
    });
    surfaces.push({
      name: 'Collector panel reflected starlight',
      areaM2: starAreaM2,
      temperatureK: 0,
      optics: panel,
      reflectsIncident: true,
      reflectionName: 'Collector panel reflected starlight',
      reflectionMechanism: 'Residual reflection from photovoltaic/thermal collector surfaces',
      reflectionBasis: 'theory',
      reflectionSource: 'Solar-cell coverglass reflection (core/physics/matter/substances/index.ts solar cell)',
      source: 'Wright et al. 2014',
    });
  }

  const excitedGroups = (r.beaconWatts ?? 0) > 0
    ? [{
        name: 'Swarm telemetry radio beacon',
        mechanism: 'Narrowband 1420 MHz swarm coordination and beacon signal',
        bands: [{ ...radioBeaconBand(r.beaconWatts!), name: 'Swarm 1420 MHz coordination/telemetry beacon', sigmaHz: 2e3 }],
        basis: 'theory' as const,
        source: 'Cocconi & Morrison 1959',
      }]
    : [];

  return {
    id: r.address,
    address: r.address,
    family: 'swarms',
    areaM2: eq.radiatingAreaM2 || shellAreaM2,
    shape: { form: 'sphere' },
    surfaces,
    ...(f > 0 && { incident: { irradianceWm2: f * exitanceWm2(r.starTemperatureK), starTemperatureK: r.starTemperatureK } }),
    excitedGroups,
    takesOptics: screenOptics,
    takesSource: 'Geometric covering fraction f of orbital collector swarm',
    darkBecause: `Dark, because orbital collector swarm (${Math.round(eq.collectorTempK)} K) and host star (${Math.round(r.starTemperatureK)} K) emit zero photons`,
    source: 'Wright et al. 2014 ApJ 792, 26',
  };
}

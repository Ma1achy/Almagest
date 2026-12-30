import { stefanWm2K4 } from '../../../core/physics/constants';
import { byName, draw } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import { seconds, steps, type Moment } from '../../../universe/time/clock';
import { BASALT, emissivity } from '../../land/terrain/planet-lava/thermal';
import type { Vec3 } from '../light/records';
import { coolingSkinAt } from '../light/adapters/emit/course';
import type { EmitterRecord, EmitterShape, VolumeLayer } from '../light/adapters/emit/record';

export interface LavaFormParams {
  readonly address: string;
  readonly seed: number;
  readonly areaM2: number;
  readonly startMoment: Moment;
  readonly endMoment?: Moment;
  readonly eruptK?: number;
  readonly solidusK?: number;
  readonly ambientK?: number;
  readonly transferWm2K?: number;
  readonly overturnPeriodS?: number;
  readonly initialCrackShare?: number;
  readonly waterDepthM?: number;
  readonly skylightRadiusM?: number;
  readonly roofThicknessM?: number;
  readonly fountainHeightM?: number;
  readonly ashPlumeTauV?: number;
  readonly normal?: Vec3;
}

export interface LavaFault {
  readonly kind: 'invalid-lava-parameter';
  readonly parameter: string;
  readonly value: number;
  readonly expected: string;
}

export interface LavaCoolingSnapshot {
  readonly ageS: number;
  readonly crustTemperatureK: number;
  readonly coreTemperatureK: number;
  readonly crustThicknessM: number;
  readonly crackShare: number;
}

export function lavaCoolingStateAt(params: LavaFormParams, moment: Moment): LavaCoolingSnapshot {
  const eruptK = params.eruptK ?? BASALT.erupt;
  const solidusK = params.solidusK ?? BASALT.solidus;
  const ambientK = params.ambientK ?? 295;
  // source: Air convective cooling ~50 W/m^2/K (planet-lava/thermal.ts); underwater boiling quench ~1500 W/m^2/K (Gregg & Fink 1995).
  const transferWm2K = params.transferWm2K ?? (params.waterDepthM && params.waterDepthM > 0 ? 1500 : 50);
  const rawAgeS = seconds(moment - params.startMoment);
  if (rawAgeS < 0) {
    return { ageS: rawAgeS, crustTemperatureK: ambientK, coreTemperatureK: ambientK, crustThicknessM: 0, crackShare: 0 };
  }

  const coolingAfterEndS = params.endMoment !== undefined && moment > params.endMoment
    ? seconds(moment - params.endMoment)
    : 0;
  const periodS = coolingAfterEndS > 0 ? 0 : params.overturnPeriodS ?? 0;
  const plateAgeS = periodS > 0
    ? 10 + (rawAgeS % periodS)
    : coolingAfterEndS > 0
      ? Math.max(10, coolingAfterEndS)
      : Math.max(0.1, rawAgeS);
  const skin = coolingSkinAt(plateAgeS, eruptK, solidusK, ambientK, transferWm2K);

  const initialCrack = params.initialCrackShare ?? 0.35;
  const crackDecay = 1 / (1 + skin.crustThicknessM / 0.045);
  const sustainFloor = periodS > 0 ? 0.04 + 0.04 * draw(byName(params.seed, 'part', 'overturn'), 'lava.crack') : 0;
  const crackShare = Math.min(1, Math.max(sustainFloor, initialCrack * crackDecay));

  // source: Interior core cools on the conductive diffusion time of the crust; active lakes keep molten upwelling near eruptK.
  const coreAgeS = periodS > 0 ? Math.min(25, plateAgeS * 0.05) : Math.max(0.1, plateAgeS * 0.04);
  const coreTempK = periodS > 0 ? eruptK - 25 : coolingSkinAt(coreAgeS, eruptK, solidusK, ambientK, transferWm2K * 0.35).temperatureK;

  return {
    ageS: rawAgeS,
    crustTemperatureK: skin.temperatureK,
    coreTemperatureK: Math.max(skin.temperatureK, coreTempK),
    crustThicknessM: skin.crustThicknessM,
    crackShare,
  };
}

export function buildLavaEmitter(
  params: LavaFormParams,
  moment: Moment,
  label = 'Cooling lava surface',
): Result<EmitterRecord, LavaFault> {
  if (!(params.areaM2 > 0 && Number.isFinite(params.areaM2))) {
    return failed({ kind: 'invalid-lava-parameter', parameter: 'areaM2', value: params.areaM2, expected: 'positive area in m^2' });
  }
  const snap = lavaCoolingStateAt(params, moment);
  const normal = params.normal ?? [0, 0, 1];
  const shape: EmitterShape =
    params.skylightRadiusM && params.roofThicknessM
      ? {
          form: 'aperture',
          axis: normal,
          halfAngleRad: Math.min(Math.PI / 2, Math.atan2(params.skylightRadiusM, Math.max(0.05, params.roofThicknessM))),
          bipolar: false,
        }
      : { form: 'surface', normal };

  const eruptK = params.eruptK ?? BASALT.erupt;
  const solidusK = params.solidusK ?? BASALT.solidus;
  const ambientK = params.ambientK ?? 295;
  const transferWm2K = params.transferWm2K ?? (params.waterDepthM && params.waterDepthM > 0 ? 1500 : 50);

  const volumes: VolumeLayer[] = [];
  if (params.waterDepthM && params.waterDepthM > 0) {
    volumes.push({
      name: 'Overlying seawater column above pillow lava',
      mechanism: 'Water absorption and scattering attenuating red/IR pillow-lava glow',
      thicknessM: params.waterDepthM,
      temperatureK: ambientK,
      attenuatesBelow: true,
      optics: { form: 'water-column', siltGM3: 1.5, source: 'Pope & Fry 1997 seawater column' },
      basis: 'measured',
      source: 'Pope & Fry 1997',
    });
  }

  if (params.fountainHeightM && params.fountainHeightM > 0 && snap.ageS >= 0) {
    // source: Ballistic lava-fountain clot cloud optical depth and incandescent thermal emission (makers/land/terrain/lava-places/fountain.ts).
    const clotTempK = Math.max(950, eruptK - 70);
    volumes.push({
      name: 'Incandescent lava fountain clots and embers',
      mechanism: 'Ballistic incandescent silicate clots glowing at 1350-1440 K',
      areaM2: Math.max(1, params.areaM2 * 0.25),
      thicknessM: params.fountainHeightM,
      temperatureK: clotTempK,
      shape: { form: 'sphere' },
      optics: { form: 'constant-slab', kappaAbsPerM: 0.12, kappaScaPerM: 0.02, asymmetryG: 0.3, source: 'makers/land/terrain/lava-places/fountain.ts clot density' },
      basis: 'measured',
      source: 'makers/land/terrain/lava-places/fountain.ts + planet-lava/thermal.ts',
    });
  }

  const crustEps = emissivity(snap.crustTemperatureK, { ...BASALT, erupt: eruptK, solidus: solidusK });
  const coreEps = emissivity(snap.coreTemperatureK, { ...BASALT, erupt: eruptK, solidus: solidusK });

  const record: EmitterRecord = {
    id: params.address,
    address: params.address,
    label,
    family: 'fires',
    seed: params.seed,
    areaM2: params.areaM2,
    shape,
    course: {
      form: 'composite',
      courses: [
        {
          form: 'cooling',
          startMoment: params.startMoment,
          eruptK,
          solidusK,
          ambientK,
          transferWm2K,
          crustShareAtStart: 1 - (params.initialCrackShare ?? 0.35),
          overturnPeriodS: params.overturnPeriodS,
        },
        ...(params.overturnPeriodS || params.fountainHeightM
          ? [{ form: 'flicker' as const, periodS: 1.8, amplitude: 0.08, windSensitivity: 0.2 }]
          : []),
      ],
    },
    surfaces: snap.ageS >= 0
      ? [
          {
            name: 'Cooling basaltic crust plates',
            mechanism: 'Conductively cooling silicate crust radiating Planck thermal continuum into mid-IR',
            areaShare: Math.max(0, 1 - snap.crackShare),
            temperatureK: snap.crustTemperatureK,
            emissivityOverride: crustEps,
            optics: { form: 'substance', substanceId: 'basalt' },
            basis: 'measured',
            source: 'makers/land/terrain/planet-lava/thermal.ts BASALT 1D cooling',
          },
          {
            name: 'Incandescent molten lava cracks and upwelling core',
            mechanism: 'Exposed incandescent silicate melt radiating Planck continuum (1450 K down as it cools)',
            areaShare: snap.crackShare,
            temperatureK: snap.coreTemperatureK,
            emissivityOverride: coreEps,
            optics: { form: 'substance', substanceId: 'basalt' },
            basis: 'measured',
            source: 'makers/land/terrain/lava-places/crust.ts + planet-lava/thermal.ts',
          },
        ]
      : [],
    volumes,
    takesOptics: { form: 'substance', substanceId: 'basalt' },
    takesSource: 'core/physics/matter/substances basalt + planet-lava/thermal.ts',
    darkBecause: `Dark, because lava at '${params.address}' (${Math.round(snap.coreTemperatureK)} K core, ${Math.round(snap.crustTemperatureK)} K crust) emits zero photons in this band`,
    source: 'makers/land/terrain/planet-lava/thermal.ts + lava-places/crust.ts',
  };

  return succeeded(record);
}

export const LAVA_FORM_DEFAULTS = {
  lake: { overturnPeriodS: 14400, initialCrackShare: 0.22 },
  flow: { initialCrackShare: 0.30 },
  fissure: { overturnPeriodS: 300, initialCrackShare: 0.78, fountainHeightM: 25 },
  fountain: { overturnPeriodS: 120, initialCrackShare: 0.85, fountainHeightM: 140 },
  skylight: { overturnPeriodS: 600, initialCrackShare: 0.65, skylightRadiusM: 3.5, roofThicknessM: 4.0 },
  pillow: { ambientK: 276, waterDepthM: 12, transferWm2K: 1500, initialCrackShare: 0.28 },
  magma: { eruptK: 1850, solidusK: 1400, ambientK: 900, overturnPeriodS: 7200, initialCrackShare: 0.45 },
} as const;

export function lavaLakeEmitter(p: LavaFormParams, moment: Moment): Result<EmitterRecord, LavaFault> {
  return buildLavaEmitter({ ...LAVA_FORM_DEFAULTS.lake, ...p }, moment, 'Lava lake');
}

export function lavaFlowEmitter(p: LavaFormParams, moment: Moment): Result<EmitterRecord, LavaFault> {
  return buildLavaEmitter({ ...LAVA_FORM_DEFAULTS.flow, ...p }, moment, 'Cooling lava flow');
}

export function lavaFissureEmitter(p: LavaFormParams, moment: Moment): Result<EmitterRecord, LavaFault> {
  return buildLavaEmitter({ ...LAVA_FORM_DEFAULTS.fissure, ...p }, moment, 'Erupting lava fissure');
}

export function lavaFountainEmitter(p: LavaFormParams, moment: Moment): Result<EmitterRecord, LavaFault> {
  return buildLavaEmitter({ ...LAVA_FORM_DEFAULTS.fountain, ...p }, moment, 'Lava fountain');
}

export function lavaTubeSkylightEmitter(p: LavaFormParams, moment: Moment): Result<EmitterRecord, LavaFault> {
  return buildLavaEmitter({ ...LAVA_FORM_DEFAULTS.skylight, ...p }, moment, 'Lava tube skylight');
}

export function pillowLavaEmitter(p: LavaFormParams, moment: Moment): Result<EmitterRecord, LavaFault> {
  return buildLavaEmitter({ ...LAVA_FORM_DEFAULTS.pillow, ...p }, moment, 'Underwater pillow lava');
}

export function magmaWorldPatchEmitter(p: LavaFormParams, moment: Moment): Result<EmitterRecord, LavaFault> {
  return buildLavaEmitter({ ...LAVA_FORM_DEFAULTS.magma, ...p }, moment, 'Magma ocean surface');
}

export function ashPlumeLitFromBelowEmitter(
  p: LavaFormParams & { readonly plumeHeightM?: number; readonly ventRadiusM?: number },
  moment: Moment,
): Result<EmitterRecord, LavaFault> {
  const snap = lavaCoolingStateAt(p, moment);
  const plumeHeightM = p.plumeHeightM ?? 2500;
  const tauV = p.ashPlumeTauV ?? 3.2;
  const ventFluxWm2 =
    snap.ageS >= 0
      ? stefanWm2K4 * (snap.crackShare * snap.coreTemperatureK ** 4 + (1 - snap.crackShare) * snap.crustTemperatureK ** 4) * 0.18
      : 0;
  const plumeTempK = (p.ambientK ?? 280) + Math.min(350, 0.25 * (snap.coreTemperatureK - (p.ambientK ?? 280)));

  return succeeded({
    id: `${p.address}/ash-plume`,
    address: `${p.address}/ash-plume`,
    label: 'Volcanic ash plume lit from below',
    family: 'fires',
    seed: p.seed ^ 0xa54,
    areaM2: Math.max(100, p.areaM2 * 6),
    shape: { form: 'sphere' },
    surfaces: snap.ageS >= 0
      ? [{
          name: 'Ash column lit by volcanic vent',
          mechanism: 'Silicate volcanic ash scattering incandescent lava glow from below',
          areaShare: 1,
          temperatureK: plumeTempK,
          optics: { form: 'material', material: 'ash', roughness: 0.7 },
          reflectsIncident: ventFluxWm2 > 0,
          reflectionName: 'Vent glow scattered off ash plume',
          reflectionMechanism: 'Volcanic ash optical backscatter of incandescent caldera glow',
          reflectionBasis: 'measured',
          reflectionSource: 'makers/land/surfaces/materials.ts ash + makers/land/terrain/planet-lava/scene-ash.ts',
          basis: 'measured',
          source: 'makers/land/terrain/planet-lava/scene-ash.ts',
        }]
      : [],
    ...(ventFluxWm2 > 0 && { incident: { irradianceWm2: ventFluxWm2, starTemperatureK: snap.coreTemperatureK } }),
    volumes: [{
      name: 'Volcanic ash and lapilli column',
      mechanism: 'Warm tephra thermal infrared emission and broadband optical extinction',
      thicknessM: plumeHeightM,
      temperatureK: plumeTempK,
      optics: { form: 'soot-power', tauV, angstromExponent: 0.6, visibleSingleAlbedo: 0.35, irSingleAlbedo: 0.05, asymmetryG: 0.65, source: 'Volcanic tephra scattering (makers/land/terrain/planet-lava/scene-ash.ts)' },
      basis: 'measured',
      source: 'makers/land/terrain/planet-lava/scene-ash.ts',
    }],
    source: 'makers/land/terrain/planet-lava/scene-ash.ts',
  });
}

export interface EruptionLightInput {
  readonly id: string;
  readonly address: string;
  readonly seed: number;
  readonly start: Moment;
  readonly end: Moment;
  readonly vei: number;
  readonly ambientK: number;
  readonly underwaterDepthM?: number;
  readonly normal?: Vec3;
}

export function lavaEmittersFromEruption(
  eruption: EruptionLightInput,
  moment: Moment,
): Result<readonly EmitterRecord[], LavaFault> {
  // source: Eruption vent area and fountain height scale with VEI (Newhall & Self 1982 JGR 87, 1231).
  const active = moment >= eruption.start && moment <= eruption.end + steps(30 * 86400);
  if (!active) return succeeded([]);
  const vei = Math.max(0, Math.min(8, eruption.vei));
  const areaM2 = 150 * Math.pow(3.5, Math.min(5, vei));
  const base: LavaFormParams = {
    address: eruption.address,
    seed: eruption.seed,
    areaM2,
    startMoment: eruption.start,
    ambientK: eruption.ambientK,
    normal: eruption.normal,
  };
  if (eruption.underwaterDepthM && eruption.underwaterDepthM > 0) {
    const pillow = pillowLavaEmitter({ ...base, waterDepthM: eruption.underwaterDepthM }, moment);
    return pillow.ok ? succeeded([pillow.value]) : pillow;
  }
  const eruptingNow = moment <= eruption.end;
  const primary = eruptingNow
    ? lavaFissureEmitter({ ...base, fountainHeightM: 20 * Math.pow(2.2, Math.min(4, vei)) }, moment)
    : lavaFlowEmitter({ ...base, startMoment: eruption.end }, moment);
  if (!primary.ok) return primary;
  if (!eruptingNow || vei < 2) return succeeded([primary.value]);
  const plume = ashPlumeLitFromBelowEmitter({ ...base, plumeHeightM: 1000 * Math.pow(2, Math.min(4, vei - 1)), ashPlumeTauV: 1.5 + 0.8 * vei }, moment);
  if (!plume.ok) return plume;
  return succeeded([primary.value, plume.value]);
}

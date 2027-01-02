import { exitanceWm2 } from '../../../core/physics/light/stellar';
import { failed, succeeded, type Result } from '../../../core/result';
import { seconds, type Moment } from '../../../universe/time/clock';
import type { Vec3 } from '../light/records';
import type { EmitterRecord } from '../light/adapters/emit/record';
import { fuelExcitedBands, type FuelProfile } from './fuels';

export interface FireEnvironment {
  readonly address: string;
  readonly seed: number;
  readonly areaM2: number;
  readonly fuel: FuelProfile;
  readonly fuelKgM2: number;
  readonly windMS: number;
  readonly rainMmH: number;
  readonly relativeHumidity: number;
  readonly oxygenShare: number;
  readonly ambientK: number;
  readonly startMoment: Moment;
  readonly normal?: Vec3;
}

export interface FireFault {
  readonly kind: 'invalid-fire-parameter';
  readonly parameter: string;
  readonly value: number;
  readonly expected: string;
}

export interface BurningState {
  readonly active: boolean;
  readonly vigour: number;
  readonly burnDurationS: number;
  readonly elapsedS: number;
  readonly remainingFuelKgM2: number;
  readonly flameTemperatureK: number;
  readonly emberTemperatureK: number;
  readonly why: string;
}

export interface FireEmitters {
  readonly state: BurningState;
  readonly fire: EmitterRecord;
  readonly smokePlume?: EmitterRecord;
}

export function evaluateFireState(env: FireEnvironment, moment: Moment): Result<BurningState, FireFault> {
  if (!(env.areaM2 >= 0 && Number.isFinite(env.areaM2))) {
    return failed({ kind: 'invalid-fire-parameter', parameter: 'areaM2', value: env.areaM2, expected: 'non-negative finite area in m^2' });
  }
  if (!(env.fuelKgM2 >= 0 && Number.isFinite(env.fuelKgM2))) {
    return failed({ kind: 'invalid-fire-parameter', parameter: 'fuelKgM2', value: env.fuelKgM2, expected: 'non-negative fuel load in kg/m^2' });
  }
  const elapsedS = seconds(moment - env.startMoment);
  if (elapsedS < 0) {
    return succeeded({ active: false, vigour: 0, burnDurationS: 0, elapsedS, remainingFuelKgM2: env.fuelKgM2, flameTemperatureK: env.ambientK, emberTemperatureK: env.ambientK, why: 'Fire has not ignited yet at this moment' });
  }
  if (env.oxygenShare < env.fuel.minOxygenShare) {
    return succeeded({ active: false, vigour: 0, burnDurationS: 0, elapsedS, remainingFuelKgM2: env.fuelKgM2, flameTemperatureK: env.ambientK, emberTemperatureK: env.ambientK, why: `Oxygen share ${(env.oxygenShare * 100).toFixed(1)}% is below combustion limit ${(env.fuel.minOxygenShare * 100).toFixed(0)}%` });
  }
  if (!(env.fuelKgM2 > 0) || !(env.areaM2 > 0)) {
    return succeeded({ active: false, vigour: 0, burnDurationS: 0, elapsedS, remainingFuelKgM2: 0, flameTemperatureK: env.ambientK, emberTemperatureK: env.ambientK, why: 'No combustible fuel stands at this place' });
  }

  // source: Rothermel 1972 wind amplification & rain/moisture quenching of wildland and seepage fires (Drysdale 2011).
  const windFactor = 1 + Math.min(2.2, 0.14 * Math.max(0, env.windMS));
  const rainFactor = Math.max(0, 1 - Math.max(0, env.rainMmH) / Math.max(0.5, env.fuel.rainQuenchMmH));
  const humFactor = env.relativeHumidity >= env.fuel.humidityQuench
    ? 0
    : Math.max(0, 1 - Math.max(0, env.relativeHumidity - 0.35) / Math.max(0.1, env.fuel.humidityQuench - 0.35) * 0.65);
  const o2Factor = Math.min(1.35, Math.max(0, (env.oxygenShare - env.fuel.minOxygenShare) / Math.max(0.03, 0.21 - env.fuel.minOxygenShare)));

  const peakHeatReleaseWm2 = env.fuel.referenceHeatReleaseWm2 * windFactor * Math.max(0.15, o2Factor);
  const totalEnergyJm2 = env.fuelKgM2 * env.fuel.heatOfCombustionJKg;
  const burnDurationS = totalEnergyJm2 / Math.max(1e3, peakHeatReleaseWm2);
  const remainingShare = Math.max(0, 1 - elapsedS / Math.max(1, burnDurationS));

  if (rainFactor <= 0.01 || humFactor <= 0.01 || remainingShare <= 0) {
    const why = remainingShare <= 0
      ? 'Fuel is exhausted and fire has died down'
      : rainFactor <= 0.01
        ? `Rain (${env.rainMmH.toFixed(1)} mm/h) quenched the ${env.fuel.label.toLowerCase()}`
        : `High moisture (${Math.round(env.relativeHumidity * 100)}%) suppressed combustion`;
    return succeeded({
      active: false,
      vigour: 0,
      burnDurationS,
      elapsedS,
      remainingFuelKgM2: env.fuelKgM2 * remainingShare,
      flameTemperatureK: env.ambientK,
      emberTemperatureK: env.ambientK,
      why,
    });
  }

  const riseShare = Math.min(1, elapsedS / Math.max(5, Math.min(180, 0.08 * burnDurationS)));
  const tailShare = Math.min(1, remainingShare / 0.25);
  const vigour = Math.max(0, Math.min(2.5, riseShare * tailShare * windFactor * rainFactor * humFactor * o2Factor));
  const flameTempK = env.ambientK + (env.fuel.flameTemperatureK - env.ambientK) * Math.pow(Math.min(1.2, vigour), 0.2);
  const emberTempK = env.ambientK + (env.fuel.emberTemperatureK - env.ambientK) * Math.pow(Math.min(1.15, Math.max(0.25, vigour)), 0.18);

  return succeeded({
    active: vigour > 0.01,
    vigour,
    burnDurationS,
    elapsedS,
    remainingFuelKgM2: env.fuelKgM2 * remainingShare,
    flameTemperatureK: flameTempK,
    emberTemperatureK: emberTempK,
    why: `Active ${env.fuel.label.toLowerCase()} (vigour ${vigour.toFixed(2)}, wind ${env.windMS.toFixed(1)} m/s, rain ${env.rainMmH.toFixed(1)} mm/h)`,
  });
}

export function buildFireEmitters(env: FireEnvironment, moment: Moment): Result<FireEmitters, FireFault> {
  const stateRes = evaluateFireState(env, moment);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;
  const normal = env.normal ?? [0, 0, 1];
  const sootTauV = env.fuel.sootTauVPerM * env.fuel.flameThicknessM * Math.min(2, state.vigour);
  const smokeTauV = sootTauV * env.fuel.smokeRatio;

  const fire: EmitterRecord = {
    id: env.address,
    address: env.address,
    label: env.fuel.label,
    family: 'fires',
    seed: env.seed,
    areaM2: env.areaM2,
    shape: { form: 'surface', normal },
    course: { form: 'flicker', periodS: 0.28, amplitude: 0.22, windSensitivity: 0.9 },
    surfaces: state.active
      ? [
          {
            name: `${env.fuel.label} glowing ember veins`,
            mechanism: 'High-emissivity glowing char and ember veins (patterned over fuel bed)',
            areaShare: env.fuel.emberAreaShare,
            temperatureK: state.emberTemperatureK,
            emissivityOverride: 0.94,
            optics: { form: 'substance', substanceId: 'carbon' },
            basis: 'measured',
            source: env.fuel.source,
          },
          {
            name: `${env.fuel.label} warm ash and charred crust`,
            mechanism: 'Cooler charred surface between glowing ember cracks',
            areaShare: Math.max(0, 1 - env.fuel.emberAreaShare),
            temperatureK: env.ambientK + 0.45 * (state.emberTemperatureK - env.ambientK),
            optics: { form: 'substance', substanceId: 'weathered wood' },
            basis: 'measured',
            source: env.fuel.source,
          },
        ]
      : [],
    volumes: state.active
      ? [{
          name: `${env.fuel.label} luminous flame plume`,
          mechanism: 'Rayleigh-limit incandescent soot and excited gas radicals in flame volume',
          thicknessM: env.fuel.flameThicknessM,
          temperatureK: state.flameTemperatureK,
          attenuatesBelow: true,
          shape: { form: 'sphere' },
          optics: {
            form: 'soot-power',
            tauV: Math.max(1e-4, sootTauV),
            angstromExponent: 1.22,
            visibleSingleAlbedo: 0.22,
            irSingleAlbedo: 0.02,
            asymmetryG: 0.55,
            source: env.fuel.source,
          },
          excited: fuelExcitedBands(env.fuel, env.areaM2, state.vigour),
          basis: 'measured',
          source: env.fuel.source,
        }]
      : [],
    takesOptics: {
      form: 'soot-power',
      tauV: Math.max(0, sootTauV + smokeTauV),
      angstromExponent: 1.22,
      visibleSingleAlbedo: env.fuel.smokeVisibleAlbedo,
      irSingleAlbedo: 0.02,
      asymmetryG: 0.55,
      source: 'Bond & Bergstrom 2006 + Modest 2013',
    },
    takesDepthM: env.fuel.flameThicknessM,
    darkBecause: `Dark, because ${state.why}`,
    source: env.fuel.source,
  };

  if (!state.active || !(smokeTauV > 0.05)) {
    return succeeded({ state, fire });
  }

  // source: Smoke plume illuminated from below scatters upward flame thermal flux (albedo * (1 - exp(-tau_smoke))).
  const plumeHeightM = Math.max(4, 3 * Math.sqrt(env.areaM2));
  const plumeTempK = env.ambientK + Math.min(260, 0.22 * (state.flameTemperatureK - env.ambientK));
  const upwardFluxWm2 = 0.25 * exitanceWm2(state.flameTemperatureK, 1 - Math.exp(-Math.min(10, sootTauV)));
  const smokePlume: EmitterRecord = {
    id: `${env.address}/plume`,
    address: `${env.address}/plume`,
    label: `${env.fuel.label} smoke plume lit from below`,
    family: 'fires',
    seed: env.seed ^ 0x51a7,
    areaM2: env.areaM2 * 2.5,
    shape: { form: 'sphere' },
    course: { form: 'flicker', periodS: 0.65, amplitude: 0.16, windSensitivity: 1.1 },
    surfaces: [{
      name: 'Smoke underside illuminated by fire',
      mechanism: 'Upward flame light scattered by buoyant smoke aerosols',
      areaShare: 1,
      temperatureK: plumeTempK,
      optics: { form: 'constant', reflectance: env.fuel.smokeVisibleAlbedo, basis: 'measured', source: 'Bond & Bergstrom 2006 organic smoke albedo' },
      reflectsIncident: true,
      reflectionName: 'Firelight scattered from smoke plume',
      reflectionMechanism: 'Aerosol scattering of incandescent firelight on smoke column',
      reflectionBasis: 'measured',
      reflectionSource: 'Bond & Bergstrom 2006',
      basis: 'measured',
      source: 'Bond & Bergstrom 2006 + Modest 2013',
    }],
    incident: { irradianceWm2: upwardFluxWm2, starTemperatureK: state.flameTemperatureK },
    volumes: [{
      name: 'Warm buoyant smoke column',
      mechanism: 'Warm soot and smoke infrared emission and optical extinction',
      thicknessM: plumeHeightM,
      temperatureK: plumeTempK,
      optics: {
        form: 'soot-power',
        tauV: smokeTauV,
        angstromExponent: 1.22,
        visibleSingleAlbedo: env.fuel.smokeVisibleAlbedo,
        irSingleAlbedo: 0.04,
        asymmetryG: 0.62,
        source: 'Bond & Bergstrom 2006',
      },
      basis: 'measured',
      source: 'Bond & Bergstrom 2006 + Modest 2013',
    }],
    source: 'Bond & Bergstrom 2006 + Modest 2013',
  };

  return succeeded({ state, fire, smokePlume });
}

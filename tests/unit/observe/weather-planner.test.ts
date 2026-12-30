import { describe, expect, it } from 'vitest';
import { WATER_VAPOUR } from '../../../src/core/physics/matter/vapour';
import { failed, succeeded, type Fault, type Result } from '../../../src/core/result';
import { facesFor } from '../../../src/session/plug/faces';
import type { Plug } from '../../../src/session/plug/contract';
import type { WeatherSample } from '../../../src/makers/land/weather/sky/column';
import type { LightOf } from '../../../src/makers/shared/light/gives';
import type { StarTree } from '../../../src/makers/cosmos/galaxy/subsystems/stars/gives';
import { NONE } from '../../../src/universe/common';
import { placeKey } from '../../../src/universe/address/place-key';
import { GEAR } from '../../../src/observe/gear';
import { directionalSky, planObservations } from '../../../src/observe/planner';
import { seeingField, skyBrightnessField } from '../../../src/observe/field';
import { observingWeatherFromSample } from '../../../src/observe/weather';
import observePlug from '../../../src/observe/plug';
import cameraPlug from '../../../src/engine/render/camera/plug';

const universe = { seed: 42, how: NONE };
const address = placeKey({ galaxy: '10/14/-56/9/0', star: [8, 12, 3, 0, 17] as const, body: 'A1' });

function unwrap<T, E extends Fault>(result: Result<T, E>): T {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

function sampleWeather(overrides: { cloudCover?: number; windMS?: number; cape?: number; precip?: number; altitudeM?: number; sunDeg?: number } = {}): WeatherSample {
  const wind = overrides.windMS ?? 3;
  const cover = overrides.cloudCover ?? 0.05;
  const precip = overrides.precip ?? 0;
  return {
    vapour: WATER_VAPOUR,
    radiusM: 6.371e6,
    giant: false,
    moment: 0n,
    altitudeM: overrides.altitudeM ?? 2400,
    pressurePa: 76000,
    surfacePressurePa: 76000,
    pressureAnomalyPa: 0,
    temperatureK: 280.15,
    surfaceTemperatureK: 280.15,
    groundTemperatureK: 280.15,
    dewPointK: 270.15,
    mixingRatioKgKg: 0.002,
    relativeHumidity: 0.35,
    wind: {
      velocityMS: [wind, 0, 0],
      meanMS: [wind, 0, 0],
      gustMS: [1.5, 0, 0],
      eastMS: wind,
      northMS: 0,
      upMS: 0,
      speedMS: wind,
      speed10mMS: wind,
      frictionSpeedMS: 0.2,
      roughnessM: 0.1,
      invObukhovM: 0,
      mixedDepthM: 500,
      unresolvedGustRmsMS: 0.3,
      shearPerS: 0.002,
      seaShare: 0,
      pressureAnomalyPa: 0,
      anticycloneCalm: 0.8,
    },
    sky: {
      sheets: [],
      heaps: { baseM: 1200, depthM: 0, cover: 0, halfWidthM: 300, vigour: 0, streetAlignment: 0, torn: 0, kindName: 'Clear' },
      storm: {
        intensity: 0, baseM: 0, topM: 0, coreHalfWidthM: 0, updraughtMS: 0, shear6kmMS: 0, rotation: 0,
        gustFrontMS: 0, shelfCloud: 0, rollCloud: 0, mammatus: 0, wallCloud: 0, funnelCloud: 0, pileusCap: 0,
        anvilShare: 0, anvilReachM: 0, rainRateMmH: 0, hailIndex: 0, flashRatePerKm2H: 0, kindName: 'Clear',
      },
      precipitation: { kind: precip > 0 ? 'rain' : 'none', cloudBaseRateMmH: precip, groundRateMmH: precip, cloudBaseM: 1200, showeriness: 0, virga: false },
      fog: { depthM: 0, extinctionPerKm: 0, cause: 'none', intensity: 0, iceShare: 0 },
      upper: { nacreousStrength: 0, noctilucentStrength: 0 },
      dust: { opticalDepth: 0.04, haboobWall: 0, devils: 0, stormActive: false },
      visibilityM: 40000,
      dewIntensity: 0,
      frostIntensity: 0,
      contrailPersistence: 0,
      cloudCoverLow: cover,
      cloudCoverMid: 0,
      cloudCoverHigh: 0,
      cloudCoverTotal: cover,
      dominantCloudKind: cover > 0.5 ? 'Stratus nebulosus' : 'Clear',
      activePhenomena: [],
    },
    lift: {
      lclM: 1500,
      lfcM: 2500,
      equilibriumM: 5000,
      capeJKg: overrides.cape ?? 20,
      cinJKg: 10,
      baseTemperatureK: 280.15,
      freezingLevelM: 3200,
      glaciationLevelM: 6000,
    },
    frontalLift: 0,
    warmFrontAheadM: 1e6,
    coldFrontBehindM: 1e6,
    nearestStorm: null,
    solarElevationDeg: overrides.sunDeg ?? -28,
    reasons: ['High pressure ridge'],
  };
}

describe('weather above telescope, directional dark/bright skies, planner and verbs', () => {
  it('derives seeing, wind shake, cloud extinction and observability from weather samples', () => {
    const mountainClear = observingWeatherFromSample(sampleWeather({ altitudeM: 2800, windMS: 3, cape: 10, cloudCover: 0.05 }));
    const seaWindyStorm = observingWeatherFromSample(sampleWeather({ altitudeM: 50, windMS: 18, cape: 1500, cloudCover: 0.95, precip: 6 }));

    expect(mountainClear.observable).toBe(true);
    expect(mountainClear.quality).toBe('clear');
    expect(mountainClear.seeingArcsec).toBeLessThan(1.2);
    expect(mountainClear.windShakeArcsec).toBe(0);
    expect(mountainClear.cloudTransmission).toBeGreaterThan(0.95);

    expect(seaWindyStorm.observable).toBe(false);
    expect(seaWindyStorm.quality).toBe('precipitating');
    expect(seaWindyStorm.seeingArcsec).toBeGreaterThan(mountainClear.seeingArcsec * 2.5);
    expect(seaWindyStorm.windShakeArcsec).toBeGreaterThan(1);
    expect(seaWindyStorm.cloudTransmission).toBeLessThan(0.01);
  });

  it('computes directional dark and bright skies and ranks observing targets by SNR and weather', () => {
    const darkNight = unwrap(directionalSky({ altDeg: 80, azDeg: 0, sunAltDeg: -30, heightM: 2400 }));
    const moonlit = unwrap(directionalSky({ altDeg: 60, azDeg: 180, sunAltDeg: -30, moonAltDeg: 50, moonAzDeg: 180, moonPhaseDeg: 5, heightM: 2400 }));
    const midday = unwrap(directionalSky({ altDeg: 60, azDeg: 0, sunAltDeg: 45, heightM: 0 }));
    const horizon = unwrap(directionalSky({ altDeg: 10, azDeg: 0, sunAltDeg: -30, heightM: 0 }));

    expect(darkNight.regime).toBe('dark-night');
    expect(darkNight.skyV).toBeGreaterThan(21);
    expect(moonlit.skyV).toBeLessThan(darkNight.skyV);
    expect(midday.regime).toBe('day');
    expect(midday.skyV).toBeLessThan(8);
    expect(horizon.airMass).toBeGreaterThan(darkNight.airMass * 4);
    expect(horizon.transmissionByBand[2]!).toBeLessThan(darkNight.transmissionByBand[2]!);

    const clearWeather = observingWeatherFromSample(sampleWeather());
    const overcastWeather = observingWeatherFromSample(sampleWeather({ cloudCover: 0.95 }));
    const clearPlan = unwrap(planObservations({ gear: GEAR.newton, exposureS: 60, weather: clearWeather }));
    const overcastPlan = unwrap(planObservations({ gear: GEAR.newton, exposureS: 60, weather: overcastWeather }));
    expect(clearPlan.observableCount).toBeGreaterThan(0);
    expect(overcastPlan.observableCount).toBe(0);
    expect(clearPlan.rows[0]!.snr).toBeGreaterThan(overcastPlan.rows[0]!.snr);
  });

  it('connects weather and star-tree faces through instruments, fields and camera/observe verbs', async () => {
    const absent = failed({ kind: 'part-not-in-yet', what: 'test light' });
    const lightStub: LightOf = { at: () => absent, incident: () => absent, gives: () => absent, takes: () => absent, sources: () => absent };
    const weatherStub: Plug = {
      id: 'weather', name: 'Weather', ticket: 'weather',
      gives: { weather: { open: async () => ({ of: async () => succeeded({ at: () => succeeded(sampleWeather()), windMS: () => succeeded([3, 0, 0]) }) }) } },
    };
    const lightPlug: Plug = {
      id: 'light', name: 'Light', ticket: '74',
      gives: { light: { open: async () => ({ of: async () => succeeded(lightStub) }) } },
    };
    const starTreeStub: StarTree = {
      near: () => [{ address: 'star-1', place: [0, 0, 0, 0, 0], atPc: [10, 0, 0], massSun: 1, ageGyr: 4.5, lightLsunR: 1 }],
      starsPerPc3: () => succeeded(0.1),
    };
    const treePlug: Plug = {
      id: 'star-tree', name: 'Stars', ticket: 'stars',
      gives: { 'star-tree': { open: async () => ({ of: async () => succeeded(starTreeStub) }) } },
    };

    const take = facesFor([observePlug, lightPlug, weatherStub, treePlug], universe)(observePlug);
    const face = unwrap(await take('instruments'));
    const inst = unwrap(await face.of({ address, moment: 0n }));

    const w = unwrap(await inst.weather!({ direction: [0, 0, 1], cellM: 100 }));
    expect(w.quality).toBe('clear');

    const stars = unwrap(await inst.nearbyStars!([0, 0, 0], 50, 8));
    expect(stars.count).toBe(1);
    expect(stars.stars[0]!.vMag).toBeCloseTo(4.83, 2);

    const seeingSampler = unwrap(await seeingField({ address, moment: 0n }, take));
    const skySampler = unwrap(await skyBrightnessField({ address, moment: 0n }, take));
    expect(seeingSampler({ point: { dir: [0, 0, 1], altitudeM: 2400 } })).toBeTypeOf('number');
    expect(skySampler({ point: { dir: [0, 0, 1], altitudeM: 2400 } })).toBeGreaterThan(20);

    const takeNoWeather = facesFor([observePlug, lightPlug], universe)(observePlug);
    const noWeatherFace = unwrap(await takeNoWeather('instruments'));
    const instNoWeather = unwrap(await noWeatherFace.of({ address, moment: 0n }));
    expect(await instNoWeather.weather!({ direction: [0, 0, 1], cellM: 100 })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'weather' } });

    const askCamera = (args: string[]) => cameraPlug.verbs[0]!.answer({
      args, flags: {}, seed: 7, how: NONE, address, moment: 0n,
      take: async f => failed({ kind: 'not-in-yet', face: f, asker: 'camera' }),
    });
    expect(await askCamera(['focus', '5', '50', '1.8', '100'])).toMatchObject({ ok: true, value: { focusDistanceM: 5 } });
    expect(await askCamera(['flare', 'double-gauss-50', '2.8'])).toMatchObject({ ok: true, value: { surfaceCount: 11 } });
    expect(await askCamera(['flash', '20', '4', '1'])).toMatchObject({ ok: true, value: { recommendedFNumberAtIso100: 5 } });
    expect(await askCamera(['film', 'cinestill800t'])).toMatchObject({ ok: true, value: { iso: 800 } });
    expect(await askCamera(['why', 'hubble'])).toMatchObject({ ok: true, value: { id: 'hst_acs:hst_true_halpha' } });
    expect(await askCamera(['capture', 'camera50', '2', '0.01'])).toMatchObject({ ok: true, value: { instrumentId: 'camera50' } });
    expect(await askCamera(['doctor'])).toMatchObject({ ok: true, value: { processorChain: 'healthy' } });
  });
});

import { assert, describe, it, expect } from 'vitest';
import { nuOfUm, planck } from '../../../../../src/core/physics/light/spectrum/domain';
import {
  planckRadianceSiWPerM2SrHz,
  TWELVE_BANDS,
  blackBodySurfaceWatts,
  STEFAN_BOLTZMANN_W_M2_K4,
  gives,
  bandByName,
  keepEnergy,
  type StarCoronaRecord,
  aggregateChildrenGives,
  decomposeSystemChildren,
  bandAroundUm,
  bandFromHz,
  type AirWindowsRecord,
  takes,
  bandFromUm,
} from '../../../../../src/makers/shared/light/index';
import { groundEmitter, livingBodyEmitter, swarmEmitter } from '../../../../../src/makers/shared/light/adapters/emit';
import { SUN_KG, SUN_M, SUN_K, AU } from '../../../../../src/universe/systems/record';

describe('Planck law, Stefan-Boltzmann and Kirchhoff energy conservation', () => {
  it('solves bolometric equilibrium independently of the output bands', () => {
    const areaM2 = 2;
    const temperatureK = 300;
    const emissivity = 0.6;
    // source: Stefan–Boltzmann's law for a grey surface, with emissivity from Kirchhoff's law.
    const internalWatts = areaM2 * emissivity * STEFAN_BOLTZMANN_W_M2_K4 * temperatureK ** 4;
    const interior = { moment: 0n, radiatingAreaM2: areaM2, internalWatts };
    const grey = {
      id: 'grey-test', address: 'grey-test', family: 'ground', areaM2, shape: { form: 'surface' }, source: 'grey surface test',
      takesOptics: { form: 'constant', reflectance: 1 - emissivity, source: 'grey surface test' },
    } as const;
    const passband = bandFromUm(8, 13);
    assert.isTrue(passband.ok);
    const restricted = keepEnergy(grey, [], { ...interior, outputBands: [passband.value] });
    assert.isTrue(restricted.ok);
    expect(restricted.value.equilibriumTemperatureK).toBeCloseTo(temperatureK, 4);
    expect(restricted.value.byBand[0]!.thermalGivenOffWatts).toBeCloseTo(
      blackBodySurfaceWatts(passband.value, temperatureK, areaM2, emissivity).watts, 5);
    expect(restricted.value.totalThermalGivenOffWatts).toBeCloseTo(internalWatts, 6);
    const mirror = { ...grey, takesOptics: { ...grey.takesOptics, reflectance: 1 } };
    expect(keepEnergy(mirror, [], interior)).toMatchObject({ ok: false, error: { kind: 'energy-unbalanced', wattsOut: 0 } });
  });

  it('matches the analytical Planck curve and Stefan-Boltzmann sigma * T^4 across temperatures', () => {
    const nu = nuOfUm(10);
    expect(planckRadianceSiWPerM2SrHz(nu, 300)).toBeCloseTo(1e-3 * planck(nu, 300), 14);

    for (const tempK of [2.7255, 300, 5772]) {
      const areaM2 = 2.5;
      const sum12 = TWELVE_BANDS.reduce((s, b) => s + blackBodySurfaceWatts(b, tempK, areaM2).watts, 0);
      const expectedW = areaM2 * STEFAN_BOLTZMANN_W_M2_K4 * tempK ** 4;
      expect(Math.abs(sum12 / expectedW - 1), `T = ${tempK} K`).toBeLessThan(0.004);
    }

    const cmbSum = TWELVE_BANDS.reduce((s, b) => {
      const r = gives({ kind: 'first-light', address: 'cmb:rest', areaM2: 1.0, observerBeta: 0 }, 0n, b);
      return s + (r.ok ? r.value.totalWatts : 0);
    }, 0);
    expect(Math.abs(cmbSum / (STEFAN_BOLTZMANN_W_M2_K4 * 2.7255 ** 4) - 1)).toBeLessThan(0.003);
  });

  it('conserves energy in === energy out across rock, snow, sea, leaf canopy, town and Dyson swarm', () => {
    const vis = bandByName('visible');
    const nir = bandByName('near-ir');
    expect(vis.ok && nir.ok).toBe(true);
    if (!vis.ok || !nir.ok) return;

    const solarLoad = [
      { band: vis.value, incidentWatts: 620 },
      { band: nir.value, incidentWatts: 480 },
    ];

    const basaltEq = keepEnergy(
      groundEmitter({ address: 'g:basalt', areaM2: 1, material: 'basalt', temperatureK: 290 }),
      solarLoad,
      { moment: 0n, radiatingAreaM2: 1.0 },
    );
    const snowEq = keepEnergy(
      groundEmitter({ address: 'g:snow', areaM2: 1, material: 'snow', temperatureK: 260 }),
      solarLoad,
      { moment: 0n, radiatingAreaM2: 1.0 },
    );
    expect(basaltEq.ok && snowEq.ok).toBe(true);
    if (!basaltEq.ok || !snowEq.ok) return;

    expect(basaltEq.value.totalEnergyOutWatts).toBeCloseTo(basaltEq.value.totalEnergyInWatts, 6);
    expect(snowEq.value.totalEnergyOutWatts).toBeCloseTo(snowEq.value.totalEnergyInWatts, 6);
    expect(snowEq.value.equilibriumTemperatureK).toBeLessThan(basaltEq.value.equilibriumTemperatureK);

    for (const target of ['sample:sea:water', 'sample:living:canopy', 'sample:town:50000'] as const) {
      const bal = keepEnergy(target, solarLoad, { moment: 0n, radiatingAreaM2: 2.0, internalWatts: 150 });
      expect(bal.ok).toBe(true);
      if (bal.ok) {
        expect(bal.value.totalEnergyOutWatts).toBeCloseTo(bal.value.totalEnergyInWatts, 6);
        expect(bal.value.totalSentOnWatts + bal.value.totalThermalGivenOffWatts).toBeCloseTo(1250, 6);
      }
    }

    const star: StarCoronaRecord = {
      kind: 'stars-and-corona',
      address: 'sys:sun',
      seed: 1,
      massKg: SUN_KG,
      radiusM: SUN_M,
      temperatureK: SUN_K,
      rotationDayS: 30 * 86400,
      ageGyr: 4.6,
      metalsDex: 0,
    };
    const swarm = swarmEmitter({
      address: 'sys:swarm',
      coverageFraction: 0.35,
      orbitRadiusM: AU,
      starTemperatureK: SUN_K,
      starRadiusM: SUN_M,
    });
    let bareTotalW = 0;
    let enclosedTotalW = 0;
    for (const b of TWELVE_BANDS) {
      const bare = gives(star, 0n, b);
      const enclosed = aggregateChildrenGives('sys:enclosed', 'stars-and-corona', decomposeSystemChildren({ star, worlds: [], swarm }), 0n, b);
      if (bare.ok) bareTotalW += bare.value.totalWatts;
      if (enclosed.ok) enclosedTotalW += enclosed.value.totalWatts;
    }
    expect(Math.abs(enclosedTotalW / bareTotalW - 1)).toBeLessThan(0.01);
  });
});

describe('atmospheric windows, warm bodies, gas phases and ships', () => {
  it('blocks X-rays and HF radio on the ground while transmitting visible, 21 cm radio, and X-rays in orbit', () => {
    const softX = bandByName('soft-xray');
    const vis = bandByName('visible');
    const lBand = bandAroundUm(211061, 0.05, 'l-band');
    const hfBand = bandFromHz(1.5e6, 2.5e6, 'hf-2mhz');
    expect(softX.ok && vis.ok && lBand.ok && hfBand.ok).toBe(true);
    if (!softX.ok || !vis.ok || !lBand.ok || !hfBand.ok) return;

    const airGround: AirWindowsRecord = {
      kind: 'air-windows',
      address: 'air:ground',
      areaM2: 1,
      surfacePressurePa: 101325,
      observerAltitudeM: 0,
      gravityMS2: 9.80665,
      temperatureK: 288,
      gases: { o2: 0.21, co2: 0.0004 },
      wetSurface: true,
      daytimeIonosphere: true,
    };
    const airOrbit: AirWindowsRecord = { ...airGround, address: 'air:orbit', observerAltitudeM: 400000 };

    const xGround = takes(airGround, 0n, softX.value);
    const xOrbit = takes(airOrbit, 0n, softX.value);
    const visGround = takes(airGround, 0n, vis.value);
    const lGround = takes(airGround, 0n, lBand.value);
    const hfGround = takes(airGround, 0n, hfBand.value);

    expect(xGround.ok && xGround.value.letThrough).toBe(0);
    expect(xOrbit.ok && xOrbit.value.letThrough).toBeGreaterThan(0.999);
    expect(visGround.ok && visGround.value.letThrough).toBeGreaterThan(0.7);
    expect(lGround.ok && lGround.value.letThrough).toBeGreaterThan(0.95);
    expect(hfGround.ok && hfGround.value.reflected).toBe(1);
    expect(hfGround.ok && hfGround.value.letThrough).toBe(0);
  });

  it('makes a warm animal shine brightly around 10 um at night while dark in visible and X-ray', () => {
    const tenUm = bandFromUm(8, 13, 'thermal-10um');
    const vis = bandByName('visible');
    const softX = bandByName('soft-xray');
    expect(tenUm.ok && vis.ok && softX.ok).toBe(true);
    if (!tenUm.ok || !vis.ok || !softX.ok) return;

    const deerAtNight = livingBodyEmitter({
      address: 'animal:deer',
      organism: 'warm-animal',
      areaM2: 1.8,
      massKg: 85,
      temperatureK: 285,
      incidentIrradianceWm2: 0,
    });
    const ir = gives(deerAtNight, 0n, tenUm.value);
    const opt = gives(deerAtNight, 0n, vis.value);
    const xr = gives(deerAtNight, 0n, softX.value);

    expect(ir.ok && ir.value.totalWatts).toBeGreaterThan(150);
    expect(opt.ok && opt.value.totalWatts).toBeLessThan(1e-18);
    expect(xr.ok && xr.value.totalWatts).toBe(0);
    expect(xr.ok && xr.value.darkBecause).toMatch(/^Dark, because /);
  });

  it('distinguishes cold-atomic 21 cm, molecular CO, ionised H-alpha, pulsar and pion-drive spectra', () => {
    const line21 = bandAroundUm(211061.14, 0.01, 'hi-21cm');
    const lineCo10 = bandAroundUm(2600.76, 0.01, 'co-10');
    const lineHa = bandAroundUm(0.65628, 0.01, 'h-alpha');
    const gamma = bandByName('gamma');
    expect(line21.ok && lineCo10.ok && lineHa.ok && gamma.ok).toBe(true);
    if (!line21.ok || !lineCo10.ok || !lineHa.ok || !gamma.ok) return;

    const hi = gives('sample:gas:cold-atomic', 0n, line21.value);
    const mol = gives('sample:gas:molecular', 0n, lineCo10.value);
    const hii = gives('sample:gas:ionised', 0n, lineHa.value);
    const pulsar = gives('sample:dead-star:pulsar', 0n, gamma.value);
    const pionShip = gives('sample:ship:pion', 0n, gamma.value);

    expect(hi.ok && hi.value.totalWatts).toBeGreaterThan(0);
    expect(mol.ok && mol.value.totalWatts).toBeGreaterThan(0);
    expect(hii.ok && hii.value.totalWatts).toBeGreaterThan(0);
    expect(pulsar.ok && pulsar.value.byDirection.beamed).toBeGreaterThan(0);
    expect(pionShip.ok && pionShip.value.byDirection.beamed).toBeGreaterThan(1e7);
  });
});

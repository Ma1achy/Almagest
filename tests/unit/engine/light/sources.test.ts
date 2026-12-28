import { valueOf } from '../../names/value';
import { describe, expect, it } from 'vitest';
import { NU_MAX, NU_MIN, nuOfEv, nuOfUm, planck, umOfNu } from '../../../../src/core/light/spectrum-domain';
import {
  carriedLampGives,
  engineSubstanceTakes,
  engineSubstanceThermalGives,
} from '../../../../src/engine/light/matter-spectrum';
import { bandPower, galaxySpectrum } from '../../../../src/makers/galaxy/physics/spectrum/galaxy';
import { defaultParams } from '../../../../src/makers/galaxy/presets/procedural/index';
import { lightFor } from '../../../../src/makers/galaxy/physics/galaxy-model';
import {
  DIRECTION_CLASSES,
  FAMILY_IDS,
  FULL_SPECTRUM_BAND,
  LIGHT_SPEED_M_S,
  STEFAN_BOLTZMANN_W_M2_K4,
  TWELVE_BANDS,
  aggregateChildrenGives,
  askLightVerb,
  bandAroundUm,
  bandByName,
  bandFromEv,
  bandFromHz,
  bandFromUm,
  blackBodySurfaceWatts,
  buildGivesReading,
  buildTakesReading,
  civilisationsFeed,
  compareLevelsAcrossBands,
  decomposeCanopyStand,
  decomposeGroundTile,
  decomposeSystemChildren,
  decomposeTownDistricts,
  directionalIntensityWPerSr,
  familyTwelveBandMatrix,
  frameLookFeed,
  gives,
  inspectPointerSpectrum,
  keepEnergy,
  lifeWebFeed,
  planckRadianceSiWPerM2SrHz,
  sayLightFault,
  sensesFeed,
  showcaseTwelveBands,
  sourcesForPlace,
  starTreeFeed,
  takes,
  telescopeFeed,
  twelveBandRow,
  type AirWindowsRecord,
  type ContactOcclusionFace,
  type DirectionClass,
  type EmissionPart,
  type GroundPatchRecord,
  type LivingBodyRecord,
  type StarCoronaRecord,
  type SwarmRecord,
  type TownRecord,
  type WorldDayNightRecord,
} from '../../../../src/makers/light/index';
import { contactShade } from '../../../../src/engine/light/contact-shade';
import type { Cast } from '../../../../src/engine/solid/contact';
import type { Frame } from '../../../../src/core/camera/frames';
import { lightFields } from '../../../../src/search/field/space/light';
import type { FieldSite } from '../../../../src/search/field/site';
import { seconds, steps, type Moment } from '../../../../src/universe/time/clock';
import { openCatalogue } from '../../../../src/universe/catalogue/index';
import { nowIn } from '../../../../src/universe/time/now';
import { NONE } from '../../../../src/universe/common';
import { AU, EARTH_KG, EARTH_M, SUN_K, SUN_KG, SUN_M } from '../../../../src/universe/systems/record';

function integrateOverSphere(evalDir: (dir: readonly [number, number, number]) => number): number {
  const nCos = 4000;
  const nPhi = 64;
  const dCos = 2 / nCos;
  const dPhi = (2 * Math.PI) / nPhi;
  let sum = 0;
  for (let i = 0; i < nCos; i++) {
    const cosT = -1 + (i + 0.5) * dCos;
    const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
    for (let j = 0; j < nPhi; j++) {
      const phi = (j + 0.5) * dPhi;
      const dir: readonly [number, number, number] = [sinT * Math.cos(phi), sinT * Math.sin(phi), cosT];
      sum += evalDir(dir) * dCos * dPhi;
    }
  }
  return sum;
}

describe('existing spectrum domain and gasless galaxy faults mended', () => {
  it('evaluates gasless ellipticals without crashing or NaN and scales LMXBs with stellar mass', () => {
    const nus = [nuOfUm(0.55), nuOfEv(5000)];
    const smallElliptical = defaultParams({
      seed: 101,
      bulge: 0.95,
      arms: 0,
      armStrength: 0,
      dust: 0,
      nDustEmit: 0,
      knots: 0,
      gasFraction: 0,
      starFormationRate: 0,
    });
    smallElliptical.intrinsicLum1e6LsunR = lightFor(smallElliptical, 2e10) / 1e6;

    const giantElliptical = {
      ...smallElliptical,
      intrinsicLum1e6LsunR: lightFor(smallElliptical, 2e11) / 1e6,
    };

    const sSmall = galaxySpectrum(smallElliptical, nus);
    const sGiant = galaxySpectrum(giantElliptical, nus);

    expect(Number.isFinite(sSmall.power.stars[0]!)).toBe(true);
    expect(sSmall.power.stars[0]!).toBeGreaterThan(0);
    expect(sSmall.power.dust[0]!).toBe(0);
    expect(sSmall.power.pion[0]!).toBe(0);

    const xSmall = bandPower(sSmall, ['binaries'], nuOfUm(0.55), nuOfEv(5000));
    const xGiant = bandPower(sGiant, ['binaries'], nuOfUm(0.55), nuOfEv(5000));
    expect(xGiant / xSmall).toBeCloseTo(10, 1);
  });
});

describe('bands, face contract and 16-family x 12-band audit', () => {
  it('partitions 100 Hz to 1e20 eV cleanly across TWELVE_BANDS and rejects out-of-domain ranges as Result', () => {
    expect(TWELVE_BANDS).toHaveLength(12);
    const sorted = [...TWELVE_BANDS].sort((a, b) => a.nuLoHz - b.nuLoHz);
    expect(sorted[0]!.nuLoHz).toBeCloseTo(NU_MIN, 6);
    expect(sorted[sorted.length - 1]!.nuHiHz).toBeCloseTo(NU_MAX, -20);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i]!.nuLoHz).toBeCloseTo(sorted[i - 1]!.nuHiHz, 4);
    }

    const tooLow = bandFromHz(10, 500);
    expect(tooLow.ok).toBe(false);
    if (!tooLow.ok) {
      expect(tooLow.error.kind).toBe('band-out-of-domain');
      expect(sayLightFault(tooLow.error)).toContain('100 Hz');
    }

    const tooHigh = bandFromEv(1e18, 1e22);
    expect(tooHigh.ok).toBe(false);
    if (!tooHigh.ok) expect(tooHigh.error.kind).toBe('band-out-of-domain');

    const inverted = bandFromHz(1e12, 1e10);
    expect(inverted.ok).toBe(false);
    if (!inverted.ok) expect(inverted.error.kind).toBe('bad-band-range');
  });

  it('answers gives and takes across all 16 families x 12 bands with zero silent zeros and exact share partitions', () => {
    const matrix = familyTwelveBandMatrix(steps(1000), 7);
    expect(matrix.ok).toBe(true);
    if (!matrix.ok) return;
    expect(matrix.value).toHaveLength(FAMILY_IDS.length * TWELVE_BANDS.length);

    let darkCount = 0;
    let shiningCount = 0;
    for (const cell of matrix.value) {
      expect(Number.isFinite(cell.totalWatts)).toBe(true);
      expect(cell.totalWatts).toBeGreaterThanOrEqual(0);
      if (cell.totalWatts === 0) {
        darkCount++;
        expect(cell.status).toBe('dark');
        expect(cell.explanation.startsWith('Dark, because ')).toBe(true);
      } else {
        shiningCount++;
        expect(cell.status).toBe('shining');
        expect(cell.explanation.length).toBeGreaterThan(5);
      }
      for (const s of [cell.reflected, cell.letThrough, cell.swallowed, cell.spread]) {
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(1);
      }
      expect(cell.reflected + cell.letThrough + cell.swallowed + cell.spread).toBeCloseTo(1, 9);
      expect(cell.source.length).toBeGreaterThan(3);
    }
    expect(darkCount).toBeGreaterThan(10);
    expect(shiningCount).toBeGreaterThan(100);
  });

  it('conserves totalWatts over 4*pi steradians for every direction class', () => {
    const vis = bandByName('visible');
    expect(vis.ok).toBe(true);
    if (!vis.ok) return;

    for (const dirClass of DIRECTION_CLASSES) {
      const part: EmissionPart = {
        name: `test-${dirClass}`,
        family: 'ships',
        mechanism: 'unit sphere test',
        direction: dirClass as DirectionClass,
        watts: 100,
        axis: [0, 0, 1],
        halfAngleRad: 0.35,
        bipolar: true,
        basis: 'theory',
        source: 'unit test',
      };
      const reading = buildGivesReading({
        address: `test:${dirClass}`,
        family: 'ships',
        band: vis.value,
        moment: 0n,
        areaM2: 1,
        parts: [part],
      });
      expect(reading.ok).toBe(true);
      if (!reading.ok) continue;

      const integrated = integrateOverSphere(d =>
        directionalIntensityWPerSr(reading.value, d, {
          sunDir: [1, 0, 0],
          surfaceNormal: [0, 0, 1],
          discPole: [0, 0, 1],
          beamAxis: [0, 0, 1],
          beamHalfAngleRad: 0.35,
          bipolarBeam: true,
        }),
      );
      expect(Math.abs(integrated - 100) / 100, dirClass).toBeLessThan(0.02);
    }
  });

  it('explains dark states explicitly for unfed black holes, airless skies, empty towns and voids', () => {
    const vis = bandByName('visible');
    const gamma = bandByName('gamma');
    expect(vis.ok && gamma.ok).toBe(true);
    if (!vis.ok || !gamma.ok) return;

    const hole = gives('sample:hole:quiet', 0n, vis.value);
    expect(hole.ok).toBe(true);
    if (hole.ok) {
      expect(hole.value.totalWatts).toBe(0);
      expect(hole.value.darkBecause).toMatch(/^Dark, because .*Hawking/);
    }
    const holeTake = takes('sample:hole:quiet', vis.value);
    expect(holeTake.ok && holeTake.value.swallowed).toBe(1);

    const emptyTown = gives({ kind: 'towns', address: 'town:ghost', areaM2: 1e5, population: 0, ambientTemperatureK: 250 }, 0n, vis.value);
    expect(emptyTown.ok && emptyTown.value.darkBecause).toMatch(/^Dark, because no settlement/);

    const voidGamma = gives('sample:web:void', 0n, gamma.value);
    expect(voidGamma.ok && voidGamma.value.darkBecause).toMatch(/^Dark, because cosmic void/);
  });
});

describe('Planck law, Stefan-Boltzmann and Kirchhoff energy conservation', () => {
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
      { kind: 'ground', address: 'g:basalt', areaM2: 1, material: 'basalt', temperatureK: 290 },
      solarLoad,
      { radiatingAreaM2: 1.0 },
    );
    const snowEq = keepEnergy(
      { kind: 'ground', address: 'g:snow', areaM2: 1, material: 'snow', temperatureK: 260 },
      solarLoad,
      { radiatingAreaM2: 1.0 },
    );
    expect(basaltEq.ok && snowEq.ok).toBe(true);
    if (!basaltEq.ok || !snowEq.ok) return;

    expect(basaltEq.value.totalEnergyOutWatts).toBeCloseTo(basaltEq.value.totalEnergyInWatts, 6);
    expect(snowEq.value.totalEnergyOutWatts).toBeCloseTo(snowEq.value.totalEnergyInWatts, 6);
    expect(snowEq.value.equilibriumTemperatureK).toBeLessThan(basaltEq.value.equilibriumTemperatureK);

    for (const target of ['sample:sea:water', 'sample:living:canopy', 'sample:town:50000'] as const) {
      const bal = keepEnergy(target, solarLoad, { radiatingAreaM2: 2.0, internalWatts: 150 });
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
    const swarm: SwarmRecord = {
      kind: 'swarms',
      address: 'sys:swarm',
      coverageFraction: 0.35,
      orbitRadiusM: AU,
      starTemperatureK: SUN_K,
      starRadiusM: SUN_M,
    };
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

    const xGround = takes(airGround, softX.value);
    const xOrbit = takes(airOrbit, softX.value);
    const visGround = takes(airGround, vis.value);
    const lGround = takes(airGround, lBand.value);
    const hfGround = takes(airGround, hfBand.value);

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

    const deerAtNight: LivingBodyRecord = {
      kind: 'living-bodies',
      address: 'animal:deer',
      organism: 'warm-animal',
      areaM2: 1.8,
      massKg: 85,
      temperatureK: 285,
      incidentIrradianceWm2: 0,
    };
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

describe('whole galaxies against published 12-band totals and continuous wavelength sweep', () => {
  it('matches published Milky Way luminosity totals across the 12 canonical bands', () => {
    const mw = twelveBandRow('sample:galaxy:milky_way', 0n);
    expect(mw.ok).toBe(true);
    if (!mw.ok) return;
    const b = mw.value.bandsWatts;

    const starlightEscapedW = b['near-uv'] + b.visible + b['near-ir'];
    expect(starlightEscapedW).toBeGreaterThan(6e36);
    expect(starlightEscapedW).toBeLessThan(2.5e37);

    const dustIrW = b['mid-ir'] + b['far-ir'] + b.submm;
    expect(dustIrW).toBeGreaterThan(2.5e36);
    expect(dustIrW).toBeLessThan(9e36);

    const xrayW = b['soft-xray'] + b['hard-xray'];
    expect(xrayW).toBeGreaterThan(1.0e32);
    expect(xrayW).toBeLessThan(2.0e33);

    expect(b.gamma).toBeGreaterThan(5e31);
    expect(b.gamma).toBeLessThan(5e32);

    // source: Strong et al. 2010, arXiv:1008.4330 Table 2: 9.12e38 erg/s from 0.1 to 100 GeV; the unknown galaxy spectrum is known to be too bright here (electron bremsstrahlung, see spectrum-emission.test.ts).
    const fermiBand = bandFromEv(1e8, 1e11, 'fermi-gev');
    expect(fermiBand.ok).toBe(true);
    if (fermiBand.ok) {
      const flat = gives('sample:galaxy:milky_way', 0n, fermiBand.value);
      expect(flat.ok && flat.value.totalWatts).toBeGreaterThan(0.5 * 9.12e31);
      expect(flat.ok && flat.value.totalWatts).toBeLessThan(3 * 9.12e31);
    }

    const wide = bandFromHz(1e6, 1e11);
    if (!wide.ok) return;
    const radio = gives('sample:galaxy:milky_way', 0n, wide.value);
    const synchrotronW = radio.ok ? radio.value.parts.find(p => p.name.includes('synchrotron halo'))!.watts : 0;
    // source: Strong et al. 2010, arXiv:1008.4330 Table 2: synchrotron 1 MHz to 100 GHz 2.76e38 erg/s, models 1.48e38 to 3.72e38.
    expect(synchrotronW).toBeGreaterThan(1.48e31);
    expect(synchrotronW).toBeLessThan(2 * 3.72e31);
  });

  it('answers every wavelength choice from 100 Hz to 1e20 eV for spiral, elliptical, merger and active nucleus', async () => {
    const archetypes = ['sample:galaxy:spiral', 'sample:galaxy:elliptical', 'sample:galaxy:merger', 'sample:galaxy:active_nucleus'] as const;
    const logMin = Math.log10(umOfNu(NU_MAX));
    const logMax = Math.log10(umOfNu(NU_MIN));

    for (let i = 0; i <= 16; i++) {
      await new Promise(done => setImmediate(done));
      const um = 10 ** (logMin + (i / 16) * (logMax - logMin));
      for (const widthLn of [0.04, 0.35, 1.8]) {
        const band = bandAroundUm(um, widthLn, `sweep-${i}-${widthLn}`);
        expect(band.ok).toBe(true);
        if (!band.ok) continue;

        for (const arch of archetypes) {
          const g = gives(arch, 0n, band.value);
          expect(g.ok, `${arch} at ${um} um`).toBe(true);
          if (!g.ok) continue;
          expect(Number.isFinite(g.value.totalWatts)).toBe(true);
          if (g.value.totalWatts === 0) {
            expect(g.value.darkBecause?.startsWith('Dark, because ')).toBe(true);
          } else {
            expect(g.value.parts.length).toBeGreaterThan(0);
          }
        }
      }
    }

    const elliptical = twelveBandRow('sample:galaxy:elliptical', 0n);
    const merger = twelveBandRow('sample:galaxy:merger', 0n);
    const agn = twelveBandRow('sample:galaxy:active_nucleus', 0n);
    expect(elliptical.ok && merger.ok && agn.ok).toBe(true);
    if (!elliptical.ok || !merger.ok || !agn.ok) return;

    expect(merger.value.bandsWatts['far-ir']).toBeGreaterThan(50 * elliptical.value.bandsWatts['far-ir']);
    expect(agn.value.bandsWatts['hard-xray']).toBeGreaterThan(100 * elliptical.value.bandsWatts['hard-xray']);
    expect(agn.value.bandsWatts.radio).toBeGreaterThan(50 * elliptical.value.bandsWatts.radio);
  });
});

describe('place sources, contact eclipses, retarded dating and late light echoes', () => {
  const sun: StarCoronaRecord = {
    kind: 'stars-and-corona',
    address: 'sol',
    seed: 1,
    massKg: SUN_KG,
    radiusM: SUN_M,
    temperatureK: SUN_K,
    rotationDayS: 25.4 * 86400,
    ageGyr: 4.6,
    metalsDex: 0,
  };

  it('keeps total irradiance invariant across maxStrong splits and eclipses hidden sources via contact', () => {
    const full = FULL_SPECTRUM_BAND;
    const moonBlocking = sourcesForPlace({
      observerPositionM: [0, 0, 0],
      moment: steps(1000),
      band: full,
      candidates: [
        { id: 'sun', address: sun, positionAt: [AU, 0, 0], radiusM: SUN_M },
        {
          id: 'moon',
          address: {
            kind: 'worlds-day-night',
            address: 'luna',
            seed: 2,
            worldMake: 'rock',
            massKg: 7.34e22,
            radiusM: 1.7374e6,
            warmthK: 220,
            pressurePa: 0,
            rotationDayS: 27.3 * 86400,
            ageGyr: 4.5,
            starTemperatureK: SUN_K,
            starRadiusM: SUN_M,
            starDistanceM: AU,
          },
          positionAt: [3.7e8, 0, 0],
          radiusM: 1.85e6,
          sunDir: [1, 0, 0],
        },
      ],
    });
    expect(moonBlocking.ok).toBe(true);
    if (!moonBlocking.ok) return;
    expect(moonBlocking.value.hidden.some(h => h.id === 'sun' && h.hiddenBehind === 'moon')).toBe(true);

    const clearCandidates = [0, 1, 2, 3, 4].map(k => ({
      id: `star-${k}`,
      address: { ...sun, address: `star:${k}` },
      positionAt: [AU * (k + 1), AU * 0.3 * k, 0] as const,
      radiusM: SUN_M,
    }));

    const totals: number[] = [];
    for (const maxStrong of [0, 1, 2, 8]) {
      const res = sourcesForPlace({
        observerPositionM: [0, 0, 0],
        moment: steps(1000),
        band: full,
        candidates: clearCandidates,
        diffuseBackgroundWm2: 0.05,
        maxStrong,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.strong.length).toBeLessThanOrEqual(maxStrong);
      totals.push(res.value.totalIrradianceWm2);
      if (maxStrong === 0) {
        expect(res.value.background.meanDirection?.[0]).toBeGreaterThan(0.9);
        expect(res.value.background.anisotropy).toBeGreaterThan(0.9);
      }
    }
    for (const tot of totals) expect(tot).toBeCloseTo(totals[0]!, 9);
    expect(totals[0]!).toBeGreaterThan(1350);
  });

  it('sees a moving source where it was when the light left', () => {
    const res = sourcesForPlace({
      observerPositionM: [0, 0, 0], moment: steps(1000), band: TWELVE_BANDS[5]!,
      candidates: [{ id: 'mover', address: sun, positionAt: t => [(100 + 0.1 * seconds(t)) * LIGHT_SPEED_M_S, 0, 0] }],
    });
    expect(res.ok && res.value.strong[0]!.lightDelayS).toBeCloseTo(900 / 11 + 100, 0);
  });

  it('delivers transient flares at retarded t_emit = t_obs - d/c and late echoes along longer reflector ways', () => {
    const vis = bandByName('visible');
    expect(vis.ok).toBe(true);
    if (!vis.ok) return;

    const dDirectM = 100 * LIGHT_SPEED_M_S;
    const reflPosM = [50 * LIGHT_SPEED_M_S, (50 * Math.sqrt(3)) * LIGHT_SPEED_M_S, 0] as const;
    const flareCandidate = {
      id: 'nova-flash',
      address: sun,
      positionAt: [dDirectM, 0, 0] as const,
      dated: { start: steps(0), peak: steps(5), end: steps(10) },
    };
    const dustSheet = {
      id: 'dust-echo-cloud',
      address: { kind: 'dust' as const, address: 'echo:dust', areaM2: 1e18, tauV: 1.5, heatingU: 1 },
      positionAt: reflPosM,
      crossSectionAreaM2: 1e18,
    };

    const askAt = (sec: number) =>
      sourcesForPlace({
        observerPositionM: [0, 0, 0],
        moment: steps(sec),
        band: vis.value,
        candidates: [flareCandidate],
        reflectors: [dustSheet],
      });

    const at50 = askAt(50);
    const at105 = askAt(105);
    const at205 = askAt(205);
    expect(at50.ok && at105.ok && at205.ok).toBe(true);
    if (!at50.ok || !at105.ok || !at205.ok) return;

    expect(at50.value.totalIrradianceWm2).toBe(0);

    expect(at105.value.strong).toHaveLength(1);
    expect(at105.value.strong[0]!.id).toBe('nova-flash');
    expect(at105.value.strong[0]!.isEcho).toBe(false);
    expect(at105.value.strong[0]!.lightDelayS).toBeCloseTo(100, 3);

    expect(at205.value.strong).toHaveLength(1);
    const echo = at205.value.strong[0]!;
    expect(echo.isEcho).toBe(true);
    expect(echo.echoOf).toBe('nova-flash');
    expect(echo.viaReflector).toBe('dust-echo-cloud');
    expect(echo.lightDelayS).toBeCloseTo(200, 2);
    expect(echo.extraEchoDelayS).toBeCloseTo(100, 2);
    expect(echo.direction[1]).toBeGreaterThan(0.8);
  });
});

describe('level consistency, BASE.md clock/order determinism, feeds, bridge and planted faults', () => {
  it('makes far sums equal near sums across all 12 bands for town districts, ground tiles and canopy stands', () => {
    const town: TownRecord = {
      kind: 'towns',
      address: 'town:metro',
      areaM2: 4e7,
      population: 200000,
      ambientTemperatureK: 288,
      beaconWatts: 5000,
      incidentIrradianceWm2: 240,
    };
    const districts = decomposeTownDistricts(town, 5).map(d => ({ address: d }));
    const townCmp = compareLevelsAcrossBands(town, districts, 0n);
    expect(townCmp.ok && townCmp.value.maxRelativeDifference).toBeLessThan(1e-12);

    const ground: GroundPatchRecord = {
      kind: 'ground',
      address: 'ground:tile',
      areaM2: 16,
      material: 'granite',
      temperatureK: 295,
      incidentIrradianceWm2: 450,
    };
    const subGround = decomposeGroundTile(ground, 4).map(g => ({ address: g }));
    const groundCmp = compareLevelsAcrossBands(ground, subGround, 0n);
    expect(groundCmp.ok && groundCmp.value.maxRelativeDifference).toBeLessThan(1e-12);

    const canopy: LivingBodyRecord = {
      kind: 'living-bodies',
      address: 'canopy:stand',
      organism: 'plant-canopy',
      areaM2: 25,
      temperatureK: 292,
      bioluminescenceW: 0.05,
      incidentIrradianceWm2: 380,
    };
    const trees = decomposeCanopyStand(canopy, 5).map(c => ({ address: c }));
    const canopyCmp = compareLevelsAcrossBands(canopy, trees, 0n);
    expect(canopyCmp.ok && canopyCmp.value.maxRelativeDifference).toBeLessThan(1e-12);
  });

  it('produces bit-identical answers regardless of clock jump vs 32/256 Hz stepping or query order', () => {
    const targetMoment: Moment = steps(12);
    let m32: Moment = 0n;
    for (let i = 0; i < 12 * 32; i++) {
      m32 += steps(1 / 32);
      if (i % 64 === 0) gives('sample:star:17', m32, TWELVE_BANDS[5]!, { seed: 42 });
    }
    let m256: Moment = 0n;
    for (let i = 0; i < 12 * 256; i++) m256 += steps(1 / 256);
    expect(m32).toBe(targetMoment);
    expect(m256).toBe(targetMoment);

    const sky = openCatalogue({ seed: 42 });
    const at = sky.search({ eta: nowIn(NONE).eta, logStars: [9.5, 12], satellite: false, reach: 60 }, { cell: [0, 0, 0], offset: [0, 0, 0] }, 1)[0]!;
    const realGalaxy = `galaxy:${[at.level, ...at.cell, ...at.path].join('/')}`;
    expect(gives(realGalaxy, targetMoment, TWELVE_BANDS[5]!, { seed: 42 }).ok).toBe(true);
    const targets = ['sample:star:17', 'sample:dead-star:pulsar', realGalaxy, 'sample:world:earth', 'sample:town:80000'] as const;
    const forward = targets.flatMap(t =>
      TWELVE_BANDS.map(b => {
        const r = gives(t, targetMoment, b, { seed: 42 });
        return r.ok ? r.value.totalWatts : -1;
      }),
    );

    const steppedReverse = [...targets]
      .reverse()
      .flatMap(t =>
        [...TWELVE_BANDS].reverse().map(b => {
          const r = gives(t, m32, b, { seed: 42 });
          return r.ok ? r.value.totalWatts : -1;
        }),
      )
      .reverse();

    expect(steppedReverse).toEqual(forward);
  });

  it('serves downstream feeds, engine substances, carried lamps, askLightVerb and register fields', async () => {
    const vis = bandByName('visible');
    expect(vis.ok).toBe(true);
    if (!vis.ok) return;

    const frame = frameLookFeed(vis.value);
    expect(frame.unitWm2SrHz).toBeCloseTo(3.631e-32, 40);
    expect(frame.whiteWm2SrHz).toBeGreaterThan(1e-12);

    const st = starTreeFeed('sample:star:7', 10 * 3.08567758e16, [0, 0, 1], 0n, vis.value);
    expect(st.ok && st.value.abMagnitude !== null && Number.isFinite(st.value.abMagnitude)).toBe(true);

    const fuvObs = bandFromUm(0.45, 0.55, 'high-z-lyman');
    expect(fuvObs.ok).toBe(true);
    if (fuvObs.ok) {
      const telZ0 = telescopeFeed('sample:galaxy:spiral', 3e23, 0, 6.5, 0n, fuvObs.value);
      const telZ5 = telescopeFeed('sample:galaxy:spiral', 3e23, 5.2, 6.5, 0n, fuvObs.value);
      expect(telZ0.ok && telZ5.ok).toBe(true);
      if (telZ0.ok && telZ5.ok) {
        expect(telZ5.value.igmTransmission).toBeLessThan(telZ0.value.igmTransmission);
        expect(telZ0.value.collectedPhotonsPerS).toBeGreaterThan(0);
      }
    }

    const sunCand = [{ id: 'sun', address: 'sample:star:7', positionAt: [0, 0, AU] as const, radiusM: SUN_M }];
    const earthAir: AirWindowsRecord = {
      kind: 'air-windows',
      address: 'air:earth',
      areaM2: 1,
      surfacePressurePa: 101325,
      observerAltitudeM: 0,
      gravityMS2: 9.80665,
      temperatureK: 288,
      gases: { o2: 0.21, co2: 0.0004 },
      wetSurface: true,
    };
    const senses = sensesFeed({ observerPositionM: [0, 0, 0], observerNormal: [0, 0, 1], airAbove: earthAir, moment: 0n, candidates: sunCand });
    const lifeGround = lifeWebFeed({ observerPositionM: [0, 0, 0], observerNormal: [0, 0, 1], airAbove: earthAir, moment: 0n, candidates: sunCand });
    const lifeSpace = lifeWebFeed({ observerPositionM: [0, 0, 0], moment: 0n, candidates: sunCand });
    expect(senses.ok && senses.value.photopicLux).toBeGreaterThan(20000);
    expect(lifeGround.ok && lifeGround.value.ppfdUmolM2S).toBeGreaterThan(500);
    expect(lifeGround.ok && lifeSpace.ok && lifeGround.value.uvc100To280Wm2).toBeLessThan(1e-3 * (lifeSpace.ok ? lifeSpace.value.uvc100To280Wm2 : 0));

    const star: StarCoronaRecord = {
      kind: 'stars-and-corona',
      address: 'civ:star',
      seed: 3,
      massKg: SUN_KG,
      radiusM: SUN_M,
      temperatureK: SUN_K,
      rotationDayS: 25 * 86400,
      ageGyr: 4.6,
      metalsDex: 0,
    };
    const world: WorldDayNightRecord = {
      kind: 'worlds-day-night',
      address: 'civ:world',
      seed: 3,
      worldMake: 'sea',
      massKg: EARTH_KG,
      radiusM: EARTH_M,
      warmthK: 288,
      pressurePa: 101325,
      rotationDayS: 86400,
      ageGyr: 4.5,
      starTemperatureK: SUN_K,
      starRadiusM: SUN_M,
      starDistanceM: AU,
      nightCityPowerW: 5e12,
    };
    const swarm: SwarmRecord = {
      kind: 'swarms',
      address: 'civ:swarm',
      coverageFraction: 0.25,
      orbitRadiusM: AU,
      starTemperatureK: SUN_K,
      starRadiusM: SUN_M,
      beaconWatts: 1e12,
    };
    const mid = TWELVE_BANDS.find(x => x.id === 'mid-ir')!;
    const civ = civilisationsFeed({
      systemAddress: 'civ:sys',
      star,
      worlds: [world],
      swarm,
      observerDistanceM: 10 * LIGHT_SPEED_M_S,
      observerMoment: steps(1000),
    });
    expect(civ.ok).toBe(true);
    if (civ.ok) {
      expect(civ.value.lightLagS).toBeCloseTo(10, 5);
      expect(civ.value.opticalDeficitShare).toBeGreaterThan(0.2);
      const hot = blackBodySurfaceWatts;
      const midIr = (k: number) => hot(mid, k, 1).watts / (STEFAN_BOLTZMANN_W_M2_K4 * k ** 4);
      const collectorK = (star.radiusM ** 2 * star.temperatureK ** 4 / (1.75 * AU * AU)) ** 0.25;
      const byLaw = 0.75 + 0.25 * midIr(collectorK) / midIr(star.temperatureK);
      expect(civ.value.midIrExcessRatio / byLaw).toBeGreaterThan(0.85);
      expect(civ.value.midIrExcessRatio / byLaw).toBeLessThan(1.15);
      expect(civ.value.beacon1420FluxWm2).toBeGreaterThan(0);
    }

    const goldTakes = engineSubstanceTakes('gold', vis.value);
    const leafTakes = engineSubstanceTakes('leaf tissue', vis.value, 0.0002);
    const goldHeat = engineSubstanceThermalGives('gold', 350, 1, 0n, bandByName('mid-ir').ok ? (bandByName('mid-ir') as { ok: true; value: typeof vis.value }).value : vis.value);
    const lampOn = carriedLampGives({ torch: { degrees: 24, lumens: 900, kelvin: 4500 } }, 0n, vis.value);
    const lampOff = carriedLampGives({}, 0n, vis.value);
    expect(goldTakes.ok && goldTakes.value.reflected).toBeGreaterThan(0.4);
    expect(leafTakes).toMatchObject({ ok: true });
    expect(leafTakes.ok && leafTakes.value.spread + leafTakes.value.letThrough).toBeGreaterThan(0);
    expect(goldHeat.ok && goldHeat.value.totalWatts).toBeGreaterThan(0);
    expect(lampOn.ok && lampOn.value.byDirection.beamed).toBeGreaterThan(0);
    expect(lampOff.ok && lampOff.value.darkBecause).toMatch(/^Dark, because /);

    const ptr = inspectPointerSpectrum('sample:world:earth', 0n);
    const show = showcaseTwelveBands(1, 0n);
    expect(ptr.ok && ptr.value.bands).toHaveLength(12);
    expect(show.ok && show.value.town.totalWatts).toBeGreaterThan(0);

    const verbShow = await askLightVerb({ args: ['showcase'], flags: {}, seed: 1, moment: 0n, address: null });
    const verbPtr = await askLightVerb({ args: ['pointer', 'sample:town:50000'], flags: { band: 'mid-ir' }, seed: 1, moment: 0n, address: null });
    const verbBad = await askLightVerb({ args: ['unknown-subverb'], flags: {}, seed: 1, moment: 0n, address: null });
    expect(verbShow.ok).toBe(true);
    expect(verbPtr.ok).toBe(true);
    expect(verbBad.ok).toBe(false);

    const sky = openCatalogue({ seed: 1 }), eta = nowIn(NONE).eta;
    const at = sky.search({ eta, logStars: [9.5, 12], satellite: false, reach: 60 }, { cell: [0, 0, 0], offset: [0, 0, 0] }, 1)[0]!;
    const fakeSite = {
      time: 0n,
      point: { altitudeM: 0 },
      record: () => valueOf(sky.recordNow(at, eta)),
      sun: () => ({ id: 'a', seed: 1, mass: SUN_KG, radius: SUN_M, temperature: SUN_K, day: 25 * 86400 }),
      system: () => ({ spec: { seed: 1, age: 4.6, metals: 0 } }),
      body: () => ({ id: 'p1', seed: 2, make: 'sea', mass: EARTH_KG, radius: EARTH_M, warmth: 288, air: 101325, day: 86400, tide: 0, orbit: { a: AU } }),
      planet: () => ({ gases: { o2: 0.21, co2: 0.0004 } }),
    } as unknown as FieldSite;
    expect(lightFields.length).toBeGreaterThanOrEqual(18);
    for (const f of lightFields) {
      const val = f.sample!(fakeSite);
      expect(val !== null && Number.isFinite(val), f.id).toBe(true);
    }
  });

  it('catches a planted silent dark and a broken partition', () => {
    const vis = bandByName('visible');
    expect(vis.ok).toBe(true);
    if (!vis.ok) return;

    const plantedSilent = buildGivesReading({
      address: 'planted:silent',
      family: 'ground',
      band: vis.value,
      moment: 0n,
      areaM2: 1,
      parts: [],
    });
    expect(plantedSilent.ok).toBe(false);
    if (!plantedSilent.ok) expect(plantedSilent.error.kind).toBe('silent-dark');

    const plantedPartition = buildTakesReading({
      address: 'planted:partition',
      family: 'ground',
      band: vis.value,
      reflected: 0.5,
      letThrough: 0.4,
      swallowed: 0.4,
      spread: 0,
      opticalDepth: 1,
      basis: 'theory',
      source: 'planted test',
      reason: 'planted bad sum',
    });
    expect(plantedPartition.ok).toBe(false);
    if (!plantedPartition.ok) expect(plantedPartition.error.kind).toBe('broken-partition');
  });
});

describe('addresses, redshift and what stands in the way', () => {
  it('refuses what it does not have instead of making something up', () => {
    for (const address of ['star:7', 'town:5', 'sample:gas:warm', 'sample:ground:marble', 'sample:world:pluto', 'galaxy:0/0/0/0/0', 'galaxy:8/999999/0/0/4000']) {
      const res = gives(address, 0n, TWELVE_BANDS[5]!);
      expect(res.ok, address).toBe(false);
    }
  });

  it('keeps the flux of the whole band over redshift', () => {
    const observed = bandFromUm(0.45, 0.55);
    if (!observed.ok) return;
    const z = 1, distanceM = 3e25;
    const near = telescopeFeed('sample:galaxy:spiral', distanceM, z, 6.5, 0n, observed.value);
    expect(near.ok).toBe(true);
    if (!near.ok) return;
    const rest = gives('sample:galaxy:spiral', 0n, near.value.restBand);
    if (!rest.ok) return;
    const width = observed.value.nuHiHz - observed.value.nuLoHz;
    const flux = near.value.fluxDensityJy * 1e-26 * width;
    expect(flux / (rest.value.totalWatts * near.value.igmTransmission / (4 * Math.PI * distanceM ** 2))).toBeCloseTo(1, 9);
  });

  it('hides a source behind what contact hits', () => {
    const asked: number[] = [];
    const shade = (state: 'hit' | 'free') => contactShade({
      cast: ask => {
        asked.push(Math.hypot(...ask.wayM));
        return state === 'free' ? { state, distanceM: 1000 } : { state: 'hit', what: 'wall' } as unknown as Cast;
      },
    }, { frame: {} as Frame, cell: [0, 0, 0], offset: [0, 0, 0] }, 1000);
    const ask = (contact: ContactOcclusionFace) => sourcesForPlace({
      observerPositionM: [0, 0, 0], moment: 0n, band: TWELVE_BANDS[5]!, contact,
      candidates: [{ id: 'sun', address: 'sample:star:7', positionAt: [0, 0, AU], radiusM: SUN_M }],
    });
    const hidden = ask(shade('hit')), open = ask(shade('free'));
    expect(hidden.ok && hidden.value.totalIrradianceWm2).toBe(0);
    expect(hidden.ok && hidden.value.hidden[0]!.hiddenBehind).toBe('wall');
    expect(open.ok && open.value.totalIrradianceWm2).toBeGreaterThan(0);
    expect(asked[0]).toBeCloseTo(1000, 6);
  });
});

import { describe, expect, it } from 'vitest';
import { solarLuminosityW, parsecM } from '../../../../../src/core/physics/constants';
import { bandByName } from '../../../../../src/core/physics/light/spectrum/bands';
import { cofactorPullback, domainWarp3, fluxTubeField, gradNoise3, gradNoise3x3, gradNoiseValue3x3Into } from '../../../../../src/makers/cosmos/jets/noise';
import {
  ageingCutoff,
  breakFrequencyFromLossGHz,
  breakFrequencyGHz,
  cmbFieldMicroG,
  equipartitionFieldGauss,
  maxPolarisationShare,
  relativisticBeaming,
} from '../../../../../src/makers/cosmos/jets/synchrotron';
import { decodeStoredFlow, loadYoungStarFlow, sampleStoredFlow } from '../../../../../src/makers/cosmos/jets/stored-flow';
import { buildCavityOpticalDepthTable, buildYoungStarJet, mergePulses, outflowCavityDustTauPerAu } from '../../../../../src/makers/cosmos/jets/pulses';
import {
  buildGalacticHeartJet,
  buildTorusOpticalDepthTable,
  clusterHotGasDensitySquared,
  fanaroffRileyIndex,
  ramPressureBendKpc,
  torusEscapeAtDirection,
} from '../../../../../src/makers/cosmos/jets/nucleus';
import {
  buildFlowTube,
  sampleFlowTube,
  storedFlowHandoverWeights,
  tubeHandoverWeights,
  tubeLineLight,
} from '../../../../../src/makers/cosmos/jets/tube';
import {
  developLinearRgb,
  jetBandPower,
  jetLightPictureItems,
  marchJetSystem,
  marchStoredFlow,
  marchTorusBands,
  marchYsoBands,
} from '../../../../../src/makers/cosmos/jets/march';
import { feedingAt } from '../../../../../src/makers/cosmos/holes/feeding';
import { lobesOf } from '../../../../../src/makers/cosmos/holes/lobes';
import { gravityRadius } from '../../../../../src/universe/systems/stars/hole';
import { solarMassKg } from '../../../../../src/core/physics/constants';
import { valueOf } from '../../../names/value';

describe('noise and divergence-free magnetic flux tubes', () => {
  it('computes analytic gradient derivatives matching central finite differences', () => {
    const eps = 1e-5;
    const x = 1.37, y = -2.14, z = 0.83;
    const s = gradNoise3(x, y, z, 42);
    const dx = (gradNoise3(x + eps, y, z, 42).value - gradNoise3(x - eps, y, z, 42).value) / (2 * eps);
    const dy = (gradNoise3(x, y + eps, z, 42).value - gradNoise3(x, y - eps, z, 42).value) / (2 * eps);
    const dz = (gradNoise3(x, y, z + eps, 42).value - gradNoise3(x, y, z - eps, 42).value) / (2 * eps);
    expect(s.dx).toBeCloseTo(dx, 5);
    expect(s.dy).toBeCloseTo(dy, 5);
    expect(s.dz).toBeCloseTo(dz, 5);
    const full3 = gradNoise3x3(x, y, z, 42);
    const fast3 = new Float64Array(3);
    gradNoiseValue3x3Into(x, y, z, 42, fast3);
    expect(fast3[0]).toBeCloseTo(full3.a.value, 12);
    expect(fast3[1]).toBeCloseTo(full3.b.value, 12);
    expect(fast3[2]).toBeCloseTo(full3.c.value, 12);
  });

  it('produces divergence-free flux tubes even after cofactor pullback through a domain warp', () => {
    const eps = 1e-4;
    const evalField = (x: number, y: number, z: number) => {
      const w = domainWarp3(x, y, z, 117, 0.35);
      const raw = fluxTubeField(w.point[0], w.point[1], w.point[2], 91, 0.35, 0.32, 0.9);
      return cofactorPullback(w.jacobian, raw);
    };
    let divSum = 0;
    let magSum = 0;
    let activePoints = 0;
    for (let ix = 0; ix < 12; ix++) {
      for (let iy = 0; iy < 12; iy++) {
        const x = 0.35 * ix + 0.13;
        const y = 0.35 * iy - 1.21;
        const z = 0.41 * ((ix + iy) % 5) + 0.27;
        const c = evalField(x, y, z);
        if (Math.hypot(c[0], c[1], c[2]) < 1e-4) continue;
        activePoints++;
        const bxP = evalField(x + eps, y, z), bxM = evalField(x - eps, y, z);
        const byP = evalField(x, y + eps, z), byM = evalField(x, y - eps, z);
        const bzP = evalField(x, y, z + eps), bzM = evalField(x, y, z - eps);
        const dBxDx = (bxP[0] - bxM[0]) / (2 * eps);
        const dByDy = (byP[1] - byM[1]) / (2 * eps);
        const dBzDz = (bzP[2] - bzM[2]) / (2 * eps);
        const div = Math.abs(dBxDx + dByDy + dBzDz);
        const gradNorm = Math.hypot(dBxDx, dByDy, dBzDz);
        divSum += div;
        magSum += gradNorm;
      }
    }
    expect(activePoints).toBeGreaterThan(5);
    expect(divSum / magSum).toBeLessThan(0.02);
  });
});

describe('synchrotron ageing, beaming and equipartition laws', () => {
  it('matches CMB field scaling, break inverse-square age law, polarisation limit and Doppler beaming ratio', () => {
    expect(cmbFieldMicroG(0)).toBeCloseTo(3.24, 1);
    expect(cmbFieldMicroG(1)).toBeCloseTo(cmbFieldMicroG(0) * 4, 4);
    const b1 = valueOf(breakFrequencyGHz(20, 10, 0));
    const b2 = valueOf(breakFrequencyGHz(20, 20, 0));
    expect(b2).toBeCloseTo(b1 / 4, 10);
    expect(breakFrequencyGHz(-5, 10, 0)).toMatchObject({ ok: false, error: { kind: 'invalid-jet-parameter' } });

    const cmb0 = cmbFieldMicroG(0);
    const constLoss = (20 * 20 + cmb0 * cmb0) * 10;
    expect(valueOf(breakFrequencyFromLossGHz(20, constLoss, 0))).toBeCloseTo(b1, 10);
    const expandedLoss = constLoss + (10 * 10 + cmb0 * cmb0) * 10;
    expect(valueOf(breakFrequencyFromLossGHz(10, expandedLoss, 0))).toBeLessThan(b1);

    expect(maxPolarisationShare(0.7)).toBeCloseTo(3.4 / (2.4 + 7 / 3), 6);
    expect(ageingCutoff(-2, 0.65)).toBeGreaterThan(ageingCutoff(0, 0.65));
    expect(ageingCutoff(0, 0.65)).toBeGreaterThan(ageingCutoff(0.8, 0.65));

    const beta = 0.7;
    const alpha = 0.65;
    const cosTheta = Math.cos((40 * Math.PI) / 180);
    const view: [number, number, number] = [Math.sin((40 * Math.PI) / 180), 0, cosTheta];
    const approaching = relativisticBeaming([0, 0, 1], view, [0, 1, 0], beta);
    const receding = relativisticBeaming([0, 0, -1], view, [0, 1, 0], beta);
    const expectedRatio = Math.pow((1 + beta * cosTheta) / (1 - beta * cosTheta), 2 + alpha);
    const gotRatio = Math.pow(approaching.doppler / receding.doppler, 2 + alpha);
    expect(gotRatio).toBeCloseTo(expectedRatio, 6);

    const eq = valueOf(equipartitionFieldGauss(1e-36, 1.4e9, 0.65));
    expect(eq.magneticGauss).toBeGreaterThan(1e-7);
    expect(eq.magneticGauss).toBeLessThan(1e-2);
    expect(eq.electronNorm).toBeGreaterThan(0);
  });
});

describe('stored RFLW flow reader (flow-young-star.flow)', () => {
  it('unpacks all 6 mip levels, builds block clearance maps, conserves far-view points and rejects corrupt data', async () => {
    const piece = valueOf(await loadYoungStarFlow());
    expect(piece.header.name).toBe('young-star');
    expect(piece.header.spectrum).toBe('shock');
    expect(piece.header.dims).toEqual([768, 128, 128]);
    expect(piece.levels).toHaveLength(6);
    expect(piece.header.points).toHaveLength(64);

    const sumShares = [0, 0, 0];
    for (const pt of piece.header.points) {
      sumShares[0]! += pt.shares[0];
      sumShares[1]! += pt.shares[1];
      sumShares[2]! += pt.shares[2];
    }
    expect(sumShares[0]).toBeCloseTo(1, 2);
    expect(sumShares[1]).toBeCloseTo(1, 2);
    expect(sumShares[2]).toBeCloseTo(1, 2);

    let skippedFine = 0;
    for (let i = 0; i < piece.fineClearance.length; i++) if (piece.fineClearance[i]! > 0) skippedFine++;
    expect(skippedFine / piece.fineClearance.length).toBeGreaterThan(0.35);

    const centerSample = sampleStoredFlow(piece, piece.header.star[0], piece.header.star[1], piece.header.star[2], 0);
    expect(centerSample.every(Number.isFinite)).toBe(true);

    const march = marchStoredFlow(piece, { widthPx: 96, heightPx: 48, band: 'opening-filters' });
    expect(march.totalFlux).toBeGreaterThan(0);
    expect(march.peakLinear).toBeGreaterThan(0);
    expect(march.readsTaken).toBeLessThan(march.stepsTaken * 1.1);

    const bad = await decodeStoredFlow(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).buffer);
    expect(bad).toMatchObject({ ok: false, error: { kind: 'corrupt-flow-piece', what: 'magic' } });
  });
});

describe('young-star ballistic shocks, cavities and visible vs infrared bands', () => {
  it('conserves momentum through overtaking mergers and shows infrared piercing the equatorial disc shadow', () => {
    const pulsesA = mergePulses(600, 17, { meanSpeedKmS: 280, cadenceYears: 20, count: 40 });
    const pulsesB = mergePulses(600, 17, { meanSpeedKmS: 280, cadenceYears: 20, count: 40 });
    expect(pulsesA).toEqual(pulsesB);
    expect(pulsesA.length).toBeGreaterThan(3);
    expect(pulsesA.length).toBeLessThan(40);
    expect(pulsesA.some(p => p.massShare > 1.5)).toBe(true);

    const yso = buildYoungStarJet({
      address: '10/24/-26/-27/0>0/0/0/0/7',
      seed: 19,
      moment: 0n,
      ageMyr: 0.12,
      launchSpeedKmS: 260,
      lengthAu: 18000,
      halfAngleRad: 0.06,
      lineLuminositySuns: 0.03,
      starLuminosityW: 4 * solarLuminosityW,
      starTemperatureK: 4200,
      discScaleAu: 90,
      envelopeActive: true,
      cavityHalfAngleRad: 0.42,
      molecularDominated: false,
    });
    expect(yso.domain).toBe('young-star');
    expect(yso.tubes).toHaveLength(2);
    expect(yso.storedFlow?.piece).toBe('young-star');
    expect(yso.cavity?.kind).toBe('protostellar-bowl');

    const waistTau = outflowCavityDustTauPerAu(80, 0, 0, yso.cavity!);
    const poleTau = outflowCavityDustTauPerAu(0, 0, 2500, yso.cavity!);
    expect(waistTau).toBeGreaterThan(poleTau * 10);

    const cam = {
      eyeUnit: [0, 35000, 2500] as [number, number, number],
      lookAtUnit: [0, 0, 0] as [number, number, number],
      upUnit: [0, 0, 1] as [number, number, number],
      halfWidthUnit: 19000,
      widthPx: 64,
      heightPx: 36,
    };
    const vis = marchJetSystem(yso, cam, 'visible', { maxSteps: 90 });
    const nir = marchJetSystem(yso, cam, 'near-ir', { maxSteps: 90 });
    expect(vis.totalFlux).toBeGreaterThan(0);
    expect(nir.totalFlux).toBeGreaterThan(0);
    const midIdx = Math.floor(cam.heightPx / 2) * cam.widthPx + Math.floor(cam.widthPx / 2);
    expect(nir.transmission[midIdx]!).toBeGreaterThan(vis.transmission[midIdx]!);

    const visBand = valueOf(bandByName('visible'));
    const nirBand = valueOf(bandByName('near-ir'));
    expect(jetBandPower(yso, visBand).jetWatts).toBeGreaterThan(0);
    expect(jetBandPower(yso, nirBand).jetWatts).toBeGreaterThan(0);
  });
});

describe('galactic-heart FR-I/II lobes, bent tails, restarted relics, dusty rings and handover', () => {
  it('bends tails under cluster ram pressure, detects restarted outbursts and shields equatorial torus directions', () => {
    const straightBend = ramPressureBendKpc(1e38, 0.5, 2e-3, 0);
    const clusterBend = ramPressureBendKpc(2e37, 0.5, 5e-3, 1400);
    expect(straightBend.bendRadiusKpc).toBe(Infinity);
    expect(clusterBend.bendRadiusKpc).toBeLessThan(60);
    expect(fanaroffRileyIndex(5e38, 1e13)).toBeGreaterThan(0.8);
    expect(fanaroffRileyIndex(1e35, 1e13)).toBeLessThan(0.2);

    const history = [
      feedingAt(4.0, 2e8, 0.12, 1.2, 0.05),
      feedingAt(4.02, 2.02e8, 0.14, 1.2, 0.08),
      feedingAt(4.04, 2.03e8, 0.002, 0.8, 0.09),
      feedingAt(4.06, 2.03e8, 0.001, 0.8, 0.09),
      feedingAt(4.08, 2.04e8, 0.001, 0.8, 0.09),
      feedingAt(4.10, 2.06e8, 0.09, 1.1, 0.12),
      feedingAt(4.12, 2.08e8, 0.11, 1.1, 0.15),
    ];
    const last = history[history.length - 1]!;
    const rgM = gravityRadius(last.massSun * solarMassKg);
    const lobes = lobesOf(history, [0, 0, 1], rgM, 3e9, 4);

    const restarted = valueOf(buildGalacticHeartJet({
      address: '10/24/-26/-27/0',
      seed: 101,
      moment: 0n,
      massSun: last.massSun,
      spin: last.spin,
      eddington: last.eddington,
      luminosityW: last.luminosityW,
      jetPowerW: last.jetPowerW,
      torusCover: 0.45,
      dustRadiusM: 0.8 * parsecM,
      axis: [0, 0, 1],
      lobes,
      history,
      redshiftZ: 0.05,
      haloMassMsun: 4e13,
      ambientHydrogenCm3: 2e-3,
      ambientTemperatureK: 3e7,
      ambientMagneticMicroG: 8,
      galaxyVelocityKmS: [50, 0, 0],
    }));
    expect(restarted.causes.restarted).toBe(true);
    expect(restarted.tubes.some(t => t.label.includes('restarted-inner'))).toBe(true);
    expect(restarted.dustRing).toBeDefined();

    const table = buildTorusOpticalDepthTable(restarted.dustRing!, 0, [24, 16, 20]);
    const polarEscape = torusEscapeAtDirection(table, [0, 0, 1]);
    const eqEscape = torusEscapeAtDirection(table, [1, 0, 0]);
    expect(polarEscape).toBeGreaterThan(eqEscape * 5);

    const tail = valueOf(buildGalacticHeartJet({
      address: '10/24/-26/-27/1',
      seed: 102,
      moment: 0n,
      massSun: 1e8,
      spin: 0.65,
      eddington: 0.008,
      luminosityW: 1e37,
      jetPowerW: 3e37,
      torusCover: 0.25,
      dustRadiusM: 0.3 * parsecM,
      axis: [0, 0, 1],
      lobes: { energyJ: 1e52, lengthKpc: 85, headsKpc: [[0, 0, 85], [0, 0, -85]], meanAgeMyr: 45, radiusKpc: 3 },
      redshiftZ: 0.02,
      haloMassMsun: 2e14,
      ambientHydrogenCm3: 6e-3,
      ambientTemperatureK: 5e7,
      ambientMagneticMicroG: 6,
      galaxyVelocityKmS: [1500, 0, 0],
    }));
    expect(tail.causes.sourceKind).toBe('bent-radio-tail');
    const northTip = tail.tubes[0]!.nodes[tail.tubes[0]!.nodes.length - 1]!.position;
    const southTip = tail.tubes[1]!.nodes[tail.tubes[1]!.nodes.length - 1]!.position;
    expect(northTip[0]).toBeLessThan(-10);
    expect(southTip[0]).toBeLessThan(-10);

    expect(clusterHotGasDensitySquared([0, 0, 5], tail.cavity!)).toBeGreaterThan(clusterHotGasDensitySquared([0, 0, 120], tail.cavity!));
  });

  it('conserves flux across volume-to-line handover and builds light-picture items and sRGB output', () => {
    const pts: [number, number, number][] = Array.from({ length: 24 }, (_, i) => [0, 0, (i / 23) * 10]);
    const tube = buildFlowTube({
      label: 'test-jet',
      radiation: 'synchrotron',
      seed: 7,
      points: pts,
      radius: 1.0,
      amplitude: 1.0,
      ageMyr: 0,
      edgeNoise: 0,
      clumpStrength: 0,
      poloidalField: 1,
      toroidalField: 0,
      threadScales: [0, 0, 0],
      stepFraction: 0.08,
      shockYieldBase: 1.0,
    });
    const freqs: readonly [number, number, number] = [0.15, 1.4, 8];
    const linePerSeg = tubeLineLight(tube, [0, 1, 0], freqs, { radialSamples: 10, angularSamples: 16, subSegments: 2 });
    const lineTotal = linePerSeg.reduce((s, row) => s + row[1], 0);
    expect(lineTotal).toBeGreaterThan(0);

    const syntheticRec = {
      address: '10/0/0/0/0',
      seed: 7,
      moment: 0n,
      domain: 'galactic-heart' as const,
      unitName: 'kpc' as const,
      unitMetres: parsecM * 1000,
      axis: [0, 0, 1] as [number, number, number],
      reachUnit: 12,
      totalPowerW: 1e38,
      tubes: [tube],
      points: [],
      causes: {
        sourceKind: 'test-tube',
        powerW: 1e38,
        luminosityW: 1e36,
        speedKmS: 1e5,
        ageMyr: 1,
        redshiftZ: 0,
        magneticMicroG: 10,
        breakHeadGHz: 100,
        breakCoreGHz: 100,
        ramPressurePa: 0,
        bendRadiusKpc: Infinity,
        ambientVelocityKmS: [0, 0, 0] as [number, number, number],
        fanaroffRileyIndex: 1,
        restarted: false,
        notes: [],
      },
    };
    const wPx = 48, hPx = 48, halfW = 6.5;
    const pixelArea = ((2 * halfW) / wPx) * ((2 * halfW) / hPx);
    const volImg = marchJetSystem(syntheticRec, {
      eyeUnit: [0, 20, 5],
      lookAtUnit: [0, 0, 5],
      upUnit: [0, 0, 1],
      halfWidthUnit: halfW,
      widthPx: wPx,
      heightPx: hPx,
    }, 'radio', { maxSteps: 120 });
    let volChannel0Integral = 0;
    for (let i = 0; i < wPx * hPx; i++) volChannel0Integral += volImg.linearRgb[i * 3]! * pixelArea;
    expect(volChannel0Integral / lineTotal).toBeGreaterThan(0.85);
    expect(volChannel0Integral / lineTotal).toBeLessThan(1.15);

    const sampleMid = sampleFlowTube(tube, [0, 0, 5], [0, 1, 0], 0, freqs, [1, 0, 0], [0, 0, 1]);
    expect(sampleMid.channels[0]).toBeGreaterThan(sampleMid.channels[1]);
    expect(sampleMid.channels[1]).toBeGreaterThan(sampleMid.channels[2]);

    const hw = tubeHandoverWeights(0.75, 40);
    expect(hw.volume + hw.line + hw.point).toBeCloseTo(1, 10);
    const sw = storedFlowHandoverWeights(50);
    expect(sw.volume + sw.point).toBeCloseTo(1, 10);

    const record = valueOf(buildGalacticHeartJet({
      address: '10/24/-26/-27/0',
      seed: 7,
      moment: 0n,
      massSun: 5e8,
      spin: 0.85,
      eddington: 0.05,
      luminosityW: 3e38,
      jetPowerW: 2e38,
      torusCover: 0.4,
      dustRadiusM: 0.7 * parsecM,
      axis: [0, 0, 1],
      lobes: { energyJ: 5e52, lengthKpc: 45, headsKpc: [[0, 0, 45], [0, 0, -45]], meanAgeMyr: 18, radiusKpc: 2.5 },
      redshiftZ: 0.03,
      haloMassMsun: 3e13,
      ambientHydrogenCm3: 2e-3,
      ambientTemperatureK: 3e7,
      ambientMagneticMicroG: 10,
      galaxyVelocityKmS: [30, 0, 0],
    }));
    const radioImg = marchJetSystem(record, {
      eyeUnit: [0, 140, 0],
      lookAtUnit: [0, 0, 0],
      upUnit: [0, 0, 1],
      halfWidthUnit: 58,
      widthPx: 64,
      heightPx: 36,
    }, 'radio', { maxSteps: 90 });
    expect(radioImg.totalFlux).toBeGreaterThan(0);
    const srgb = developLinearRgb(radioImg.linearRgb, radioImg.widthPx, radioImg.heightPx);
    expect(srgb.byteLength).toBe(64 * 36 * 4);
    expect(srgb.some(v => v > 20 && v < 255)).toBe(true);

    const items = jetLightPictureItems(record, { distanceM: 1e22, focalPx: 1000 });
    expect(items.volumes.length).toBeGreaterThan(2);
    expect(items.surfaces.length).toBeGreaterThan(0);
    expect(items.points.length).toBe(12);
    expect(jetBandPower(record, valueOf(bandByName('mid-ir'))).dustRingWatts).toBeGreaterThan(0);
    expect(jetBandPower(record, valueOf(bandByName('radio'))).jetWatts).toBeGreaterThan(0);
  });

  it('keeps dormant FR-II relics free of active shocks, bent tails monotonic downstream, and YSO closed shells unclipped', () => {
    const history = [
      feedingAt(12.70, 5e8, 0.08, 1.0, 0.20),
      feedingAt(12.74, 5e8, 0.14, 1.0, 0.24),
      feedingAt(12.78, 5e8, 0.18, 1.0, 0.28),
      feedingAt(12.82, 5e8, 0.0008, 1.0, 0.28),
      feedingAt(12.86, 5e8, 0.0006, 1.0, 0.28),
      feedingAt(12.90, 5e8, 0.0006, 1.0, 0.28),
      feedingAt(12.94, 5e8, 0.0006, 1.0, 0.28),
    ];
    const peak = history[2]!;
    const dormant = history[history.length - 1]!;
    const rgM = gravityRadius(dormant.massSun * solarMassKg);
    const activeLobes = lobesOf(history.slice(0, 3), [0, 0, 1], rgM, 3e9, 4);
    const oldLobes = lobesOf(history, [0, 0, 1], rgM, 3e9, 4);
    const baseInput = {
      address: '10/24/-26/-27/0',
      seed: 19,
      moment: 0n,
      torusCover: 0.4,
      dustRadiusM: 0.7 * parsecM,
      axis: [0, 0, 1] as [number, number, number],
      redshiftZ: 0.03,
      haloMassMsun: 4e13,
      ambientHydrogenCm3: 2e-3,
      ambientTemperatureK: 3e7,
      ambientMagneticMicroG: 6,
      galaxyVelocityKmS: [0, 0, 0] as [number, number, number],
    };
    const activeRec = valueOf(buildGalacticHeartJet({
      ...baseInput,
      massSun: peak.massSun,
      spin: peak.spin,
      eddington: peak.eddington,
      luminosityW: peak.luminosityW,
      jetPowerW: peak.jetPowerW,
      lobes: activeLobes,
      history: history.slice(0, 3),
    }));
    const dormantRec = valueOf(buildGalacticHeartJet({
      ...baseInput,
      massSun: dormant.massSun,
      spin: dormant.spin,
      eddington: dormant.eddington,
      luminosityW: dormant.luminosityW,
      jetPowerW: dormant.jetPowerW,
      lobes: oldLobes,
      history,
    }));
    expect(activeRec.causes.sourceKind).toBe('edge-brightened-double');
    expect(activeRec.tubes.some(t => t.label.startsWith('jet-'))).toBe(true);
    expect(activeRec.tubes.some(t => t.label.startsWith('hotspot-'))).toBe(true);
    expect(dormantRec.causes.fanaroffRileyIndex).toBeGreaterThan(0.8);
    expect(dormantRec.causes.restarted).toBe(false);
    expect(dormantRec.tubes.some(t => t.label.startsWith('jet-'))).toBe(false);
    expect(dormantRec.tubes.every(t => t.shocks.length === 0)).toBe(true);
    expect(dormantRec.tubes[0]!.nodes[40]!.radius / dormantRec.reachUnit).toBeGreaterThan(
      activeRec.tubes[0]!.nodes[40]!.radius / activeRec.reachUnit,
    );

    const tail = valueOf(buildGalacticHeartJet({
      ...baseInput,
      massSun: 1.5e8,
      spin: 0.72,
      eddington: 0.04,
      luminosityW: 2e38,
      jetPowerW: 3.5e37,
      lobes: { energyJ: 1.5e52, lengthKpc: 115, headsKpc: [[0, 0, 115], [0, 0, -115]], meanAgeMyr: 72, radiusKpc: 3 },
      haloMassMsun: 2.2e14,
      ambientHydrogenCm3: 6e-3,
      galaxyVelocityKmS: [1450, 0, 0],
    }));
    const northNodes = tail.tubes[0]!.nodes;
    for (let i = 1; i < northNodes.length; i++) {
      expect(northNodes[i]!.position[0]).toBeLessThanOrEqual(northNodes[i - 1]!.position[0] + 1e-6);
    }
    const bendNode = northNodes[Math.floor(northNodes.length * 0.25)]!;
    expect(bendNode.radius).toBeLessThan(Math.abs(bendNode.position[2]) * 0.45);
    expect(northNodes[northNodes.length - 1]!.radius).toBeGreaterThan(bendNode.radius * 3);

    const yso = buildYoungStarJet({
      address: '10/24/-26/-27/0>0/0/0/0/19',
      seed: 29,
      moment: 0n,
      axis: [0, 0, 1],
      ageMyr: 0.14,
      launchSpeedKmS: 270,
      lengthAu: 18000,
      halfAngleRad: 0.018,
      lineLuminositySuns: 0.04,
      starLuminosityW: 5 * solarLuminosityW,
      starTemperatureK: 4300,
      discScaleAu: 140,
      envelopeActive: true,
      cavityHalfAngleRad: 0.42,
      molecularDominated: false,
    });
    const shellHit = sampleFlowTube(yso.tubes[0]!, [1700, 0, 9000], [0, 1, 0], 0, [0.15, 1.4, 8], [1, 0, 0], [0, 0, 1]);
    expect(shellHit.molecularOrIc).toBeGreaterThan(0);

    const ysoCam = {
      eyeUnit: [0, 38000, 3200] as [number, number, number],
      lookAtUnit: [0, 0, 0] as [number, number, number],
      upUnit: [0, 0, 1] as [number, number, number],
      halfWidthUnit: 19500,
      widthPx: 24,
      heightPx: 14,
    };
    const cTable = buildCavityOpticalDepthTable(yso.cavity!, yso.reachUnit * 1.4, [16, 20, 16]);
    const singleNir = marchJetSystem(yso, ysoCam, 'near-ir', { cavityTable: cTable, maxSteps: 90 });
    const [dualYsoVis, dualYsoNir] = marchYsoBands(yso, ysoCam, ['visible', 'near-ir'], { cavityTable: cTable, maxSteps: 90 });
    expect(dualYsoVis!.totalFlux).toBeGreaterThan(0);
    expect(dualYsoNir!.totalFlux).toBeCloseTo(singleNir.totalFlux, 6);

    const rSub = tail.dustRing!.sublimationRadiusPc;
    const torusCam = {
      eyeUnit: [0, 16 * rSub, 5.2 * rSub] as [number, number, number],
      lookAtUnit: [0, 0, 0] as [number, number, number],
      upUnit: [0, 0, 1] as [number, number, number],
      halfWidthUnit: 13 * rSub,
      widthPx: 24,
      heightPx: 16,
    };
    const tTable = buildTorusOpticalDepthTable(tail.dustRing!, 0, [16, 12, 12]);
    const singleMir = marchJetSystem(tail, torusCam, 'mid-ir', { includeTorus: true, torusTable: tTable, maxSteps: 60 });
    const [dualVis, dualMir] = marchTorusBands(tail, torusCam, ['visible', 'mid-ir'], { torusTable: tTable, maxSteps: 60 });
    expect(dualVis!.totalFlux).toBeGreaterThan(0);
    expect(dualMir!.totalFlux).toBeCloseTo(singleMir.totalFlux, 6);
  });
});

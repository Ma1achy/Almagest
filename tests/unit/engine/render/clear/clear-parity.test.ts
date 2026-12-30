import { describe, expect, it } from 'vitest';
import { unit } from '../../../../../src/core/math/vec';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import {
  AtmosphericAir,
  bakePhysicalSkyDome,
  EARTH_AIR,
  TITAN_AIR,
} from '../../../../../src/engine/render/clear/air';
import { applyForwardScatterBlurRgb } from '../../../../../src/engine/render/clear/blur';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import {
  bakeSdfBrick,
  orbitalSwingAtBed,
  PhasorRippleTile,
  sandRippleDimensionsM,
} from '../../../../../src/engine/render/clear/grid-fields';
import {
  bricaudPigmentPerM,
  buildLiquidOpticsTable,
  buildSpectralWaterMedium,
  morelMolecularPhasePerSr,
  PETZOLD_CUT_DEG,
  PetzoldPhaseTable,
  pureWaterAbsorptionPerM,
  sampleLiquidTransmittance,
  SPECTRAL_BAND_COUNT,
  SpectralBands8,
} from '../../../../../src/engine/render/clear/spectral-water';
import {
  sampleFieldCube8,
  solveUnderwaterLightField,
} from '../../../../../src/engine/render/clear/water-field';
import { bakeWavePages } from '../../../../../src/engine/render/clear/wave-pages';
import { buildCausticNets, CAUSTIC_MEAN } from '../../../../../src/engine/render/clear/caustic-net';
import { FourierSea } from '../../../../../src/engine/render/clear/wave-surface';
import { inverseFft2 } from '../../../../../src/engine/render/clear/inverse-fft';
import { nativeAble, probeClearWgsl, runNativeClear } from './native-clear';

const channels = (() => {
  const res = channelsOf(visibleBands);
  if (!res.ok) throw new Error('visibleBands invalid');
  return res.value;
})();

describe('Ported physical laws numeric parity against old reference studies', () => {
  it('matches dive/light.rs spectral bands, pure water, Bricaud pigment, Petzold/Morel phases, and planet-water optics table', () => {
    const bands = new SpectralBands8('visible', 5778);
    const white = new Float32Array(SPECTRAL_BAND_COUNT).fill(1);
    const whiteRgb = bands.toLinearRgb(white);
    expect(Math.abs(whiteRgb[0]! - 1)).toBeLessThan(1e-3);
    expect(Math.abs(whiteRgb[1]! - 1)).toBeLessThan(1e-3);
    expect(Math.abs(whiteRgb[2]! - 1)).toBeLessThan(1e-3);

    const skyColors: [number, number, number][] = [
      [0.0047, 0.0088, 0.0199],
      [0.0197, 0.0319, 0.0501],
      [0.5, 0.5, 0.5],
      [0.767, 0.703, 0.505],
    ];
    let maxRoundTrip = 0;
    for (const rgb of skyColors) {
      const lifted = bands.liftRgb(rgb);
      const back = bands.toLinearRgb(lifted);
      for (let c = 0; c < 3; c++) {
        maxRoundTrip = Math.max(maxRoundTrip, Math.abs(back[c]! / rgb[c]! - 1));
      }
    }
    expect(maxRoundTrip).toBeLessThan(0.10);

    const absAt = (chl: number, cdom: number, nm: number) =>
      pureWaterAbsorptionPerM(nm) + bricaudPigmentPerM(nm, chl) + cdom * Math.exp(-0.014 * (nm - 440));
    for (const [nm, target] of [[450, 0.0205], [500, 0.0275], [550, 0.062]] as const) {
      const ratio = absAt(0.05, 0.01, nm) / target;
      expect(ratio).toBeGreaterThan(0.6);
      expect(ratio).toBeLessThan(1.35);
    }
    for (const [nm, target] of [[450, 0.13], [500, 0.072], [550, 0.079]] as const) {
      const ratio = absAt(1.6, 0.06, nm) / target;
      expect(ratio).toBeGreaterThan(0.6);
      expect(ratio).toBeLessThan(1.6);
    }

    expect(pureWaterAbsorptionPerM(420)).toBeCloseTo(0.00454, 5);
    expect(pureWaterAbsorptionPerM(500)).toBeCloseTo(0.0204, 4);
    expect(pureWaterAbsorptionPerM(600)).toBeCloseTo(0.2224, 4);
    expect(pureWaterAbsorptionPerM(700)).toBeCloseTo(0.624, 3);
    expect(pureWaterAbsorptionPerM(950)).toBeCloseTo(39.0, 2);

    expect(bricaudPigmentPerM(440, 1.0)).toBeCloseTo(0.0403, 4);
    expect(bricaudPigmentPerM(680, 1.0)).toBeCloseTo(0.0182, 4);
    expect(bricaudPigmentPerM(440, 1.0)).toBeGreaterThan(bricaudPigmentPerM(560, 1.0) * 5);

    const phase = new PetzoldPhaseTable(PETZOLD_CUT_DEG);
    let molInt = 0;
    let petInt = 0;
    const n = 400;
    const dMu = 2 / n;
    for (let i = 0; i < n; i++) {
      const mu = -1 + (i + 0.5) * dMu;
      molInt += 2 * Math.PI * dMu * morelMolecularPhasePerSr(mu);
      petInt += 2 * Math.PI * dMu * phase.particulatePerSr(mu);
    }
    expect(Math.abs(molInt - 1)).toBeLessThan(0.01);
    expect(Math.abs(petInt - (1 - phase.forwardCutShare))).toBeLessThan(0.04);
    expect(phase.forwardCutShare).toBeGreaterThan(0.5);
    expect(phase.forwardCutShare).toBeLessThan(0.8);

    const clearTable = buildLiquidOpticsTable(
      LIQUID_RECORDS.water,
      { chlorophyllMgM3: 0.05, cdomPerM: 0.01, siltGM3: 0.0, chalkPerM: 0 },
      5778,
    );
    const siltyTable = buildLiquidOpticsTable(
      LIQUID_RECORDS.water,
      { chlorophyllMgM3: 0.2, cdomPerM: 0.12, siltGM3: 14.0, chalkPerM: 0 },
      5778,
    );
    expect(clearTable.deepReflectanceRgb[2]!).toBeGreaterThan(clearTable.deepReflectanceRgb[0]! * 4);
    expect(siltyTable.deepReflectanceRgb[0]!).toBeGreaterThan(siltyTable.deepReflectanceRgb[2]!);
    const d5 = sampleLiquidTransmittance(clearTable, 5);
    expect(d5[2]!).toBeGreaterThan(d5[0]! * 2);
  });

  it.runIf(nativeAble)('matches dive/field.rs discrete-ordinates radiative transfer Kd, energy conservation, floor bounce, and WGSL lookups', () => {
    const water = buildSpectralWaterMedium(
      LIQUID_RECORDS.water,
      { chlorophyllMgM3: 0.07, cdomPerM: 0.008, siltGM3: 0.005, chalkPerM: 0 },
    );
    const sunAir = unit([0.2, 0.35, 0.915]);
    const sz = Math.sqrt(1 - (1 - sunAir[2] * sunAir[2]) / (1.34 * 1.34));
    const sunIn = unit([sunAir[0] / 1.34, sunAir[1] / 1.34, sz]);
    const sunIrr8 = new Float32Array(SPECTRAL_BAND_COUNT).fill(1.0);
    const sky8 = () => new Float32Array(SPECTRAL_BAND_COUNT).fill(0.08);
    const paleFloor = new Float32Array(SPECTRAL_BAND_COUNT).fill(0.65);
    const blackFloor = new Float32Array(SPECTRAL_BAND_COUNT).fill(0.0);

    const fieldPale = solveUnderwaterLightField(
      water,
      { sunInWater: sunIn, sunIrradiance8: sunIrr8, skyRadiance8: sky8 },
      18,
      paleFloor,
      { maxRounds: 24, polarBins: 12, azimuthBins: 16 },
    );
    const fieldBlack = solveUnderwaterLightField(
      water,
      { sunInWater: sunIn, sunIrradiance8: sunIrr8, skyRadiance8: sky8 },
      18,
      blackFloor,
      { maxRounds: 24, polarBins: 12, azimuthBins: 16 },
    );

    const deepField = solveUnderwaterLightField(
      water,
      { sunInWater: [0, 0, 1], sunIrradiance8: sunIrr8, skyRadiance8: () => new Float32Array(SPECTRAL_BAND_COUNT).fill(0.05) },
      80,
      blackFloor,
      { maxRounds: 30, polarBins: 12, azimuthBins: 16 },
    );
    const edAt = (z: number) => sampleFieldCube8(deepField, z, [0, 0, 1])[1]! + Math.exp(-water.wideExtinctionPerM[1]! * z);
    const kd450 = Math.log(edAt(10) / edAt(40)) / 30;
    expect(kd450).toBeGreaterThan(0.016);
    expect(kd450).toBeLessThan(0.045);
    expect(kd450).toBeGreaterThan(water.absorptionPerM[1]! * 0.98);

    const waterLossless = {
      ...water,
      absorptionPerM: new Float32Array(SPECTRAL_BAND_COUNT),
      wideExtinctionPerM: new Float32Array(SPECTRAL_BAND_COUNT).map((_, i) =>
        water.molecularPerM[i]! + water.particulatePerM[i]! * (1 - water.phase.forwardCutShare)),
    };
    const fieldLossless = solveUnderwaterLightField(
      waterLossless,
      { sunInWater: [0, 0, 1], sunIrradiance8: sunIrr8, skyRadiance8: () => new Float32Array(SPECTRAL_BAND_COUNT) },
      20,
      blackFloor,
      { maxRounds: 30, polarBins: 12, azimuthBins: 16 },
    );
    const netFlux = (z: number) =>
      sampleFieldCube8(fieldLossless, z, [0, 0, 1])[3]!
      - sampleFieldCube8(fieldLossless, z, [0, 0, -1])[3]!
      + Math.exp(-waterLossless.wideExtinctionPerM[3]! * z);
    expect(Math.abs(netFlux(2) / netFlux(18) - 1)).toBeLessThan(0.03);

    // Probe shipping WGSL field lookups (clr_field_cube, clr_field_radiance, clr_field_inscatter)
    const makeScene = (field: typeof fieldPale) => {
      const sc = new ClearScene({ width: 2, height: 2, focalPx: 4 }, visibleBands, channels);
      sc.lightField = {
        field,
        mediumIndex: 0,
        surfaceOffsetM: 0,
        east: [1, 0, 0],
        north: [0, 0, 1],
        up: [0, -1, 0],
        radianceScale: 1,
      };
      return sc;
    };
    const probeInputs = new Float32Array([
      0, 17.5, 0, 0,
      0, 3.0, 0, 0,
    ]);
    const probeBody = `
  let pt = probe_in[idx].xyz;
  if (idx == 0u) {
    probe_out[0] = vec4f(clr_field_cube(pt, vec3f(0.0, 1.0, 0.0)), 0.0);
    probe_out[1] = vec4f(0.0);
  } else {
    probe_out[2] = vec4f(clr_field_radiance(pt, vec3f(1.0, 0.0, 0.0)), 0.0);
    probe_out[3] = vec4f(clr_field_inscatter(pt, vec3f(1.0, 0.0, 0.0)), 0.0);
  }
`;
    const paleOut = probeClearWgsl(probeBody, makeScene(fieldPale), probeInputs, 2, 2);
    const blackOut = probeClearWgsl(probeBody, makeScene(fieldBlack), probeInputs, 2, 2);
    expect(paleOut[1]!).toBeGreaterThan(blackOut[1]! * 4);
    expect(paleOut[10]!).toBeGreaterThan(paleOut[8]! * 2);
    expect(paleOut[14]!).toBeGreaterThan(0);
    expect(paleOut[14]!).toBeGreaterThan(paleOut[12]!);
  });

  it.runIf(nativeAble)('matches ocean-2/air.rs 10-band clear sky, sunset reddening, Titan amber haze, and WGSL dome/veil', () => {
    const noon = new AtmosphericAir(EARTH_AIR, unit([0.3, 0.4, 0.86]));
    const sunset = new AtmosphericAir(EARTH_AIR, unit([0.996, 0, 0.08]));
    const titan = new AtmosphericAir(TITAN_AIR, unit([0.3, 0.4, 0.86]));

    const noonZenith = noon.segment(2, [0, 0, 1], 1e9, 24).radianceRgb;
    expect(noonZenith[2]!).toBeGreaterThan(noonZenith[0]! * 2.2);

    const sunsetDir = sunset.directSunRgb;
    expect(sunsetDir[0]!).toBeGreaterThan(sunsetDir[2]! * 1.8);

    const titanZenith = titan.segment(2, [0, 0, 1], 1e9, 24).radianceRgb;
    expect(titanZenith[0]!).toBeGreaterThan(titanZenith[2]!);

    const dome = bakePhysicalSkyDome(noon, { width: 64, height: 32, visibilityKm: 32, radianceScale: 120 });
    const sc = new ClearScene({ width: 2, height: 2, focalPx: 4 }, visibleBands, channels);
    sc.skyDome = {
      dome,
      east: [1, 0, 0],
      north: [0, 0, 1],
      up: [0, -1, 0],
      eyeHeightM: 3,
      horizonFloorWm2Sr: [0.05, 0.08, 0.12],
      enableVeil: true,
    };
    const out = probeClearWgsl(`
  if (idx == 0u) {
    probe_out[0] = clr_sky_dome_rgba(vec3f(0.0, -1.0, 0.0));
    probe_out[1] = clr_sky_dome_rgba(normalize(vec3f(1.0, -0.02, 0.0)));
  } else {
    let vn = clr_aerial_veil(vec3f(1.0, 0.0, 0.0), 5.0);
    let vf = clr_aerial_veil(vec3f(1.0, 0.0, 0.0), 15000.0);
    probe_out[2] = vec4f(vn.trans, vn.added.y);
    probe_out[3] = vec4f(vf.trans, vf.added.y);
  }
`, sc, new Float32Array(8), 2, 2);

    expect(out[2]!).toBeGreaterThan(out[0]!);
    expect(out[4]!).toBeGreaterThan(out[0]! * 0.5);
    expect(out[9]!).toBeGreaterThan(0.99);
    expect(out[13]!).toBeLessThan(0.25);
    expect(out[15]!).toBeGreaterThan(out[11]! * 10);
  });

  it.runIf(nativeAble)('matches ocean-2/tiles.rs 2D FFT, FourierSea slope variance, and WGSL wave pages & caustic nets', () => {
    const n = 8;
    const re = new Float32Array(n * n);
    const im = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        re[j * n + i] = Math.sin(i * 1.7 + j * 0.9);
        im[j * n + i] = Math.cos(i * 0.6 - j * 2.1);
      }
    }
    const origRe = new Float32Array(re);
    const origIm = new Float32Array(im);
    inverseFft2(re, im, n);
    let maxDftErr = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let sr = 0;
        let si = 0;
        for (let ky = 0; ky < n; ky++) {
          for (let kx = 0; kx < n; kx++) {
            const ang = (2 * Math.PI * (kx * x + ky * y)) / n;
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            const a = origRe[ky * n + kx]!;
            const b = origIm[ky * n + kx]!;
            sr += a * c - b * s;
            si += a * s + b * c;
          }
        }
        maxDftErr = Math.max(maxDftErr, Math.abs(re[y * n + x]! - sr), Math.abs(im[y * n + x]! - si));
      }
    }
    expect(maxDftErr).toBeLessThan(1e-4);

    const sea = new FourierSea(
      {
        liquid: LIQUID_RECORDS.water,
        liquidDensityKgM3: 1025,
        gas: { densityKgM3: 1.225, kinematicViscosityM2S: 1.48e-5 },
        gravityMS2: 9.81,
        windSpeed10mMS: 4.5,
        fetchM: 40000,
        durationHours: 24,
        depthM: 12,
      },
      0.4,
      17,
      [{ significantHeightM: 0.25, wavelengthM: 75, directionRad: 0.4, directionalSpreadRad: 0.3, spectralWidth: 0.2 }],
      { tileSize: 64 },
    );
    sea.fill(4.2);
    expect(sea.significantHeightM).toBeGreaterThan(0.15);
    const totalVar = sea.bands.reduce((s, b) => s + b.slopeVarUp + b.slopeVarCross, sea.tailSlopeVar);
    expect(totalVar).toBeGreaterThan(0.005);

    const pages = bakeWavePages(sea, 0, 0, [[10, 64], [40, 64]]);
    expect(pages).toHaveLength(2);

    const sunAir = unit([0.15, 0.32, 0.935]);
    const net = buildCausticNets(sea, sunAir, 1.34, () => 3.5, 0, 0, 5, 16, 6, { nearSize: 96, farSize: 64, volSize: 48 });
    // source: dive/waves.rs Nets::new, 6 m column.
    expect(net.volDepthsM).toHaveLength(12);
    expect(net.volDepthsM[0]).toBeCloseTo(0.12, 6);
    expect(net.volDepthsM[1]).toBeCloseTo(0.174, 6);
    const calmNet = buildCausticNets(sea, sunAir, 1.34, () => 3.5, 0, 0, 4, 12, 6, { nearSize: 64, farSize: 48, volSize: 32, calm: 0 });

    const gridN = 16;
    const pts = new Float32Array((gridN * gridN + 1) * 4);
    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) {
        const k = (j * gridN + i) * 4;
        pts[k] = -3.5 + (7 * i) / (gridN - 1);
        pts[k + 1] = 3.5;
        pts[k + 2] = -3.5 + (7 * j) / (gridN - 1);
      }
    }
    pts[gridN * gridN * 4] = 0;
    pts[gridN * gridN * 4 + 1] = 2.0;
    pts[gridN * gridN * 4 + 2] = 0;

    const makeWaveScene = (cn: typeof net) => {
      const sc = new ClearScene({ width: 2, height: 2, focalPx: 4 }, visibleBands, channels);
      sc.wavePages = {
        pages,
        baseSlopeVar: sea.tailSlopeVar,
        foamStrength: 0.4,
        foamAlbedo: [0.9, 0.9, 0.9],
        foamSeed: 17,
        meniscusHeightM: 0.002,
      };
      sc.causticNet = {
        net: cn,
        originM: [0, 0, 0],
        east: [1, 0, 0],
        north: [0, 0, 1],
        up: [0, -1, 0],
        surfaceOffsetM: 0,
      };
      return sc;
    };
    const probeBody = `
  let pt = probe_in[idx].xyz;
  let fl = clr_caustic_net_floor(pt);
  let bm = clr_caustic_net_beam(pt);
  let wp = clr_wave_pages_sample(pt.x, pt.z);
  probe_out[idx] = vec4f(fl, bm, wp.x, wp.w);
`;
    const out = probeClearWgsl(probeBody, makeWaveScene(net), pts, gridN * gridN + 1, 1);
    let sum = 0;
    let sum2 = 0;
    for (let i = 0; i < gridN * gridN; i++) {
      const c = out[i * 4]!;
      expect(Number.isFinite(out[i * 4 + 2]!)).toBe(true);
      sum += c;
      sum2 += c * c;
    }
    const mean = sum / (gridN * gridN);
    const cv = Math.sqrt(Math.max(0, sum2 / (gridN * gridN) - mean * mean)) / Math.max(1e-6, mean);
    expect(mean).toBeGreaterThan(0.70);
    expect(mean).toBeLessThan(1.25);
    expect(cv).toBeGreaterThan(0.18);
    expect(out[gridN * gridN * 4 + 1]!).toBeGreaterThan(0.1);

    const calmOut = probeClearWgsl(probeBody, makeWaveScene(calmNet), pts, 100, 1);
    let cSum = 0;
    let cSum2 = 0;
    for (let i = 0; i < 100; i++) {
      const c = calmOut[i * 4]!;
      cSum += c;
      cSum2 += c * c;
    }
    const cMean = cSum / 100;
    const cCv = Math.sqrt(Math.max(0, cSum2 / 100 - cMean * cMean)) / Math.max(1e-6, cMean);
    expect(cCv).toBeLessThan(0.02);
    expect(Math.abs(cMean - CAUSTIC_MEAN)).toBeLessThan(0.08);
  });

  it.runIf(nativeAble)('matches dive/floor.rs Wiberg-Harris ripples, settled 3D SDF brick in WGSL, foam lace, and forward blur', () => {
    const [um, d0] = orbitalSwingAtBed(0.8, 6.5, 4.0);
    expect(um).toBeGreaterThan(0.15);
    const rip = sandRippleDimensionsM(um, d0, 0.35);
    expect(rip).toBeDefined();
    expect(rip![0]).toBeGreaterThan(0.1);
    expect(rip![0]).toBeLessThan(1.5);
    expect(rip![1]).toBeGreaterThan(0.01);
    expect(sandRippleDimensionsM(0.01, 0.02, 0.35)).toBeUndefined();

    const tile = new PhasorRippleTile(17, 64, 8);
    expect(Math.abs(tile.read(0.3, 1.2))).toBeLessThan(2.5);

    const brick = bakeSdfBrick(
      [-2, -2, -2],
      0.2,
      [21, 21, 21],
      ([x, y, z]) => {
        const sphere = Math.hypot(x, y - 0.8, z) - 0.9;
        const floater = Math.hypot(x, y + 1.2, z) - 0.25;
        return Math.min(sphere, floater);
      },
      {
        settleBelowY: () => 1.5,
        primaryAlbedo: [0.3, 0.28, 0.22],
        secondaryAlbedo: [0.4, 0.36, 0.28],
        accentAlbedo: [0.2, 0.35, 0.24],
        roughness: 0.78,
      },
    );
    const sc = new ClearScene({ width: 2, height: 2, focalPx: 4 }, visibleBands, channels);
    sc.addSdfBrick(brick);
    const out = probeClearWgsl(`
  if (idx == 0u) {
    let dFloat = clr_sdf_brick_dist(0u, vec3f(0.0, -1.2, 0.0), 0.02);
    let dSolid = clr_sdf_brick_dist(0u, vec3f(0.0, 0.8, 0.0), 0.02);
    let foam = clr_foam_lace(1.2, 0.8, 0.65, 0.05, 17u);
    probe_out[0] = vec4f(dFloat, dSolid, foam.x, foam.y);
  } else {
    let nrm = clr_sdf_brick_normal(0u, vec3f(0.0, -0.1, 0.0), 0.02);
    probe_out[1] = vec4f(nrm, 0.0);
  }
`, sc, new Float32Array(8), 2, 1);

    expect(out[0]!).toBeGreaterThan(0.1);
    expect(out[1]!).toBeLessThan(-0.5);
    expect(out[2]!).toBeGreaterThan(0);
    expect(out[2]!).toBeLessThanOrEqual(1);
    expect(out[5]!).toBeLessThan(-0.7);

    const impulse = new Float32Array(16 * 16 * 3);
    impulse[(8 * 16 + 8) * 3] = 100;
    const blurred = applyForwardScatterBlurRgb(impulse, 16, 16, 0.02);
    let totalIn = 0;
    let totalOut = 0;
    for (let i = 0; i < impulse.length; i++) {
      totalIn += impulse[i]!;
      totalOut += blurred[i]!;
    }
    expect(Math.abs(totalOut - totalIn) / totalIn).toBeLessThan(0.05);
    expect(blurred[(8 * 16 + 9) * 3]!).toBeGreaterThan(0.1);
  });

  it.runIf(nativeAble)('matches ring mask divisions, SdfBrick grazing Fresnel energy, and grazing wave-page guard in shipping WGSL', () => {
    const empty = new ClearScene({ width: 2, height: 2, focalPx: 4 }, visibleBands, channels);
    const bRingR = 0.42 + 0.40 * (1 - 0.42);
    const cassiniR = 0.42 + 0.62 * (1 - 0.42);
    const aRingR = 0.42 + 0.78 * (1 - 0.42);
    const ringPts = new Float32Array([
      0.0, 0.0, 0, 0,
      0.30, 0.0, 0, 0,
      bRingR, 0.0, 0, 0,
      cassiniR, 0.0, 0, 0,
      aRingR, 0.0, 0, 0,
    ]);
    const ringOut = probeClearWgsl(`
  let uv = probe_in[idx].xy;
  let mk = clr_surface_mask(4u, vec4f(0.42, 0.62, 0.75, 0.02), uv.x, uv.y);
  probe_out[idx] = vec4f(mk, 0.0, 0.0);
`, empty, ringPts, 5, 1);
    expect(ringOut[0]!).toBe(0);
    expect(ringOut[4]!).toBe(0);
    const bAlpha = ringOut[8]!;
    const casAlpha = ringOut[12]!;
    const aAlpha = ringOut[16]!;
    expect(bAlpha).toBeGreaterThan(0.45);
    expect(aAlpha).toBeGreaterThan(0.45);
    expect(casAlpha).toBeLessThan(bAlpha * 0.25);

    const brickScene = new ClearScene({ width: 12, height: 12, focalPx: 14 }, visibleBands, channels);
    brickScene.sky = {
      up: [0, -1, 0],
      zenithWm2Sr: [2.0, 3.0, 5.0],
      horizonWm2Sr: [3.5, 4.0, 4.8],
      groundWm2Sr: [1.0, 1.5, 2.5],
      sunDir: unit([0.3, -0.7, 0.64]),
      sunDiscRad: 0.01,
      sunRadianceWm2Sr: [120, 115, 105],
    };
    brickScene.addSdfBrick(bakeSdfBrick(
      [-1.5, -1.5, 2.2],
      0.2,
      [16, 16, 16],
      ([x, y, z]) => Math.hypot(x, y, z - 3.7) - 1.05,
      {
        primaryAlbedo: [0.06, 0.14, 0.28],
        secondaryAlbedo: [0.16, 0.34, 0.56],
        accentAlbedo: [0.75, 0.85, 0.94],
        roughness: 0.08,
        subsurfaceScaleM: 0.35,
        absorptionPerM: [1.8, 0.32, 0.08],
        scatteringPerM: [0.35, 0.45, 0.6],
      },
    ));
    const brickGpu = runNativeClear(brickScene);
    let minHitBlue = Infinity;
    let hitPixels = 0;
    for (let i = 0; i < 12 * 12; i++) {
      const gB = brickGpu.radianceWm2Sr[3 * i + 2]!;
      expect(Number.isFinite(gB)).toBe(true);
      if (brickGpu.depthM[i]! > 0 && brickGpu.depthM[i]! < 10) {
        hitPixels++;
        if (gB < minHitBlue) minHitBlue = gB;
      }
    }
    expect(hitPixels).toBeGreaterThan(20);
    expect(minHitBlue).toBeGreaterThan(0.15);

    const sea = new FourierSea(
      {
        liquid: LIQUID_RECORDS.water,
        liquidDensityKgM3: 1025,
        gas: { densityKgM3: 1.225, kinematicViscosityM2S: 1.48e-5 },
        gravityMS2: 9.81,
        windSpeed10mMS: 7.5,
        fetchM: 60000,
        durationHours: 24,
        depthM: 25,
      },
      0.3,
      23,
      [{ significantHeightM: 0.55, wavelengthM: 55, directionRad: 0.2, directionalSpreadRad: 0.35, spectralWidth: 0.25 }],
      { tileSize: 32 },
    );
    sea.fill(3.1);
    const waveScene = new ClearScene({ width: 12, height: 8, focalPx: 14 }, visibleBands, channels);
    waveScene.sky = brickScene.sky;
    waveScene.wavePages = {
      pages: bakeWavePages(sea, 0, 8, [[24, 32], [96, 32]]),
      baseSlopeVar: sea.tailSlopeVar,
      foamStrength: 0.5,
      foamAlbedo: [0.85, 0.88, 0.9],
      foamSeed: 23,
      meniscusHeightM: 0.0019,
    };
    const waterMed = waveScene.addMedium({
      address: 'deep-sea',
      shape: { type: 'half-space', normal: [0, -1, 0], offsetM: 0.8 },
      refractiveIndex: 1.333,
      absorptionPerM: [0.42, 0.06, 0.025],
      scatteringPerM: [0.008, 0.015, 0.025],
      molecularScatteringPerM: [0.001, 0.002, 0.005],
      asymmetryG: 0.85,
      emissionWm3Sr: [0, 0, 0],
      ambientIrradianceWm2: [2.5, 4.0, 5.5],
    });
    waveScene.addSurface({
      address: 'sea-surface',
      shape: { type: 'quad', originM: [0, 0.8, 12], uAxis: [1, 0, 0], vAxis: [0, 0, 1], halfUM: 200, halfVM: 200, waveIndex: 0 },
      optical: {
        refractiveIndex: 1.333,
        absorptionPerM: [0, 0, 0],
        scatteringPerM: [0, 0, 0],
        asymmetryG: 0,
        thicknessM: 0,
        roughness: 0.04,
        albedo: [0, 0, 0],
        metallic: [0, 0, 0],
        emissionWm2Sr: [0, 0, 0],
        doubleSided: false,
        dielectricBoundary: true,
        subsurfaceScaleM: 0,
      },
      interiorMediumIndex: waterMed,
    });
    const waveGpu = runNativeClear(waveScene);
    let minWaterBlue = Infinity;
    for (let y = 4; y < 8; y++) {
      for (let x = 0; x < 12; x++) {
        const i = y * 12 + x;
        const gB = waveGpu.radianceWm2Sr[3 * i + 2]!;
        expect(Number.isFinite(gB)).toBe(true);
        if (gB < minWaterBlue) minWaterBlue = gB;
      }
    }
    expect(minWaterBlue).toBeGreaterThan(0.08);
  });
});

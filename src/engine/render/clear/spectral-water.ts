import { solarTemperatureK } from '../../../core/physics/constants';
import { clamp } from '../../../core/math/vec';
import { smoothstep01 } from '../../../core/math/smooth';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { observer, xyzToRgb } from '../../../core/physics/light/cie';
import { planckWeight } from '../../../core/physics/light/planck';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';
import type { DissolvedMatter } from '../../../makers/land/waters/light/optics';
import { bandOpticsPerM, VISIBLE_BAND_COUNT } from '../../../makers/land/waters/light/optics';
import type { LiquidRecord } from '../../../makers/land/waters/liquids';

export const SPECTRAL_BAND_COUNT = 8;
export const PETZOLD_CUT_DEG = 7.0;
export const PETZOLD_TABLE_SIZE = 512;

export type Spectral8 = Float32Array;
export type SpectralRangeName = 'visible' | 'uv' | 'nir';

// source: Mason et al. 2016 (300-390 nm) and Pope & Fry 1997 (410-720 nm), joined at 400 nm; underwater/planet-ocean/src/dive/light.rs AW.
const PURE_WATER_300_720: readonly number[] = [
  0.00467, 0.00236, 0.00147, 0.00107, 0.00085, 0.00089, 0.00106, 0.00124, 0.00143, 0.00170,
  0.0045, 0.00473, 0.00454, 0.00495, 0.00635, 0.00922, 0.00979, 0.0106, 0.0127, 0.0150,
  0.0204, 0.0325, 0.0409, 0.0434, 0.0474, 0.0565, 0.0619, 0.0695, 0.0896, 0.1351,
  0.2224, 0.2644, 0.2755, 0.2916, 0.3108, 0.340, 0.410, 0.439, 0.465, 0.516,
  0.624, 0.827, 1.231,
];

// source: underwater/planet-ocean/src/dive/light.rs AW_NIR (720-950 nm).
const PURE_WATER_NIR: readonly (readonly [number, number])[] = [
  [720.0, 1.231], [740.0, 2.38], [760.0, 2.60], [800.0, 2.10],
  [840.0, 3.9], [880.0, 5.6], [900.0, 6.8], [950.0, 39.0],
];

// source: Bricaud et al. 1995 chlorophyll-specific absorption A * chl^(1 - B), 400-700 nm; underwater/planet-ocean/src/dive/light.rs AP.
const BRICAUD_PIGMENT: readonly (readonly [number, number, number])[] = [
  [400.0, 0.0263, 0.282], [420.0, 0.0356, 0.299], [440.0, 0.0403, 0.332], [460.0, 0.0350, 0.365],
  [480.0, 0.0301, 0.377], [500.0, 0.0230, 0.321], [520.0, 0.0143, 0.196], [540.0, 0.0097, 0.090],
  [560.0, 0.0062, 0.016], [580.0, 0.0053, 0.035], [600.0, 0.0054, 0.092], [620.0, 0.0065, 0.064],
  [640.0, 0.0077, 0.098], [660.0, 0.0115, 0.121], [680.0, 0.0182, 0.155], [700.0, 0.0030, -0.034],
];

// source: Petzold 1972 Catalina Channel 530 nm volume scattering phase function (deg, 1/sr, cumulative share); underwater/planet-ocean/src/dive/light.rs PET.
const PETZOLD_TABLE: readonly (readonly [number, number, number])[] = [
  [0.1, 2983.0, 0.1254], [0.2, 1028.0, 0.1717], [0.5, 245.2, 0.2610], [1.0, 75.9, 0.3522],
  [2.0, 21.69, 0.4601], [5.0, 3.736, 0.6188], [10.0, 0.9842, 0.7462], [15.0, 0.4239, 0.8221],
  [20.0, 0.2021, 0.8700], [30.0, 0.0660, 0.9223], [45.0, 0.01892, 0.9573], [60.0, 0.00793, 0.9731],
  [75.0, 0.00401, 0.9817], [85.0, 0.002756, 0.9853], [90.0, 0.002393, 0.9867], [100.0, 0.001992, 0.9890],
  [110.0, 0.00186, 0.9910], [120.0, 0.001814, 0.9929], [130.0, 0.001859, 0.9945], [140.0, 0.002036, 0.9960],
  [150.0, 0.002389, 0.9974], [160.0, 0.003043, 0.9986], [165.0, 0.003572, 0.9991], [170.0, 0.004289, 0.9996],
  [175.0, 0.004497, 0.9999], [180.0, 0.004704, 1.0],
];

export function lerpTable(table: readonly (readonly [number, number])[], x: number): number {
  if (x <= table[0]![0]) return table[0]![1];
  for (let i = 0; i < table.length - 1; i++) {
    const a = table[i]!;
    const b = table[i + 1]!;
    if (x <= b[0]) {
      const f = (x - a[0]) / Math.max(1e-9, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * f;
    }
  }
  return table[table.length - 1]![1];
}

// source: underwater/planet-water/src/lib.rs gamut().
export function gamutPullRgb(rgb: Vec3): Vec3 {
  const luma = Math.max(0, rec709Luma(rgb));
  const lowest = Math.min(rgb[0]!, rgb[1]!, rgb[2]!);
  if (lowest >= 0) return [rgb[0]!, rgb[1]!, rgb[2]!];
  const factor = luma / Math.max(1e-12, luma - lowest);
  return [
    luma + (rgb[0]! - luma) * factor,
    luma + (rgb[1]! - luma) * factor,
    luma + (rgb[2]! - luma) * factor,
  ];
}

// source: underwater/planet-water/src/lib.rs eye() using src/core/physics/light/cie.ts and planck.ts.
export function starEyeWeights31(starKelvin: number): readonly [Float32Array, Float32Array, Float32Array] {
  const weights: [Float32Array, Float32Array, Float32Array] = [
    new Float32Array(VISIBLE_BAND_COUNT),
    new Float32Array(VISIBLE_BAND_COUNT),
    new Float32Array(VISIBLE_BAND_COUNT),
  ];
  const sums = [0, 0, 0];
  for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
    const nm = 400 + 10 * i;
    const rgb = xyzToRgb(observer(nm));
    const planck = planckWeight(nm * 1e-3, starKelvin);
    for (let c = 0; c < 3; c++) {
      const w = rgb[c]! * planck;
      weights[c]![i] = w;
      sums[c]! += w;
    }
  }
  for (let c = 0; c < 3; c++) {
    const inv = sums[c]! > 0 ? 1 / sums[c]! : 0;
    for (let i = 0; i < VISIBLE_BAND_COUNT; i++) weights[c]![i]! *= inv;
  }
  return weights;
}

// source: underwater/planet-ocean/src/dive/light.rs pure().
export function pureWaterAbsorptionPerM(wavelengthNm: number): number {
  if (wavelengthNm < 720) {
    const u = clamp((wavelengthNm - 300) / 10, 0, 41.999);
    const i = Math.floor(u);
    const f = u - i;
    return PURE_WATER_300_720[i]! + (PURE_WATER_300_720[i + 1]! - PURE_WATER_300_720[i]!) * f;
  }
  return lerpTable(PURE_WATER_NIR, wavelengthNm);
}

// source: underwater/planet-ocean/src/dive/light.rs pigment() (Bricaud et al. 1995).
export function bricaudPigmentPerM(wavelengthNm: number, chlorophyllMgM3: number): number {
  if (chlorophyllMgM3 <= 0) return 0;
  const u = clamp((wavelengthNm - 400) / 20, 0, 14.999);
  const i = Math.floor(u);
  const f = u - i;
  const valAt = (idx: number) => BRICAUD_PIGMENT[idx]![1] * Math.pow(chlorophyllMgM3, 1 - BRICAUD_PIGMENT[idx]![2]);
  const base = valAt(i) + (valAt(i + 1) - valAt(i)) * f;
  return wavelengthNm > 700 ? base * smoothstep01(740, 700, wavelengthNm) : base;
}

function samplePetzoldColumn(angleDeg: number, col: 1 | 2, logInterp: boolean): number {
  const deg = Math.max(0.1, angleDeg);
  for (let i = 0; i < PETZOLD_TABLE.length - 1; i++) {
    const a = PETZOLD_TABLE[i]!;
    const b = PETZOLD_TABLE[i + 1]!;
    if (deg <= b[0]) {
      const t = Math.log(deg / a[0]) / Math.log(b[0] / a[0]);
      return logInterp
        ? Math.exp(Math.log(a[col]) + (Math.log(b[col]) - Math.log(a[col])) * t)
        : a[col] + (b[col] - a[col]) * t;
    }
  }
  return PETZOLD_TABLE[PETZOLD_TABLE.length - 1]![col];
}

// source: underwater/planet-ocean/src/dive/light.rs petzold() and inside().
export function petzoldPhasePerSr(angleDeg: number): number {
  return samplePetzoldColumn(angleDeg, 1, true);
}

export function petzoldCumulativeShare(angleDeg: number): number {
  return samplePetzoldColumn(angleDeg, 2, false);
}

// source: Morel 1974 molecular water scattering phase function; underwater/planet-ocean/src/dive/light.rs molecular().
export function morelMolecularPhasePerSr(cosTheta: number): number {
  return 0.06225 * (1 + 0.835 * cosTheta * cosTheta);
}

export class PetzoldPhaseTable {
  readonly table: Float32Array;
  readonly forwardCutShare: number;

  constructor(cutDeg: number = PETZOLD_CUT_DEG) {
    const cutRad = (cutDeg * Math.PI) / 180;
    this.forwardCutShare = petzoldCumulativeShare(cutDeg) - petzoldPhasePerSr(cutDeg) * 2 * Math.PI * (1 - Math.cos(cutRad));
    this.table = new Float32Array(PETZOLD_TABLE_SIZE);
    for (let i = 0; i < PETZOLD_TABLE_SIZE; i++) {
      const u = i / (PETZOLD_TABLE_SIZE - 1);
      this.table[i] = petzoldPhasePerSr(Math.max(cutDeg, 180 * u * u));
    }
  }

  particulatePerSr(cosTheta: number): number {
    const angleFrac = Math.acos(clamp(cosTheta, -1, 1)) / Math.PI;
    const u = Math.sqrt(Math.max(0, angleFrac)) * (this.table.length - 1);
    const i = Math.min(this.table.length - 2, Math.floor(u));
    const f = u - i;
    return this.table[i]! + (this.table[i + 1]! - this.table[i]!) * f;
  }
}

export const SHARED_PETZOLD_PHASE = new PetzoldPhaseTable(PETZOLD_CUT_DEG);

// source: underwater/planet-ocean/src/dive/light.rs Bands.
export class SpectralBands8 {
  readonly name: SpectralRangeName;
  readonly minNm: number;
  readonly maxNm: number;
  readonly toRgb: readonly [Float32Array, Float32Array, Float32Array];
  readonly logWavelength: Float32Array;
  private readonly liftLogRatio: Float32Array;
  private readonly liftLuma: Float32Array;

  constructor(range: SpectralRangeName = 'visible', starKelvin = solarTemperatureK) {
    this.name = range;
    this.minNm = range === 'nir' ? 700 : range === 'uv' ? 300 : 400;
    this.maxNm = range === 'nir' ? 900 : range === 'uv' ? 400 : 700;
    const to: [Float32Array, Float32Array, Float32Array] = [
      new Float32Array(SPECTRAL_BAND_COUNT),
      new Float32Array(SPECTRAL_BAND_COUNT),
      new Float32Array(SPECTRAL_BAND_COUNT),
    ];
    if (range === 'visible') {
      const w31 = starEyeWeights31(starKelvin);
      for (let c = 0; c < 3; c++) {
        for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
          const nm = 400 + 10 * i;
          const u = clamp(((nm - this.minNm) / (this.maxNm - this.minNm)) * SPECTRAL_BAND_COUNT - 0.5, 0, SPECTRAL_BAND_COUNT - 1);
          const j = Math.min(SPECTRAL_BAND_COUNT - 2, Math.floor(u));
          const f = u - j;
          to[c]![j]! += w31[c]![i]! * (1 - f);
          to[c]![j + 1]! += w31[c]![i]! * f;
        }
      }
    } else {
      const mids = [0.83, 0.5, 0.17];
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let i = 0; i < SPECTRAL_BAND_COUNT; i++) {
          const u = (i + 0.5) / SPECTRAL_BAND_COUNT;
          const w = Math.max(0, 1 - Math.abs(u - mids[c]!) / 0.33);
          to[c]![i] = w;
          sum += w;
        }
        if (sum > 0) for (let i = 0; i < SPECTRAL_BAND_COUNT; i++) to[c]![i]! /= sum;
      }
    }
    this.toRgb = to;
    this.logWavelength = new Float32Array(SPECTRAL_BAND_COUNT);
    for (let i = 0; i < SPECTRAL_BAND_COUNT; i++) {
      this.logWavelength[i] = Math.log(Math.max(400, this.wavelengthNm(i)) / 550);
    }

    const visRef = range === 'visible' ? this : new SpectralBands8('visible', starKelvin);
    this.liftLogRatio = new Float32Array(73);
    this.liftLuma = new Float32Array(73);
    const tmp = new Float32Array(SPECTRAL_BAND_COUNT);
    for (let idx = 0; idx < 73; idx++) {
      const power = -9 + 0.25 * idx;
      for (let k = 0; k < SPECTRAL_BAND_COUNT; k++) tmp[k] = Math.exp(-power * visRef.logWavelength[k]!);
      const col = visRef.toLinearRgb(tmp);
      this.liftLogRatio[idx] = Math.log(Math.max(1e-4, col[2]!) / Math.max(1e-4, col[0]!));
      this.liftLuma[idx] = rec709Luma(col);
    }
  }

  wavelengthNm(bandIdx: number): number {
    return this.minNm + ((this.maxNm - this.minNm) * (bandIdx + 0.5)) / SPECTRAL_BAND_COUNT;
  }

  bandMean(sampleNm: (wavelengthNm: number) => number): Spectral8 {
    const out = new Float32Array(SPECTRAL_BAND_COUNT);
    const width = (this.maxNm - this.minNm) / SPECTRAL_BAND_COUNT;
    for (let i = 0; i < SPECTRAL_BAND_COUNT; i++) {
      let acc = 0;
      for (let k = 0; k < 5; k++) acc += sampleNm(this.minNm + width * (i + (k + 0.5) / 5));
      out[i] = acc * 0.2;
    }
    return out;
  }

  toLinearRgb(spec: ArrayLike<number>): Vec3 {
    const raw: Vec3 = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      const w = this.toRgb[c]!;
      for (let i = 0; i < SPECTRAL_BAND_COUNT; i++) acc += w[i]! * spec[i]!;
      raw[c] = acc;
    }
    return gamutPullRgb(raw);
  }

  liftRgb(rgb: Vec3): Spectral8 {
    const out = new Float32Array(SPECTRAL_BAND_COUNT);
    const luma = rec709Luma(rgb);
    if (!(luma > 0)) return out;
    const ratio = Math.log(Math.max(1e-3 * luma, rgb[2]!) / Math.max(1e-3 * luma, rgb[0]!));
    let lo = 0;
    let hi = this.liftLogRatio.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.liftLogRatio[mid]! <= ratio) lo = mid;
      else hi = mid;
    }
    const span = Math.max(1e-6, this.liftLogRatio[hi]! - this.liftLogRatio[lo]!);
    const frac = clamp((ratio - this.liftLogRatio[lo]!) / span, 0, 1);
    const power = -9 + 0.25 * (lo + frac);
    const denom = this.liftLuma[lo]! + (this.liftLuma[hi]! - this.liftLuma[lo]!) * frac;
    const scale = luma / Math.max(1e-9, denom);
    for (let i = 0; i < SPECTRAL_BAND_COUNT; i++) {
      out[i] = scale * Math.exp(-power * this.logWavelength[i]!);
    }
    return out;
  }
}

export interface SpectralWaterMedium {
  readonly refractiveIndex: number;
  readonly absorptionPerM: Spectral8;
  readonly molecularPerM: Spectral8;
  readonly particulatePerM: Spectral8;
  readonly beamExtinctionPerM: Spectral8;
  readonly wideExtinctionPerM: Spectral8;
  readonly phase: PetzoldPhaseTable;
  readonly bands: SpectralBands8;
}

// source: underwater/planet-ocean/src/dive/light.rs Water::new().
export function buildSpectralWaterMedium(
  liquid: LiquidRecord,
  matter: DissolvedMatter,
  bands: SpectralBands8 = new SpectralBands8('visible', solarTemperatureK),
  phase: PetzoldPhaseTable = SHARED_PETZOLD_PHASE,
): SpectralWaterMedium {
  const absorptionPerM = bands.bandMean(nm => {
    let base = 0;
    if (liquid.opticalBase === 'water') {
      base = pureWaterAbsorptionPerM(nm);
    } else if (liquid.opticalBase === 'hydrocarbon') {
      base = 0.004 + 0.35 * liquid.hydrocarbonHazePerM * Math.exp(-0.012 * (nm - 440));
      if (nm > 700) {
        base += 0.12 * Math.exp(-(((nm - 890) / 22) ** 2)) + 0.03 * Math.exp(-(((nm - 725) / 12) ** 2));
      }
    } else {
      base = 400;
    }
    const chl = Math.max(0, matter.chlorophyllMgM3);
    const cdom = matter.cdomPerM * Math.exp(-0.014 * (nm - 440));
    const chlCdom = chl > 0 ? 0.012 * Math.pow(chl, 0.65) * Math.exp(-0.014 * (nm - 440)) : 0;
    const siltAbs = matter.siltGM3 * 0.036 * Math.exp(-0.0115 * (nm - 440));
    return base + bricaudPigmentPerM(nm, chl) + chlCdom + cdom + siltAbs;
  });

  const molecularPerM = bands.bandMean(nm => {
    if (liquid.opticalBase === 'opaque') return 0;
    if (liquid.opticalBase === 'hydrocarbon') return 2.5e-3 * Math.pow(550 / nm, 4.0);
    return 1.93e-3 * Math.pow(550 / nm, 4.32);
  });

  const pChl = matter.chlorophyllMgM3 > 0 ? 0.30 * Math.pow(matter.chlorophyllMgM3, 0.62) : 0;
  const particulatePerM = bands.bandMean(nm =>
    pChl * (550 / nm) + 0.5 * matter.siltGM3 * Math.pow(550 / nm, 0.3) + matter.chalkPerM,
  );

  const beamExtinctionPerM = new Float32Array(SPECTRAL_BAND_COUNT);
  const wideExtinctionPerM = new Float32Array(SPECTRAL_BAND_COUNT);
  const keepWide = 1 - phase.forwardCutShare;
  for (let i = 0; i < SPECTRAL_BAND_COUNT; i++) {
    beamExtinctionPerM[i] = absorptionPerM[i]! + molecularPerM[i]! + particulatePerM[i]!;
    wideExtinctionPerM[i] = absorptionPerM[i]! + molecularPerM[i]! + particulatePerM[i]! * keepWide;
  }

  return {
    refractiveIndex: liquid.refractiveIndex,
    absorptionPerM,
    molecularPerM,
    particulatePerM,
    beamExtinctionPerM,
    wideExtinctionPerM,
    phase,
    bands,
  };
}

export function spectralWaterTurnPerMSr(water: SpectralWaterMedium, cosTheta: number): Spectral8 {
  const mol = morelMolecularPhasePerSr(cosTheta);
  const part = water.phase.particulatePerSr(cosTheta);
  const out = new Float32Array(SPECTRAL_BAND_COUNT);
  for (let i = 0; i < SPECTRAL_BAND_COUNT; i++) {
    out[i] = water.molecularPerM[i]! * mol + water.particulatePerM[i]! * part;
  }
  return out;
}

export interface LiquidOpticsTable {
  readonly refractiveIndex: number;
  readonly opaque: boolean;
  readonly transmittance256: Float32Array;
  readonly scatterRgbPerM: Vec3;
  readonly deepReflectanceRgb: Vec3;
  readonly bubblePlume16: Float32Array;
  readonly meanAbsorptionPerM: Vec3;
}

// source: underwater/planet-water/src/lib.rs Record::optics() using src/makers/land/waters/light/optics.ts bandOpticsPerM.
export function buildLiquidOpticsTable(
  liquid: LiquidRecord,
  matter: DissolvedMatter,
  starKelvin = solarTemperatureK,
): LiquidOpticsTable {
  const eyeW = starEyeWeights31(starKelvin);
  const integrateRgb = (sampleBand: (bandIdx: number) => number): Vec3 => {
    const raw: Vec3 = [0, 0, 0];
    for (let i = 0; i < VISIBLE_BAND_COUNT; i++) {
      const val = sampleBand(i);
      raw[0]! += eyeW[0]![i]! * val;
      raw[1]! += eyeW[1]![i]! * val;
      raw[2]! += eyeW[2]![i]! * val;
    }
    return gamutPullRgb(raw);
  };
  const deepRefl = (absM: number, backM: number): number => {
    const r = (0.33 * backM) / Math.max(1e-9, absM + backM);
    return (0.52 * r) / Math.max(0.1, 1 - 0.48 * r);
  };

  const cached = Array.from({ length: VISIBLE_BAND_COUNT }, (_, i) => bandOpticsPerM(liquid, matter, i));
  const transmittance256 = new Float32Array(256 * 3);
  for (let k = 0; k < 256; k++) {
    const u = k / 256;
    const distM = (4 * u) / (1 - u);
    const rgb = integrateRgb(i => {
      const { absorptionPerM, backscatteringPerM } = cached[i]!;
      return Math.exp(-Math.min(80, (absorptionPerM + backscatteringPerM) * distM));
    });
    transmittance256[3 * k] = rgb[0]!;
    transmittance256[3 * k + 1] = rgb[1]!;
    transmittance256[3 * k + 2] = rgb[2]!;
  }

  const trans3 = integrateRgb(i => {
    const { absorptionPerM, backscatteringPerM } = cached[i]!;
    return Math.exp(-Math.min(80, (absorptionPerM + backscatteringPerM) * 3));
  });
  const meanAbsorptionPerM: Vec3 = [
    -Math.log(clamp(trans3[0]!, 1e-5, 0.9999)) / 3,
    -Math.log(clamp(trans3[1]!, 1e-5, 0.9999)) / 3,
    -Math.log(clamp(trans3[2]!, 1e-5, 0.9999)) / 3,
  ];

  const bubblePlume16 = new Float32Array(16 * 3);
  for (let k = 0; k < 16; k++) {
    const dens = k / 15;
    const bBub = 0.8 * dens * dens;
    const rgb = integrateRgb(i => {
      const { absorptionPerM, backscatteringPerM } = cached[i]!;
      const x = backscatteringPerM + bBub;
      const y = absorptionPerM * 1.6 + 0.02 * dens;
      const q = Math.sqrt(Math.max(1e-12, (y + x) * (y + x) - x * x));
      const r = x / (y + x + q);
      const gone = Math.exp(-2 * q * (0.4 + 1.4 * dens));
      return deepRefl(absorptionPerM, backscatteringPerM) + (0.52 * r * (1 - gone)) / Math.max(1e-6, 1 - r * r * gone);
    });
    bubblePlume16[3 * k] = rgb[0]!;
    bubblePlume16[3 * k + 1] = rgb[1]!;
    bubblePlume16[3 * k + 2] = rgb[2]!;
  }

  return {
    refractiveIndex: liquid.refractiveIndex,
    opaque: liquid.opticalBase === 'opaque',
    transmittance256,
    scatterRgbPerM: integrateRgb(i => cached[i]!.scatteringPerM),
    deepReflectanceRgb: integrateRgb(i => deepRefl(cached[i]!.absorptionPerM, cached[i]!.backscatteringPerM)),
    bubblePlume16,
    meanAbsorptionPerM,
  };
}

export function sampleLiquidTransmittance(table: LiquidOpticsTable, distanceM: number): Vec3 {
  const u = clamp(distanceM / (distanceM + 4), 0, 0.9999) * 256;
  const i = Math.min(254, Math.floor(u));
  const f = Math.min(1, u - i);
  const a = 3 * i;
  const b = a + 3;
  return [
    table.transmittance256[a]! + (table.transmittance256[b]! - table.transmittance256[a]!) * f,
    table.transmittance256[a + 1]! + (table.transmittance256[b + 1]! - table.transmittance256[a + 1]!) * f,
    table.transmittance256[a + 2]! + (table.transmittance256[b + 2]! - table.transmittance256[a + 2]!) * f,
  ];
}

export function sampleBubbleReflectance(table: LiquidOpticsTable, density: number): Vec3 {
  const u = clamp(density, 0, 0.9999) * 15;
  const i = Math.min(14, Math.floor(u));
  const f = u - i;
  const a = 3 * i;
  const b = a + 3;
  return [
    table.bubblePlume16[a]! + (table.bubblePlume16[b]! - table.bubblePlume16[a]!) * f,
    table.bubblePlume16[a + 1]! + (table.bubblePlume16[b + 1]! - table.bubblePlume16[a + 1]!) * f,
    table.bubblePlume16[a + 2]! + (table.bubblePlume16[b + 2]! - table.bubblePlume16[a + 2]!) * f,
  ];
}

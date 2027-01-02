// source: legacy reef-life/stuff.ts; Kuehl et al. 1995; Hochberg et al. 2004; Mazel 1997; Wangpraseurt et al. 2016
import { observer, xyzToRgb } from '../../../core/physics/light/cie';
import { planckWeight } from '../../../core/physics/light/planck';
import type { Kelvin, Metres, UnitInterval } from '../../../core/units';
import type { LaidMaterial, LaidMesh } from '../../shared/laid/scene';
import type { Mesh, Scene, Vector3 } from '../flora/growth/kit';

export const BANDS = 16;
export const LAM: readonly number[] = Array.from({ length: BANDS }, (_, i) => 400 + 20 * i);
export type Spec = number[];
export type PerMetre = number;

// source: Pope & Fry 1997 pure ocean water absorption (1/m, 400..700 nm every 20 nm)
export const POPE_FRY_16: readonly number[] = [
  0.0066, 0.0045, 0.0064, 0.0098, 0.0127, 0.0204, 0.0409, 0.0474,
  0.0619, 0.0896, 0.2224, 0.2755, 0.3108, 0.4100, 0.4650, 0.6240,
];

// source: Pope & Fry 1997 pure water absorption + Mobley 1994 CDOM/silt particulate scattering
export function waterOpticsByBand(
  kdPerM: number,
  silt = 0,
  cdom = 0,
): { readonly attenuationPerM: readonly number[]; readonly backscatterPerM: readonly number[] } {
  const baseKd = Math.max(0.015, kdPerM);
  const bioExtra = Math.max(0, baseKd - 0.020);
  const attenuationPerM = LAM.map((nm, i) =>
    POPE_FRY_16[i]!
    + bioExtra * (0.45 + 0.95 * Math.exp(-0.014 * (nm - 440)))
    + cdom * 6.5 * Math.exp(-0.016 * (nm - 400))
    + silt * 8.0 * (550 / nm),
  );
  const backscatterPerM = LAM.map(nm =>
    0.0018 * Math.pow(475 / nm, 3.6)
    + bioExtra * 0.014 * Math.pow(520 / nm, 1.1)
    + silt * 0.10 * Math.pow(550 / nm, 0.7),
  );
  return { attenuationPerM, backscatterPerM };
}

export function waterAttenuationByBand(kdPerM: number): readonly number[] {
  return waterOpticsByBand(kdPerM, 0, 0).attenuationPerM;
}

export interface Fluorescence {
  readonly ex: Spec;
  readonly em: Spec;
}

export const flat = (value: number): Spec => LAM.map(() => value);
export const band = (evaluate: (wavelengthNm: number) => number): Spec => LAM.map(evaluate);
const gaussian = (wavelengthNm: number, meanNm: number, widthNm: number): number =>
  Math.exp(-0.5 * ((wavelengthNm - meanNm) / widthNm) ** 2);
const logistic = (wavelengthNm: number, midNm: number, widthNm: number): number =>
  1 / (1 + Math.exp(-(wavelengthNm - midNm) / widthNm));

export const pts = (...points: readonly [number, number][]): Spec =>
  band(wavelengthNm => {
    let i = 0;
    while (i < points.length - 2 && wavelengthNm > points[i + 1]![0]) i++;
    const [a, x] = points[i]!;
    const [b, y] = points[i + 1]!;
    const t = Math.min(1, Math.max(0, (wavelengthNm - a) / (b - a)));
    return x + (y - x) * t;
  });

export const plus = (first: readonly number[], second: readonly number[], weight = 1): Spec =>
  first.map((x, i) => x + weight * second[i]!);

export const times = (spectrum: readonly number[], factor: number): Spec =>
  spectrum.map(x => x * factor);

// source: Kuehl et al. 1995 pigment peaks (435, 460, 485, 635, 675 nm); Hochberg et al. 2004 mean coral reflectance
export const PIG = {
  algae: [3.2, 3.2, 3.2, 3.1, 3.05, 2.9, 2.65, 2.3, 2.05, 1.72, 1.7, 1.85, 1.78, 2.1, 2.2, 0.45] as Spec,
  // source: ESTIMATE, coralline phycoerythrin absorption 500-570 nm
  pinkcrust: band(l => 1.15 * gaussian(l, 440, 30) + 1.05 * gaussian(l, 498, 16) + 1.45 * gaussian(l, 545, 24) + 0.55 * gaussian(l, 575, 14) + 0.35 * gaussian(l, 625, 14) + 0.75 * gaussian(l, 677, 12) + 0.15),
  red: band(l => 2.2 * gaussian(l, 430, 50) + 2.2 * gaussian(l, 500, 28) + 3.0 * gaussian(l, 550, 30) + 1.0 * gaussian(l, 620, 18) + 1.6 * gaussian(l, 677, 13) + 0.35),
  brown: band(l => 2.7 * (1 - logistic(l, 555, 26)) + 2.1 + 1.0 * gaussian(l, 675, 14) - 0.9 * logistic(l, 690, 5)),
  green: band(l => 3.3 * gaussian(l, 435, 34) + 2.2 * gaussian(l, 480, 18) + 2.6 * gaussian(l, 672, 18) + 0.95 * gaussian(l, 640, 22) + 0.45 * logistic(l, 585, 14) + 1.15),
  violet: band(l => 2.1 * gaussian(l, 582, 26) + 0.7 * gaussian(l, 545, 22) + 0.1),
  rose: band(l => 1.6 * gaussian(l, 552, 28) + 0.55 * gaussian(l, 500, 28)),
  yellow: band(l => 2.9 * (1 - logistic(l, 492, 11)) + 0.03),
  orange: band(l => 3.2 * (1 - logistic(l, 545, 13)) + 0.03),
  scarlet: band(l => 3.4 * (1 - logistic(l, 588, 9)) + 0.05),
  black: band(l => 3.0 - 0.6 * (l - 400) / 300),
  brownish: band(l => 2.4 - 1.7 * (l - 400) / 300),
  blue: band(l => 2.6 * logistic(l, 512, 14)),
  azure: band(l => 2.4 * logistic(l, 560, 14) + 0.25),
  none: flat(0),
} as const;

export type PigmentKey = keyof typeof PIG;

export const BASE = {
  skeleton: pts([400, 0.70], [460, 0.78], [700, 0.86]),
  silver: flat(0.75),
  sand: pts([400, 0.32], [500, 0.46], [600, 0.56], [700, 0.62]),
  rock: pts([400, 0.26], [700, 0.40]),
  tissue: pts([400, 0.52], [700, 0.66]),
  basalt: pts([400, 0.055], [700, 0.075]),
  rust: pts([400, 0.06], [520, 0.10], [580, 0.24], [700, 0.40]),
  white: flat(0.80),
  dull: flat(0.5),
} as const;

// source: Mazel 1997 coral fluorescent protein quantum yield 4-6%; Front. Mar. Sci. 2023 emission peaks 485, 516, 579 nm
export const glows = (peakNm: number, yieldShare: UnitInterval, stokesNm = 26, widthNm = 13): Fluorescence => {
  const em = band(l => gaussian(l, peakNm, widthNm) + 0.22 * gaussian(l, peakNm + 32, 22));
  const sum = em.reduce((acc, value) => acc + value, 0);
  return {
    ex: band(l => gaussian(l, peakNm - stokesNm, 26) + 0.45 * gaussian(l, peakNm - 70, 32)),
    em: em.map(x => yieldShare * x / sum),
  };
};

export const FLUO = {
  none: { ex: flat(0), em: flat(0) },
  cyan: glows(486, 0.04),
  green: glows(516, 0.05),
  orange: glows(580, 0.045, 24),
  red: glows(612, 0.04, 40),
} as const;

export type FluoKey = keyof typeof FLUO;

export interface Stuff {
  base?: Spec;
  p1?: Spec;
  p2?: Spec;
  fluo?: Fluorescence;
  glow?: Spec;
  thin?: UnitInterval;
  // source: Wangpraseurt et al. 2016 (~1 mm optical transport length in coral tissue)
  mfp?: Metres;
  mirror?: UnitInterval;
  rough?: UnitInterval;
  f0?: UnitInterval;
  bump?: UnitInterval;
  fine?: PerMetre;
  skin?: number;
}

export interface StuffEntry {
  readonly name: string;
  readonly s: Stuff;
}

const TAB = new WeakMap<Scene, StuffEntry[]>();

export function stuff(scene: Scene, name: string, make: () => Stuff): number {
  let entries = TAB.get(scene);
  if (!entries) {
    entries = [];
    TAB.set(scene, entries);
  }
  return scene.material('sea-' + name, () => {
    const value = make();
    entries!.push({ name, s: value });
    return {
      kind: value.skin === 1 ? 11 : 10,
      refl: [0.3, 0.3, 0.3],
      nv: entries!.length - 1,
      rough: value.rough ?? 0.8,
      f0: value.f0 ?? 0.001,
    };
  });
}

export const table = (scene: Scene): StuffEntry[] => TAB.get(scene) ?? [];

export const record = (value: Stuff): number[] => [
  ...(value.base ?? BASE.tissue),
  ...(value.p1 ?? PIG.none),
  ...(value.p2 ?? PIG.none),
  ...(value.fluo ?? FLUO.none).ex,
  ...(value.fluo ?? FLUO.none).em,
  ...(value.glow ?? PIG.none),
  value.thin ?? 0,
  value.mfp ?? 0,
  value.mirror ?? 0,
  value.rough ?? 0.8,
  value.f0 ?? 0.001,
  value.bump ?? 0.15,
  value.fine ?? 300,
  value.skin ?? 0,
];

// source: Enriquez et al. 2005 double-pass absorption over white aragonite skeleton
export const reflectance = (value: Stuff, pigmentOne = 1, pigmentTwo = 0): Spec =>
  LAM.map((_, i) =>
    (value.base ?? BASE.tissue)[i]!
    * Math.exp(-(pigmentOne * (value.p1 ?? PIG.none)[i]! + pigmentTwo * (value.p2 ?? PIG.none)[i]!))
    * (1 - 0.75 * (value.thin ?? 0))
    * (1 - (value.mirror ?? 0)),
  );

// source: legacy reef-life/other.ts Wien peak blended with underwater optical transmission window
export function harvestPigment(starKelvin: Kelvin, bestWaterNm = 480): Spec {
  const wienPeakNm = 2.898e6 / Math.max(starKelvin, 1800);
  const centreNm = Math.min(640, Math.max(430, 0.55 * wienPeakNm + 0.45 * bestWaterNm));
  const widthNm = 45 + 90 * Math.exp(-(((starKelvin - 3000) / 1400) ** 2));
  return band(l => 0.5 + 2.7 * Math.exp(-(((l - centreNm) / widthNm) ** 2)));
}

export function sampleSpectrumAtNm(spectrum: readonly number[], wavelengthNm: number): number {
  const index = Math.min(BANDS - 2, Math.max(0, Math.floor((wavelengthNm - 400) / 20)));
  const frac = Math.min(1, Math.max(0, (wavelengthNm - (400 + 20 * index)) / 20));
  return spectrum[index]! * (1 - frac) + spectrum[index + 1]! * frac;
}

export function threeBandRgb(spectrum: readonly number[]): Vector3 {
  return [
    sampleSpectrumAtNm(spectrum, 610),
    sampleSpectrumAtNm(spectrum, 550),
    sampleSpectrumAtNm(spectrum, 465),
  ];
}

export function spectrumToLinearRgb(spectrum: readonly number[], illuminantKelvin: Kelvin = 5772): [number, number, number] {
  let x = 0;
  let y = 0;
  let z = 0;
  let wx = 0;
  let wy = 0;
  let wz = 0;
  for (let i = 0; i < BANDS; i++) {
    const wavelengthNm = LAM[i]!;
    const cie = observer(wavelengthNm);
    const weight = planckWeight(wavelengthNm / 1000, illuminantKelvin);
    const value = spectrum[i]!;
    x += cie[0] * weight * value;
    y += cie[1] * weight * value;
    z += cie[2] * weight * value;
    wx += cie[0] * weight;
    wy += cie[1] * weight;
    wz += cie[2] * weight;
  }
  const sampleRgb = xyzToRgb([x, y, z]);
  const whiteRgb = xyzToRgb([wx, wy, wz]);
  return [
    whiteRgb[0] > 1e-12 ? Math.max(0, sampleRgb[0] / whiteRgb[0]) : 0,
    whiteRgb[1] > 1e-12 ? Math.max(0, sampleRgb[1] / whiteRgb[1]) : 0,
    whiteRgb[2] > 1e-12 ? Math.max(0, sampleRgb[2] / whiteRgb[2]) : 0,
  ];
}

export function bandToLinearRgbMatrix(): readonly (readonly [number, number, number])[] {
  let normY = 0;
  for (let i = 0; i < BANDS; i++) normY += observer(LAM[i]!)[1];
  const scale = normY > 1e-12 ? 1 / normY : 1;
  return LAM.map(nm => {
    const cie = observer(nm);
    const rgb = xyzToRgb([cie[0] * scale, cie[1] * scale, cie[2] * scale]);
    return [rgb[0], rgb[1], rgb[2]] as const;
  });
}

export function radianceToLinearRgb(radianceByBand: readonly number[]): [number, number, number] {
  let x = 0;
  let y = 0;
  let z = 0;
  let normY = 0;
  for (let i = 0; i < BANDS; i++) {
    const cie = observer(LAM[i]!);
    const value = Math.max(0, radianceByBand[i]!);
    x += cie[0] * value;
    y += cie[1] * value;
    z += cie[2] * value;
    normY += cie[1];
  }
  const scale = normY > 1e-12 ? 1 / normY : 1;
  const rgb = xyzToRgb([x * scale, y * scale, z * scale]);
  return [Math.max(0, rgb[0]), Math.max(0, rgb[1]), Math.max(0, rgb[2])];
}

export function fluorescenceEmissionSpec(
  value: Stuff,
  incidentByBandWm2: readonly number[],
  openShare = 1,
): Spec {
  const fluo = value.fluo;
  if (!fluo) return flat(0);
  let excitation = 0;
  for (let i = 0; i < BANDS; i++) {
    excitation += Math.max(0, incidentByBandWm2[i]!) * fluo.ex[i]!;
  }
  const factor = excitation * Math.max(0, openShare);
  return fluo.em.map(share => share * factor);
}

export function totalEmissionSpec(
  value: Stuff,
  incidentByBandWm2: readonly number[],
  openShare = 1,
): Spec {
  const fluoSpec = fluorescenceEmissionSpec(value, incidentByBandWm2, openShare);
  const glow = value.glow;
  if (!glow) return fluoSpec;
  const scale = Math.max(0, openShare);
  return fluoSpec.map((f, i) => f + glow[i]! * scale);
}

// source: alien-seas/core.ts SUN, the light of a day is 19.6 in the matter of the standing things; sea-worlds.ts gives it 420 W/m2 in sixteen bands; a surface sends its light every way
const DAY_LIGHT = 19.6, DAY_WM2 = 420;
const GLOW_PER_WM2 = DAY_LIGHT / (DAY_WM2 / BANDS) / Math.PI;

export function meshToLaid(mesh: Mesh): LaidMesh {
  return {
    corners: mesh.nv,
    triangles: mesh.nt,
    p: mesh.p.get(),
    n: mesh.q.get(),
    t: mesh.t.get(),
    c: mesh.c.get(),
    f: mesh.f.get(),
    m: mesh.m,
  };
}

export function stuffToLaidMaterial(value: Stuff, incidentByBandWm2?: readonly number[]): LaidMaterial {
  const baseRgb = threeBandRgb(value.base ?? BASE.tissue);
  const p1Rgb = threeBandRgb(value.p1 ?? PIG.none);
  const p2Rgb = threeBandRgb(value.p2 ?? PIG.none);
  const emit = incidentByBandWm2
    ? threeBandRgb(totalEmissionSpec(value, incidentByBandWm2, 1))
    : value.glow
      ? threeBandRgb(value.glow)
      : undefined;
  return {
    kind: 61,
    refl: baseRgb,
    rough: value.rough ?? 0.8,
    f0: value.f0 ?? 0.001,
    bump: value.bump ?? 0.15,
    ...emit && (emit[0] > 0 || emit[1] > 0 || emit[2] > 0) && { emit },
    raw: [
      ...baseRgb,
      ...p1Rgb,
      ...p2Rgb,
      value.thin ?? 0,
      value.mirror ?? 0,
      value.rough ?? 0.8,
      value.f0 ?? 0.001,
      value.bump ?? 0.15,
      value.fine ?? 300,
      value.skin ?? 0,
      ...(emit ?? [0, 0, 0]).map(wm2 => wm2 * GLOW_PER_WM2),
    ],
  };
}

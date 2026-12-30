import { lightSpeedMS, parsecM } from '../../../../core/physics/constants';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { lineShare, type Lines } from '../../../../core/physics/light/emission/lines';
import { CONE_PARTS, coneSamples, EYE_BANDS, NATIVE_CURVES } from '../../../../core/physics/light/filters/cones';
import { W_M2_HZ_PER_NMGY } from '../../../../core/physics/light/planck';
import { bellDraw, draw } from '../../../../core/random/chain';
import { netShape } from '../../../../engine/render/nebulae/net/channels';
import { seconds, type Moment } from '../../../../universe/time/clock';
import type { PulsarWebTrait } from './records';

// source: cloud/compact-look-4 compact-look/web.py (LINES = 0.38 visible filament share, DUST = 0.55) and nebulae/net/channels.ts
const CRAB_TOTAL_VISIBLE_ERG_S = 1.3e36;
const CRAB_LINE_SHARE = 0.38;
const CRAB_VISIBLE_ERG_S = CRAB_TOTAL_VISIBLE_ERG_S * (1 - CRAB_LINE_SHARE);
const CRAB_HARD_ERG_S = 4e37;
const CRAB_SPIN_POWER_W = 4.5e31;
// source: measured 3D volume integrals of nebulae/net/pass.wgsl net_fill (1.279 per unit stretch) and net_ring (0.0309)
const WHOLE_FILL_UNIT = 1.279;
const WHOLE_RING = 0.0309;
const WHOLE_SKIN = 0.0533;
const WAVELENGTH_BAND_WIDTH_RATIO = 0.14;
const GOLDEN_ANGLE = 2.399963229728653;

// source: src/engine/render/nebulae/net/channels.ts low-ionisation ([N II], H-alpha, [S II]) and high-ionisation ([O III]) lines
const LOW_ION_LINES: Lines = [[0.6583, 0.35], [0.6548, 0.12], [0.6563, 0.28], [0.6716, 0.12], [0.6731, 0.13]];
const HIGH_ION_LINES: Lines = [[0.5007, 0.749], [0.4959, 0.251]];

const EYE_CONE_REF = [0, 1, 2].map(c => coneSamples(c, CONE_PARTS));

export const PULSAR_WEB_ROWS = 10;

export interface PulsarWebSeedBuffer {
  readonly count: number;
  readonly split: number;
  readonly a: number;
  readonly b: number;
  readonly full: number;
  readonly amp: number;
  readonly seeds: Float32Array<ArrayBuffer>;
}

function unitBall(seed: number, channel: string, index: number): [number, number, number] {
  const x = bellDraw(seed, channel + '.x', index);
  const y = bellDraw(seed, channel + '.y', index);
  const z = bellDraw(seed, channel + '.z', index);
  const norm = Math.hypot(x, y, z) || 1;
  return [x / norm, y / norm, z / norm];
}

// source: tools/studies/objects/nebulae/ref/net.py seeds() jittered Fibonacci sphere with random rotation
function sphereSeeds(count: number, seed: number, channel: string, spread: number): [number, number, number][] {
  const phase0 = 2 * Math.PI * draw(seed, channel + '.phi0', 0);
  const jitterScale = spread * Math.sqrt(4 * Math.PI / Math.max(count, 1)) * 0.6;
  const r0 = unitBall(seed, channel + '.rot0', 0);
  const raw1 = unitBall(seed, channel + '.rot1', 0);
  const d01 = r0[0] * raw1[0] + r0[1] * raw1[1] + r0[2] * raw1[2];
  const o1x = raw1[0] - d01 * r0[0], o1y = raw1[1] - d01 * r0[1], o1z = raw1[2] - d01 * r0[2];
  const l1 = Math.hypot(o1x, o1y, o1z) || 1;
  const r1: [number, number, number] = [o1x / l1, o1y / l1, o1z / l1];
  const r2: [number, number, number] = [
    r0[1] * r1[2] - r0[2] * r1[1],
    r0[2] * r1[0] - r0[0] * r1[2],
    r0[0] * r1[1] - r0[1] * r1[0],
  ];
  const out: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const k = i + 0.5;
    const z = 1 - (2 * k) / count;
    const s = Math.sqrt(Math.max(0, 1 - z * z));
    const phi = k * GOLDEN_ANGLE + phase0;
    const px = s * Math.cos(phi) + bellDraw(seed, channel + '.jx', i) * jitterScale;
    const py = s * Math.sin(phi) + bellDraw(seed, channel + '.jy', i) * jitterScale;
    const pz = z + bellDraw(seed, channel + '.jz', i) * jitterScale;
    const norm = Math.hypot(px, py, pz) || 1;
    const ux = px / norm, uy = py / norm, uz = pz / norm;
    out.push([
      ux * r0[0] + uy * r1[0] + uz * r2[0],
      ux * r0[1] + uy * r1[1] + uz * r2[1],
      ux * r0[2] + uy * r1[2] + uz * r2[2],
    ]);
  }
  return out;
}

export function pulsarWebSeedBuffer(trait: PulsarWebTrait): PulsarWebSeedBuffer {
  const ageNormalized = Math.min(1, Math.max(0.05, trait.ageKy / 2.2));
  const shape = netShape({ count: trait.count, split: trait.split, age: ageNormalized });
  const bigCount = trait.count;
  const smallCount = bigCount * trait.split;
  const waveCount = 18;
  const seeds = new Float32Array(4 * (bigCount + smallCount + waveCount));

  const bigDirs = sphereSeeds(bigCount, trait.seed, 'pwn.big', 0.55);
  for (let i = 0; i < bigCount; i++) {
    const [x, y, z] = bigDirs[i]!;
    const h = draw(trait.seed, 'pwn.big.h', i) - 0.5;
    seeds.set([x, y, z, h], 4 * i);
  }
  const smallDirs = sphereSeeds(smallCount, trait.seed + 1, 'pwn.sub', 0.70);
  for (let idx = 0; idx < smallCount; idx++) {
    const [sx, sy, sz] = smallDirs[idx]!;
    let owner = 0;
    let bestDot = -2;
    for (let i = 0; i < bigCount; i++) {
      const b = bigDirs[i]!;
      const d = sx * b[0] + sy * b[1] + sz * b[2];
      if (d > bestDot) { bestDot = d; owner = i; }
    }
    seeds.set([sx, sy, sz, owner], 4 * (bigCount + idx));
  }
  // source: tools/studies/nebula-lab/net.py wave frequencies 5 * (1 + 0.5 * m)
  for (let m = 0; m < 6; m++) {
    const freq = 5.0 * (1.0 + 0.5 * m);
    for (let c = 0; c < 3; c++) {
      const [kx, ky, kz] = unitBall(trait.seed + 991, 'pwn.wave', m * 3 + c);
      const phase = 2 * Math.PI * draw(trait.seed + 991, 'pwn.wave.p', m * 3 + c);
      seeds.set([kx * freq, ky * freq, kz * freq, phase], 4 * (bigCount + smallCount + m * 3 + c));
    }
  }

  return {
    count: bigCount,
    split: trait.split,
    a: shape.a,
    b: shape.b,
    full: shape.full,
    amp: 0.06,
    seeds,
  };
}

function isEyeConeBands(bands: Bands): boolean {
  for (let c = 0; c < 3; c++) {
    const samples = bands.channels[c]!;
    const ref = EYE_CONE_REF[c]!;
    if (samples.length !== ref.length) return false;
    for (let i = 0; i < ref.length; i++) {
      if (Math.abs(samples[i]![0] - ref[i]![0]) > 5e-4 || Math.abs(samples[i]![1] - ref[i]![1]) > 5e-4) return false;
    }
  }
  return true;
}

function coneCurveAt(channel: number, um: number): number {
  const curve = NATIVE_CURVES[EYE_BANDS[channel]!]!;
  if (um < curve.um[0]! || um > curve.um[curve.um.length - 1]!) return 0;
  const pos = (um - curve.um[0]!) / (curve.um[1]! - curve.um[0]!);
  const idx = Math.min(curve.t.length - 2, Math.max(0, Math.floor(pos)));
  const frac = pos - idx;
  const tVal = curve.t[idx]! * (1 - frac) + curve.t[idx + 1]! * frac;
  return tVal / curve.lnNorm;
}

function lineSurfaceBrightnessNmgy(
  bands: Bands,
  lines: Lines,
  powerW: number,
  areaM2: number,
  useConeCurves: boolean,
): [number, number, number] {
  const fluxWm2Sr = powerW / areaM2;
  const z1 = 1 + bands.z;
  if (useConeCurves) {
    const out: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (const [restUm, share] of lines) {
        const obsUm = restUm * z1;
        const obsNu = lightSpeedMS / (obsUm * 1e-6);
        sum += share * (fluxWm2Sr / obsNu) * coneCurveAt(c, obsUm) / (W_M2_HZ_PER_NMGY * z1 * z1);
      }
      out[c] = sum;
    }
    return out;
  }
  const shareVec = lineShare(bands, lines);
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    if (shareVec[c]! < 1e-6) continue;
    let meanUm = 0;
    let totalW = 0;
    for (const [um, w] of bands.channels[c]!) {
      meanUm += um * w;
      totalW += w;
    }
    meanUm /= Math.max(totalW, 1e-30);
    const widthRatio = bands.widths?.[c] ?? WAVELENGTH_BAND_WIDTH_RATIO;
    const dNu = (lightSpeedMS / (meanUm * 1e-6)) * widthRatio;
    out[c] = (shareVec[c]! * fluxWm2Sr) / (dNu * W_M2_HZ_PER_NMGY * z1 * z1 * z1);
  }
  return out;
}

// source: exact integral of (maxUm/um)^slope d(ln um) over [u0, u1]
function powerLawNorm(slope: number, maxUm: number, u0: number, u1: number): number {
  if (Math.abs(slope) < 1e-6) return Math.log(u1 / u0);
  return ((maxUm / u0) ** slope - (maxUm / u1) ** slope) / slope;
}

function synchrotronNmgy(
  bands: Bands,
  slope: number,
  softNormW: number,
  hardNormW: number,
  areaM2: number,
): [number, number, number] {
  const z1 = 1 + bands.z;
  const softZ = powerLawNorm(slope, 30, 0.1, 30);
  const hardZ = powerLawNorm(-0.1, 1.24e-2, 4.1e-5, 1.24e-2);
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (const [um, w] of bands.channels[c]!) {
      const restUm = um / z1;
      const restNu = lightSpeedMS / (restUm * 1e-6);
      let nuFluxWm2Sr = 0;
      if (restUm >= 0.1 && restUm <= 30) {
        nuFluxWm2Sr += (softNormW / areaM2) * ((30 / restUm) ** slope) / softZ;
      }
      if (restUm >= 4.1e-5 && restUm <= 1.24e-2) {
        nuFluxWm2Sr += (hardNormW / areaM2) * ((1.24e-2 / restUm) ** -0.1) / hardZ;
      }
      sum += w * (nuFluxWm2Sr / restNu) / (W_M2_HZ_PER_NMGY * z1 * z1 * z1);
    }
    out[c] = sum;
  }
  return out;
}

export function pulsarWebLineBrightnessNmgy(
  trait: PulsarWebTrait,
  bands: Bands,
  share = 1,
  logShift = 0,
): { readonly low: readonly [number, number, number]; readonly high: readonly [number, number, number] } {
  const invShift = logShift > 0 ? Math.exp(-logShift) : 1;
  const windScale = Math.min(20, Math.max(0.05, trait.spinPowerW / CRAB_SPIN_POWER_W));
  const radiusM = trait.radiusPc * parsecM;
  const areaM2 = 4 * Math.PI * radiusM * radiusM;
  const useCones = isEyeConeBands(bands);
  const linePowerW = CRAB_TOTAL_VISIBLE_ERG_S * CRAB_LINE_SHARE * windScale * share * 1e-7;
  const lowRaw = lineSurfaceBrightnessNmgy(bands, LOW_ION_LINES, linePowerW, areaM2, useCones);
  const highRaw = lineSurfaceBrightnessNmgy(bands, HIGH_ION_LINES, linePowerW, areaM2, useCones);
  return {
    low: [lowRaw[0] * invShift, lowRaw[1] * invShift, lowRaw[2] * invShift],
    high: [highRaw[0] * invShift, highRaw[1] * invShift, highRaw[2] * invShift],
  };
}

export function packPulsarWebRows(
  trait: PulsarWebTrait,
  bands: Bands,
  moment: Moment,
  hasThreads = false,
  logShift = 0,
): Float32Array<ArrayBuffer> {
  const invShift = logShift > 0 ? Math.exp(-logShift) : 1;
  const out = new Float32Array(4 * PULSAR_WEB_ROWS);
  const ageNormalized = Math.min(1, Math.max(0.05, trait.ageKy / 2.2));
  const shape = netShape({ count: trait.count, split: trait.split, age: ageNormalized });
  const windScale = Math.min(20, Math.max(0.05, trait.spinPowerW / CRAB_SPIN_POWER_W));
  const radiusM = trait.radiusPc * parsecM;
  const areaM2 = 4 * Math.PI * radiusM * radiusM;
  const windClock = (seconds(moment) / 3.15576e7) % 1024;
  // source: src/engine/render/nebulae/net/map.json level (0.149 at age 0.45, 0.111 at age 0.80)
  const level = Math.max(0.08, 0.175 - 0.08 * ageNormalized);

  // source: src/engine/render/nebulae/net/pass.wgsl own rows 0..3; dust depth 1.1 matches web.py DUST = 0.55 column extinction
  out.set([shape.a, shape.b, shape.full, shape.late], 0);
  out.set([0, 0, 1, trait.stretch], 4);
  out.set([1, 1, trait.shockFrac, 1.1], 8);
  out.set([trait.axis[0], trait.axis[1], trait.axis[2], windClock], 12);

  const diffuseShare = (hasThreads ? 0.15 : 1.0) / level;
  const { low: lowNmgy, high: highNmgy } = pulsarWebLineBrightnessNmgy(trait, bands, diffuseShare, logShift);
  out.set([lowNmgy[0], lowNmgy[1], lowNmgy[2], 0], 16);
  out.set([highNmgy[0], highNmgy[1], highNmgy[2], 0], 20);

  const visibleW = CRAB_VISIBLE_ERG_S * windScale * 1e-7;
  const hardW = CRAB_HARD_ERG_S * windScale * 1e-7;
  const fillIntegral = WHOLE_FILL_UNIT * Math.max(0.5, trait.stretch);
  const softScaleW = visibleW / (fillIntegral + 2.4 * WHOLE_RING + 0.22 * WHOLE_SKIN);
  const hardScaleW = hardW / (0.03 * fillIntegral + 16 * WHOLE_RING);

  const synchChannels: readonly (readonly [slope: number, low: number, high: number])[] = [
    [0.2, 1.0, 0.0],
    [0.8, 1.0, 0.03],
    [0.8, 2.4, 16.0],
  ];

  for (let idx = 0; idx < synchChannels.length; idx++) {
    const [slope, low, high] = synchChannels[idx]!;
    const visShare = powerLawNorm(slope, 30, 0.39, 0.70) / powerLawNorm(slope, 30, 0.1, 30);
    const softNormW = (low * softScaleW) / Math.max(visShare, 1e-12);
    const hardNormW = high * hardScaleW;
    const rgb = synchrotronNmgy(bands, slope, softNormW, hardNormW, areaM2);
    out.set([rgb[0] * invShift, rgb[1] * invShift, rgb[2] * invShift, 0], 4 * (6 + idx));
  }
  out.set([1.45 * Math.sqrt(1.35), radiusM, 112, 0], 36);
  return out;
}

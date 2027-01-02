import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parsecM, solarLuminosityW } from '../../../../../src/core/physics/constants';
import { across, cross, dot, unit } from '../../../../../src/core/math/vec';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import blackHolesPlug from '../../../../../src/kinds/cosmos/black-hole/plug';
import jetsPlug from '../../../../../src/kinds/cosmos/jet/plug';
import { pasts } from '../../../../../src/makers/cosmos/holes/past';
import { compareHeartEpochs, resolveJet } from '../../../../../src/kinds/cosmos/jet/resolve';
import galaxyPlug from '../../../../../src/makers/cosmos/galaxy/laws/plug';
import { developLinearRgb, marchJetSystem, marchStoredFlow, marchTorusBands, marchYsoBands } from '../../../../../src/makers/cosmos/jets/march';
import { buildGalacticHeartJet, buildTorusOpticalDepthTable } from '../../../../../src/makers/cosmos/jets/nucleus';
import { buildCavityOpticalDepthTable, buildYoungStarJet } from '../../../../../src/makers/cosmos/jets/pulses';
import type { JetSystemRecord } from '../../../../../src/makers/cosmos/jets/record';
import { loadYoungStarFlow } from '../../../../../src/makers/cosmos/jets/stored-flow';
import lightPlug from '../../../../../src/makers/shared/light/plug';
import agesPlug from '../../../../../src/session/ages/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { momentAtCosmicGyr } from '../../../../../src/universe/ages/cosmic-time';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';

const PROOF_DIR = process.env.JET_PROOF_DIR;
const RENDER_W = PROOF_DIR ? 640 : 72;
const RENDER_H = PROOF_DIR ? 360 : 40;
const SEEDED_HEART = '10/24/-26/-27/0';
const ALL_PLUGS = [jetsPlug, blackHolesPlug, agesPlug, galaxyPlug, lightPlug];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

function encodePngRgba(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width, false);
  view.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = [sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', new Uint8Array(0))];
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

function stackVertical(top: Uint8Array, bottom: Uint8Array, width: number, height: number): Uint8Array {
  const gap = 4;
  const out = new Uint8Array(width * (height * 2 + gap) * 4);
  out.set(top, 0);
  for (let i = width * height * 4; i < width * (height + gap) * 4; i += 4) {
    out[i] = 48; out[i + 1] = 48; out[i + 2] = 56; out[i + 3] = 255;
  }
  out.set(bottom, width * (height + gap) * 4);
  return out;
}

function maybeSavePng(filename: string, rgba: Uint8Array, width: number, height: number) {
  if (!PROOF_DIR) return;
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, filename), encodePngRgba(rgba, width, height));
}

function meanRedBlueRatio(rgb: Float32Array): number {
  let r = 0, b = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    r += rgb[i]!;
    b += rgb[i + 2]!;
  }
  return r / Math.max(b, 1e-30);
}

function recordsBoundingBox(records: readonly JetSystemRecord[]): { readonly min: Vec3; readonly max: Vec3 } {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const rec of records) {
    for (const tube of rec.tubes) {
      for (const node of tube.nodes) {
        const r = node.radius;
        const [x, y, z] = node.position;
        if (x - r < minX) minX = x - r;
        if (y - r < minY) minY = y - r;
        if (z - r < minZ) minZ = z - r;
        if (x + r > maxX) maxX = x + r;
        if (y + r > maxY) maxY = y + r;
        if (z + r > maxZ) maxZ = z + r;
      }
    }
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

function frameHorizontalCamera(
  records: readonly JetSystemRecord[],
  primaryAxis: Vec3,
  widthPx: number,
  heightPx: number,
  inclinationDeg = 72,
  rollDeg = 8,
): {
  readonly eyeUnit: Vec3;
  readonly lookAtUnit: Vec3;
  readonly upUnit: Vec3;
  readonly halfWidthUnit: number;
  readonly widthPx: number;
  readonly heightPx: number;
} {
  const ax = unit(primaryAxis);
  const perpA = across(ax);
  const perpB = cross(ax, perpA);
  const inc = (inclinationDeg * Math.PI) / 180;
  const eyeDir = unit([
    Math.cos(inc) * ax[0] + Math.sin(inc) * perpA[0],
    Math.cos(inc) * ax[1] + Math.sin(inc) * perpA[1],
    Math.cos(inc) * ax[2] + Math.sin(inc) * perpA[2],
  ]);
  const fwd: Vec3 = [-eyeDir[0], -eyeDir[1], -eyeDir[2]];
  const projAx = unit([
    ax[0] - dot(ax, fwd) * fwd[0],
    ax[1] - dot(ax, fwd) * fwd[1],
    ax[2] - dot(ax, fwd) * fwd[2],
  ]);
  const rawUp = unit(cross(projAx, fwd));
  const roll = (rollDeg * Math.PI) / 180;
  const upUnit = unit([
    Math.cos(roll) * rawUp[0] + Math.sin(roll) * projAx[0],
    Math.cos(roll) * rawUp[1] + Math.sin(roll) * projAx[1],
    Math.cos(roll) * rawUp[2] + Math.sin(roll) * projAx[2],
  ]);
  const right = unit(cross(fwd, upUnit));
  const up = cross(right, fwd);
  let minR = Infinity, maxR = -Infinity, minU = Infinity, maxU = -Infinity;
  const box = recordsBoundingBox(records);
  const center: Vec3 = [
    0.5 * (box.min[0] + box.max[0]),
    0.5 * (box.min[1] + box.max[1]),
    0.5 * (box.min[2] + box.max[2]),
  ];
  for (const rec of records) {
    for (const tube of rec.tubes) {
      for (const node of tube.nodes) {
        const dx = node.position[0] - center[0];
        const dy = node.position[1] - center[1];
        const dz = node.position[2] - center[2];
        const pr = dx * right[0] + dy * right[1] + dz * right[2];
        const pu = dx * up[0] + dy * up[1] + dz * up[2];
        const rad = node.radius;
        if (pr - rad < minR) minR = pr - rad;
        if (pr + rad > maxR) maxR = pr + rad;
        if (pu - rad < minU) minU = pu - rad;
        if (pu + rad > maxU) maxU = pu + rad;
      }
    }
  }
  const aspect = heightPx / Math.max(widthPx, 1);
  const halfR = 0.5 * (maxR - minR);
  const halfU = 0.5 * (maxU - minU);
  const shiftR = 0.5 * (minR + maxR);
  const shiftU = 0.5 * (minU + maxU);
  const lookAtUnit: Vec3 = [
    center[0] + shiftR * right[0] + shiftU * up[0],
    center[1] + shiftR * right[1] + shiftU * up[1],
    center[2] + shiftR * right[2] + shiftU * up[2],
  ];
  const halfWidthUnit = Math.max(halfR, halfU / Math.max(aspect, 0.2), 1) * 1.14;
  const dist = halfWidthUnit * 3.8;
  return {
    eyeUnit: [
      lookAtUnit[0] + eyeDir[0] * dist,
      lookAtUnit[1] + eyeDir[1] * dist,
      lookAtUnit[2] + eyeDir[2] * dist,
    ],
    lookAtUnit,
    upUnit: perpB ? upUnit : upUnit,
    halfWidthUnit,
    widthPx,
    heightPx,
  };
}

describe('CPU proof pictures: OLD vs NEW stored flow, YSO visible/IR, radio lobes, bent tails, dust rings and heart ageing', () => {
  it('renders the stored young-star RFLW piece at the live-jets opening view', async () => {
    const piece = valueOf(await loadYoungStarFlow());
    const w = PROOF_DIR ? 640 : 160;
    const h = PROOF_DIR ? 300 : 80;
    const img = marchStoredFlow(piece, {
      along: [0.25, 1, 0.3],
      up: [0, 0, 1],
      widthCells: piece.header.dims[0] * 1.12,
      widthPx: w,
      heightPx: h,
      band: 'opening-filters',
      stepCells: PROOF_DIR ? 1.0 : 1.5,
    });
    expect(img.totalFlux).toBeGreaterThan(0);
    expect(img.readsTaken).toBeLessThan(img.stepsTaken);
    const srgb = developLinearRgb(img.linearRgb, w, h, { percentile: 0.985, stretchSoft: 0.14, glareWing: PROOF_DIR ? 0.08 : 0 });
    maybeSavePng('proof-1-stored-flow.png', srgb, w, h);
  }, 180_000);

  it('renders a young-star jet in visible light and near-infrared with disc shadow piercing', async () => {
    const piece = valueOf(await loadYoungStarFlow());
    const yso = buildYoungStarJet({
      address: '10/24/-26/-27/0>0/0/0/0/19',
      seed: 29,
      moment: 0n,
      axis: unit([0.98, 0.14, 0.14]),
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
    const cam = {
      eyeUnit: [0, 38000, 3200] as Vec3,
      lookAtUnit: [0, 0, 0] as Vec3,
      upUnit: [0, 0, 1] as Vec3,
      halfWidthUnit: 19500,
      widthPx: RENDER_W,
      heightPx: RENDER_H,
    };
    const steps = PROOF_DIR ? 900 : 120;
    const cavityTable = buildCavityOpticalDepthTable(yso.cavity!, yso.reachUnit * 1.4, PROOF_DIR ? [32, 44, 32] : [20, 24, 20]);
    const [vis, nir] = marchYsoBands(yso, cam, ['visible', 'near-ir'], { maxSteps: steps, storedFlow: piece, cavityTable });
    expect(vis!.totalFlux).toBeGreaterThan(0);
    expect(nir!.totalFlux).toBeGreaterThan(0);
    const cx = Math.floor(RENDER_W / 2), cy = Math.floor(RENDER_H / 2);
    expect(nir!.transmission[cy * RENDER_W + cx]!).toBeGreaterThan(vis!.transmission[cy * RENDER_W + cx]!);

    const visRgba = developLinearRgb(vis!.linearRgb, RENDER_W, RENDER_H, {
      percentile: 0.985,
      stretchSoft: 0.30,
      glareWing: PROOF_DIR ? 0.09 : 0,
    });
    const nirRgba = developLinearRgb(nir!.linearRgb, RENDER_W, RENDER_H, {
      percentile: 0.985,
      stretchSoft: 0.24,
      glareWing: PROOF_DIR ? 0.09 : 0,
    });
    maybeSavePng('proof-2-yso-visible-vs-nir.png', stackVertical(visRgba, nirRgba, RENDER_W, RENDER_H), RENDER_W, RENDER_H * 2 + 4);
  }, 240_000);

  it('renders an FR-II double lobe in radio with curved head shocks, smooth beamed jet and rolled cocoon clouds', () => {
    const axis = unit([0.92, 0.36, 0.14]);
    const record = valueOf(buildGalacticHeartJet({
      address: '10/24/-26/-27/0',
      seed: 13,
      moment: 0n,
      massSun: 7e8,
      spin: 0.90,
      eddington: 0.08,
      luminosityW: 5e38,
      jetPowerW: 4.5e38,
      torusCover: 0.45,
      dustRadiusM: 0.9 * parsecM,
      axis,
      lobes: { energyJ: 7e52, lengthKpc: 48, headsKpc: [[48, 0, 0], [-48, 0, 0]], meanAgeMyr: 18, radiusKpc: 2.8 },
      redshiftZ: 0.04,
      haloMassMsun: 4e13,
      ambientHydrogenCm3: 2e-3,
      ambientTemperatureK: 3.5e7,
      ambientMagneticMicroG: 8,
      galaxyVelocityKmS: [35, 0, 0],
    }));
    expect(record.causes.sourceKind).toBe('edge-brightened-double');
    const cam = {
      eyeUnit: [0, 160, 10] as Vec3,
      lookAtUnit: [0, 0, 0] as Vec3,
      upUnit: [0, 0, 1] as Vec3,
      halfWidthUnit: 56,
      widthPx: RENDER_W,
      heightPx: RENDER_H,
    };
    const radio = marchJetSystem(record, cam, 'radio', { maxSteps: PROOF_DIR ? 1400 : 120 });
    expect(radio.totalFlux).toBeGreaterThan(0);

    let headR = 0, headB = 0, midR = 0, midB = 0;
    for (let y = 0; y < RENDER_H; y++) {
      for (let x = 0; x < RENDER_W; x++) {
        const i = (y * RENDER_W + x) * 3;
        const fracX = Math.abs((x / RENDER_W) * 2 - 1);
        if (fracX > 0.65) { headR += radio.linearRgb[i]!; headB += radio.linearRgb[i + 2]!; }
        else if (fracX < 0.35 && fracX > 0.08) { midR += radio.linearRgb[i]!; midB += radio.linearRgb[i + 2]!; }
      }
    }
    expect(headB / Math.max(headR, 1e-30)).toBeGreaterThan(midB / Math.max(midR, 1e-30));

    const rgba = developLinearRgb(radio.linearRgb, RENDER_W, RENDER_H, {
      percentile: 0.96,
      stretchSoft: 0.085,
      glareWing: PROOF_DIR ? 0.08 : 0,
      saturation: 1.10,
    });
    maybeSavePng('proof-3-double-lobe-radio.png', rgba, RENDER_W, RENDER_H);
  }, 240_000);

  it('renders a ram-pressure bent tail in radio and a clumpy nuclear dusty ring in visible vs mid-IR', () => {
    const tail = valueOf(buildGalacticHeartJet({
      address: '10/24/-26/-27/1',
      seed: 109,
      moment: 0n,
      massSun: 1.5e8,
      spin: 0.72,
      eddington: 0.04,
      luminosityW: 2e38,
      jetPowerW: 3.5e37,
      torusCover: 0.55,
      dustRadiusM: 0.7 * parsecM,
      axis: [0, 0, 1],
      lobes: { energyJ: 1.5e52, lengthKpc: 115, headsKpc: [[0, 0, 115], [0, 0, -115]], meanAgeMyr: 72, radiusKpc: 3.0 },
      redshiftZ: 0.02,
      haloMassMsun: 2.2e14,
      ambientHydrogenCm3: 6e-3,
      ambientTemperatureK: 5e7,
      ambientMagneticMicroG: 6,
      galaxyVelocityKmS: [1450, 0, 0],
    }));
    expect(tail.causes.sourceKind).toBe('bent-radio-tail');
    const tailBox = recordsBoundingBox([tail]);
    const tailMidX = 0.5 * (tailBox.min[0] + tailBox.max[0]);
    const tailMidZ = 0.5 * (tailBox.min[2] + tailBox.max[2]);
    const tailHalfX = 0.5 * (tailBox.max[0] - tailBox.min[0]);
    const tailHalfZ = 0.5 * (tailBox.max[2] - tailBox.min[2]);
    const tailCam = {
      eyeUnit: [tailMidX + 20, -260, tailMidZ + 38] as Vec3,
      lookAtUnit: [tailMidX, 0, tailMidZ] as Vec3,
      upUnit: [0, 0, 1] as Vec3,
      halfWidthUnit: Math.max(tailHalfX, tailHalfZ / (RENDER_H / RENDER_W)) * 1.12,
      widthPx: RENDER_W,
      heightPx: RENDER_H,
    };
    const tailRadio = marchJetSystem(tail, tailCam, 'radio', { maxSteps: PROOF_DIR ? 1400 : 120 });
    expect(tailRadio.totalFlux).toBeGreaterThan(0);
    maybeSavePng(
      'proof-4a-bent-tail-radio.png',
      developLinearRgb(tailRadio.linearRgb, RENDER_W, RENDER_H, {
        percentile: 0.90,
        stretchSoft: 0.015,
        glareWing: PROOF_DIR ? 0.07 : 0,
        saturation: 1.12,
      }),
      RENDER_W,
      RENDER_H,
    );
  }, 180_000);

  it('renders a clumpy nuclear dusty ring in visible vs mid-IR with one shared density march', () => {
    const heart = valueOf(buildGalacticHeartJet({
      address: '10/24/-26/-27/1',
      seed: 109,
      moment: 0n,
      massSun: 1.5e8,
      spin: 0.72,
      eddington: 0.04,
      luminosityW: 2e38,
      jetPowerW: 3.5e37,
      torusCover: 0.55,
      dustRadiusM: 0.7 * parsecM,
      axis: [0, 0, 1],
      lobes: { energyJ: 1.5e52, lengthKpc: 115, headsKpc: [[0, 0, 115], [0, 0, -115]], meanAgeMyr: 72, radiusKpc: 3.0 },
      redshiftZ: 0.02,
      haloMassMsun: 2.2e14,
      ambientHydrogenCm3: 6e-3,
      ambientTemperatureK: 5e7,
      ambientMagneticMicroG: 6,
      galaxyVelocityKmS: [1450, 0, 0],
    }));
    const ring = heart.dustRing!;
    const rSub = ring.sublimationRadiusPc;
    const torusW = PROOF_DIR ? 640 : 60;
    const torusH = PROOF_DIR ? 360 : 40;
    const torusCam = {
      eyeUnit: [0, 16 * rSub, 5.2 * rSub] as Vec3,
      lookAtUnit: [0, 0, 0] as Vec3,
      upUnit: [0, 0, 1] as Vec3,
      halfWidthUnit: 13 * rSub,
      widthPx: torusW,
      heightPx: torusH,
    };
    const torusTable = buildTorusOpticalDepthTable(ring, 0, PROOF_DIR ? [48, 32, 36] : [24, 16, 20]);
    const [torusVis, torusMir] = marchTorusBands(heart, torusCam, ['visible', 'mid-ir'], { torusTable, maxSteps: PROOF_DIR ? 115 : 60 });
    expect(torusVis!.totalFlux).toBeGreaterThan(0);
    expect(torusMir!.totalFlux).toBeGreaterThan(0);
    const visRgba = developLinearRgb(torusVis!.linearRgb, torusW, torusH, {
      percentile: 0.95,
      stretchSoft: 0.05,
      glareWing: PROOF_DIR ? 0.07 : 0,
    });
    const mirRgba = developLinearRgb(torusMir!.linearRgb, torusW, torusH, {
      percentile: 0.965,
      stretchSoft: 0.06,
      perChannel: true,
      glareWing: PROOF_DIR ? 0.07 : 0,
    });
    maybeSavePng('proof-4b-torus-visible-vs-midir.png', stackVertical(visRgba, mirRgba, torusW, torusH), torusW, torusH * 2 + 4);
  }, 180_000);

  it('renders the same seeded galactic heart young (active peak) and old (expanded aged relic)', async () => {
    const universe = { seed: 1, how: NONE };
    const take = facesFor(ALL_PLUGS, universe)(jetsPlug);
    const cache = pasts();
    const compared = valueOf(await compareHeartEpochs(take, universe, SEEDED_HEART, 12.84, 12.94, cache));
    const fadedToday = valueOf(await resolveJet(take, universe, { address: SEEDED_HEART, moment: momentAtCosmicGyr(13.78) }, cache));

    expect(fadedToday.reachUnit).toBeGreaterThanOrEqual(compared.young.reachUnit);
    expect(compared.old.causes.ageMyr).toBeGreaterThan(compared.young.causes.ageMyr);
    expect(compared.young.causes.breakCoreGHz).toBeGreaterThan(compared.old.causes.breakCoreGHz);
    expect(compared.old.causes.breakCoreGHz).toBeGreaterThan(fadedToday.causes.breakCoreGHz);

    const oldRec = compared.old;
    const cam = frameHorizontalCamera([compared.young, oldRec], compared.young.axis, RENDER_W, RENDER_H, 70, 6);
    const steps = PROOF_DIR ? 1200 : 100;
    const youngRadio = marchJetSystem(compared.young, cam, 'radio', { maxSteps: steps });
    const oldRadio = marchJetSystem(oldRec, cam, 'radio', { maxSteps: steps });
    expect(youngRadio.totalFlux).toBeGreaterThan(0);
    expect(oldRadio.totalFlux).toBeGreaterThan(0);
    expect(meanRedBlueRatio(oldRadio.linearRgb)).toBeGreaterThan(meanRedBlueRatio(youngRadio.linearRgb));

    const youngRgba = developLinearRgb(youngRadio.linearRgb, RENDER_W, RENDER_H, {
      percentile: 0.96,
      stretchSoft: 0.085,
      glareWing: PROOF_DIR ? 0.08 : 0,
      saturation: 1.10,
    });
    const oldRgba = developLinearRgb(oldRadio.linearRgb, RENDER_W, RENDER_H, {
      percentile: 0.95,
      stretchSoft: 0.12,
      glareWing: PROOF_DIR ? 0.08 : 0,
      saturation: 1.08,
    });
    maybeSavePng('proof-5-same-heart-young-vs-old.png', stackVertical(youngRgba, oldRgba, RENDER_W, RENDER_H), RENDER_W, RENDER_H * 2 + 4);
  }, 240_000);
});

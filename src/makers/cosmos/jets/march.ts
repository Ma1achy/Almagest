import { across, cross, sub, unit } from '../../../core/math/vec';
import { smoothstep01 } from '../../../core/math/smooth';
import { lightSpeedUmS, parsecCm, parsecM, solarLuminosityW } from '../../../core/physics/constants';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { grainOptics } from '../../../core/physics/light/dust/grain';
import { phaseHg } from '../../../core/physics/light/phase.twin';
import { frequencyWeight, planckUm } from '../../../core/physics/light/planck';
import { linearToSrgb } from '../../../core/physics/light/srgb.twin';
import {
  STEFAN_BOLTZMANN_W_M2_K4,
  blackBodySurfaceWatts,
  type SpectralBand,
} from '../../../core/physics/light/spectrum/bands';
import { draw } from '../../../core/random/chain';
import { hashPixel } from './noise';
import {
  BAND_WAVELENGTHS_UM,
  OPENING_FILTER_ROWS,
  bandTripletRgb,
  shockGroupBandShare,
  synchrotronBandWatts,
} from './bands';
import {
  buildTorusOpticalDepthTable,
  clusterHotGasDensitySquared,
  lookupTorusOpticalDepth,
  torusDustTauPerPc,
  type TorusOpticalTable,
} from './nucleus';
import {
  buildCavityOpticalDepthTable,
  lookupCavityOpticalDepth,
  outflowCavityDustTauFast,
  type CavityOpticalTable,
} from './pulses';
import type { FlowTube, JetPointPacket, JetSystemRecord } from './record';
import { blockClearanceAt, cachedYoungStarFlow, sampleStoredFlow, type StoredFlowPiece } from './stored-flow';
import { sampleFlowTubeInto, storedFlowHandoverWeights, tubeHandoverWeights } from './tube';

export type JetMarchBand = 'visible' | 'near-ir' | 'mid-ir' | 'radio' | 'soft-xray';

export interface JetCamera {
  readonly eyeUnit: Vec3;
  readonly lookAtUnit: Vec3;
  readonly upUnit: Vec3;
  readonly halfWidthUnit: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly perspective?: boolean;
  readonly fovDeg?: number;
}

export interface JetMarchResult {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly band: JetMarchBand;
  readonly linearRgb: Float32Array;
  readonly transmission: Float32Array;
  readonly peakLinear: number;
  readonly meanLinear: number;
  readonly totalFlux: number;
  readonly stepsTaken: number;
  readonly readsTaken: number;
}

export interface LightPictureVolume {
  readonly id: string;
  readonly kind: 'stored-flow' | 'flow-tube' | 'dust-ring' | 'outflow-cavity';
  readonly stuffId: string;
  readonly centreUnit: Vec3;
  readonly radiusUnit: number;
  readonly unitMetres: number;
  readonly volumeWeight: number;
  readonly pointWeight: number;
  readonly radiation: 'shock-lines' | 'synchrotron' | 'thermal-dust' | 'bremsstrahlung';
}

export interface LightPictureSurface {
  readonly id: string;
  readonly kind: 'sublimation-throat' | 'shock-front' | 'cavity-wall';
  readonly stuffId: string;
  readonly centreUnit: Vec3;
  readonly radiusUnit: number;
  readonly unitMetres: number;
  readonly temperatureK: number;
}

export interface LightPictureItems {
  readonly address: string;
  readonly domain: JetSystemRecord['domain'];
  readonly volumes: readonly LightPictureVolume[];
  readonly surfaces: readonly LightPictureSurface[];
  readonly points: readonly JetPointPacket[];
}

function cameraBasis(camera: JetCamera): {
  readonly fwd: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly scaleX: number;
  readonly scaleY: number;
} {
  const fwd = unit(sub(camera.lookAtUnit, camera.eyeUnit));
  const right = unit(cross(fwd, camera.upUnit));
  const up = cross(right, fwd);
  const aspect = camera.heightPx / Math.max(camera.widthPx, 1);
  const scaleX = camera.perspective && camera.fovDeg
    ? Math.tan((camera.fovDeg * Math.PI) / 360)
    : camera.halfWidthUnit;
  return { fwd, right, up, scaleX, scaleY: scaleX * aspect };
}

function cameraRay(
  camera: JetCamera,
  basis: ReturnType<typeof cameraBasis>,
  sx: number,
  sy: number,
): { readonly origin: Vec3; readonly dir: Vec3 } {
  const eye = camera.eyeUnit;
  if (camera.perspective) {
    return {
      origin: eye,
      dir: unit([
        basis.fwd[0] + sx * basis.scaleX * basis.right[0] + sy * basis.scaleY * basis.up[0],
        basis.fwd[1] + sx * basis.scaleX * basis.right[1] + sy * basis.scaleY * basis.up[1],
        basis.fwd[2] + sx * basis.scaleX * basis.right[2] + sy * basis.scaleY * basis.up[2],
      ]),
    };
  }
  return {
    origin: [
      eye[0] + sx * basis.scaleX * basis.right[0] + sy * basis.scaleY * basis.up[0],
      eye[1] + sx * basis.scaleX * basis.right[1] + sy * basis.scaleY * basis.up[1],
      eye[2] + sx * basis.scaleX * basis.right[2] + sy * basis.scaleY * basis.up[2],
    ],
    dir: basis.fwd,
  };
}

function tubeRayBounds(tube: FlowTube, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): readonly [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  const nodes = tube.nodes;
  const n = nodes.length;
  const stride = Math.max(1, Math.min(3, Math.floor(n / 8)));
  const totalLen = Math.max(nodes[n - 1]!.arcLength, 1);
  const isShock = tube.radiation === 'shock-lines';
  const radMul = isShock ? 5.2 : 2.05;
  for (let i = 0; i < n; i += stride) {
    const j = Math.min(i + stride, n - 1);
    const a = nodes[i]!, b = nodes[j]!;
    let baseR = radMul * Math.max(a.radius, b.radius);
    if (isShock) {
      const frac = Math.min(Math.max(0.5 * (a.arcLength + b.arcLength) / totalLen, 0), 1);
      const shellR = totalLen * 0.24 * Math.pow(Math.max(0.05, Math.sin(Math.PI * Math.pow(frac, 0.80))), 0.70);
      if (shellR > baseR) baseR = shellR;
    }
    const rr = baseR + (b.arcLength - a.arcLength);
    const cx = a.position[0] - ox, cy = a.position[1] - oy, cz = a.position[2] - oz;
    const proj = cx * dx + cy * dy + cz * dz;
    const perp2 = cx * cx + cy * cy + cz * cz - proj * proj;
    if (perp2 < rr * rr) {
      const half = Math.sqrt(rr * rr - perp2);
      lo = Math.min(lo, proj - half);
      hi = Math.max(hi, proj + half);
    }
  }
  return [lo, hi];
}

// source: jets-nuclei/look.py _bb, relative blackbody RGB colour at 630, 540, 450 nm normalised to G = 1.
function starTintRgb(temperatureK: number, band: JetMarchBand): readonly [number, number, number] {
  const waves = band === 'near-ir' ? BAND_WAVELENGTHS_UM.nearIr : BAND_WAVELENGTHS_UM.visible;
  const t = Math.max(temperatureK, 1500);
  const vals = waves.map(um => frequencyWeight(um, t));
  const g = Math.max(vals[1]!, 1e-30);
  return [vals[0]! / g, 1, vals[2]! / g];
}

// source: live-jets/twin.py & live-jets/cost.py, marches an unpacked RFLW piece with 8^3 block clearance skipping.
export function marchStoredFlow(
  piece: StoredFlowPiece,
  options: {
    readonly along?: Vec3;
    readonly up?: Vec3;
    readonly widthCells?: number;
    readonly widthPx?: number;
    readonly heightPx?: number;
    readonly stepCells?: number;
    readonly band?: 'visible' | 'near-ir' | 'opening-filters';
    readonly seed?: number;
  } = {},
): JetMarchResult {
  const [nx, ny, nz] = piece.header.dims;
  const widthPx = options.widthPx ?? 240;
  const heightPx = options.heightPx ?? 120;
  const along = unit(options.along ?? [0.25, 1, 0.3]);
  const upIn = options.up ?? [0, 0, 1];
  const right = unit(cross(along, upIn));
  const up = cross(right, along);
  const widthCells = options.widthCells ?? nx * 1.12;
  const halfX = 0.5 * widthCells;
  const halfY = (halfX * heightPx) / widthPx;
  const cellPerPx = widthCells / widthPx;
  const small = Math.min(Math.max(2 - nx / (cellPerPx * 75), 0), 1);
  const lod = Math.min(Math.max(Math.log2(Math.max(cellPerPx * (0.5 + 0.75 * small), 1)), 0), piece.header.levels - 1);
  const stepBase = (options.stepCells ?? 1.5) * (1 - 0.5 * small) * Math.pow(2, Math.floor(lod));
  const useMap = lod <= 2;
  const coarseMap = lod > 1;
  const bandMode = options.band ?? 'opening-filters';
  const linearRgb = new Float32Array(widthPx * heightPx * 3);
  const transmission = new Float32Array(widthPx * heightPx).fill(1);
  const invD: Vec3 = [
    Math.abs(along[0]) < 1e-9 ? 1e9 : 1 / along[0],
    Math.abs(along[1]) < 1e-9 ? 1e9 : 1 / along[1],
    Math.abs(along[2]) < 1e-9 ? 1e9 : 1 / along[2],
  ];
  const dustK = bandMode === 'near-ir' ? [0.13, 0.20, 0.28] : [0.80, 1.0, 1.27];
  const centre: Vec3 = [nx * 0.5, ny * 0.5, nz * 0.5];
  let stepsTaken = 0;
  let readsTaken = 0;
  let peakLinear = 0;
  let sumLinear = 0;

  for (let iy = 0; iy < heightPx; iy++) {
    const sy = 1 - ((iy + 0.5) / heightPx) * 2;
    for (let ix = 0; ix < widthPx; ix++) {
      const sx = ((ix + 0.5) / widthPx) * 2 - 1;
      const ox = centre[0] - 2000 * along[0] + sx * halfX * right[0] + sy * halfY * up[0];
      const oy = centre[1] - 2000 * along[1] + sx * halfX * right[1] + sy * halfY * up[1];
      const oz = centre[2] - 2000 * along[2] + sx * halfX * right[2] + sy * halfY * up[2];
      const t0x = -ox * invD[0], t1x = (nx - ox) * invD[0];
      const t0y = -oy * invD[1], t1y = (ny - oy) * invD[1];
      const t0z = -oz * invD[2], t1z = (nz - oz) * invD[2];
      let t = Math.max(Math.min(t0x, t1x), Math.min(t0y, t1y), Math.min(t0z, t1z));
      const tEnd = Math.min(Math.max(t0x, t1x), Math.max(t0y, t1y), Math.max(t0z, t1z));
      if (tEnd <= t) continue;
      let g0 = 0, g1 = 0, g2 = 0, tau = 0;
      t += stepBase * hashPixel(ix, iy, options.seed ?? 1);
      while (t < tEnd) {
        const px = ox + t * along[0];
        const py = oy + t * along[1];
        const pz = oz + t * along[2];
        stepsTaken++;
        if (useMap) {
          const clearance = blockClearanceAt(piece, px, py, pz, coarseMap);
          if (clearance > 0) {
            const bx = Math.floor(px / 8), by = Math.floor(py / 8), bz = Math.floor(pz / 8);
            const fx = (along[0] > 0 ? bx + clearance : bx - clearance + 1) * 8;
            const fy = (along[1] > 0 ? by + clearance : by - clearance + 1) * 8;
            const fz = (along[2] > 0 ? bz + clearance : bz - clearance + 1) * 8;
            const runX = Math.abs(along[0]) < 1e-9 ? 1e9 : (fx - px) * invD[0];
            const runY = Math.abs(along[1]) < 1e-9 ? 1e9 : (fy - py) * invD[1];
            const runZ = Math.abs(along[2]) < 1e-9 ? 1e9 : (fz - pz) * invD[2];
            t += Math.max(Math.min(runX, runY, runZ), 0) + 0.05;
            continue;
          }
        }
        const v = sampleStoredFlow(piece, px, py, pz, Math.floor(lod));
        readsTaken++;
        const dt = Math.min(stepBase, tEnd - t);
        const att = Math.exp(-tau);
        g0 += v[0] * dt * att;
        g1 += v[1] * dt * att;
        g2 += v[2] * dt * att;
        tau += v[3] * dt;
        t += stepBase;
      }
      let rgb: readonly [number, number, number];
      if (bandMode === 'opening-filters') {
        rgb = [
          g0 * OPENING_FILTER_ROWS[0][0] + g1 * OPENING_FILTER_ROWS[1][0] + g2 * OPENING_FILTER_ROWS[2][0],
          g0 * OPENING_FILTER_ROWS[0][1] + g1 * OPENING_FILTER_ROWS[1][1] + g2 * OPENING_FILTER_ROWS[2][1],
          g0 * OPENING_FILTER_ROWS[0][2] + g1 * OPENING_FILTER_ROWS[1][2] + g2 * OPENING_FILTER_ROWS[2][2],
        ];
      } else {
        rgb = bandTripletRgb(bandMode, [g0, g1, g2], g1 * 0.85);
      }
      const pIdx = (iy * widthPx + ix) * 3;
      linearRgb[pIdx] = rgb[0];
      linearRgb[pIdx + 1] = rgb[1];
      linearRgb[pIdx + 2] = rgb[2];
      transmission[iy * widthPx + ix] = Math.exp(-tau * dustK[1]!);
      const lum = Math.max(rgb[0], rgb[1], rgb[2]);
      if (lum > peakLinear) peakLinear = lum;
      sumLinear += rgb[0] + rgb[1] + rgb[2];
    }
  }
  const pixelCount = widthPx * heightPx;
  return {
    widthPx,
    heightPx,
    band: bandMode === 'near-ir' ? 'near-ir' : 'visible',
    linearRgb,
    transmission,
    peakLinear,
    meanLinear: sumLinear / Math.max(pixelCount * 3, 1),
    totalFlux: sumLinear,
    stepsTaken,
    readsTaken,
  };
}

interface BandAccumulator {
  readonly band: JetMarchBand;
  readonly linearRgb: Float32Array;
  readonly transmission: Float32Array;
  peakLinear: number;
  sumLinear: number;
}

function forEachPixelRay(
  camera: JetCamera,
  basis: ReturnType<typeof cameraBasis>,
  visit: (ix: number, iy: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => void,
): void {
  const { widthPx, heightPx } = camera;
  for (let iy = 0; iy < heightPx; iy++) {
    const sy = 1 - ((iy + 0.5) / heightPx) * 2;
    for (let ix = 0; ix < widthPx; ix++) {
      const sx = ((ix + 0.5) / widthPx) * 2 - 1;
      const { origin, dir } = cameraRay(camera, basis, sx, sy);
      visit(ix, iy, origin[0], origin[1], origin[2], dir[0], dir[1], dir[2]);
    }
  }
}

function boundTubesForRay(
  tubes: readonly FlowTube[],
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  perspective: boolean | undefined,
  tubeLo: Float64Array,
  tubeHi: Float64Array,
  tMinIn: number,
  tMaxIn: number,
): readonly [number, number] {
  let tMin = tMinIn;
  let tMax = tMaxIn;
  for (let k = 0; k < tubes.length; k++) {
    const [lo, hi] = tubeRayBounds(tubes[k]!, ox, oy, oz, dx, dy, dz);
    const clampedLo = perspective ? Math.max(lo, 0) : lo;
    tubeLo[k] = clampedLo;
    tubeHi[k] = hi;
    if (hi > clampedLo) {
      if (clampedLo < tMin) tMin = clampedLo;
      if (hi > tMax) tMax = hi;
    }
  }
  return [tMin, tMax];
}

function recordBandPixel(
  cfg: BandAccumulator,
  pIdx: number,
  tIdx: number,
  r0: number,
  g0: number,
  b0: number,
  trans: number,
): void {
  cfg.linearRgb[pIdx] = r0;
  cfg.linearRgb[pIdx + 1] = g0;
  cfg.linearRgb[pIdx + 2] = b0;
  cfg.transmission[tIdx] = trans;
  const lum = Math.max(r0, g0, b0);
  if (lum > cfg.peakLinear) cfg.peakLinear = lum;
  cfg.sumLinear += r0 + g0 + b0;
}

function finishBandResults(
  configs: readonly BandAccumulator[],
  widthPx: number,
  heightPx: number,
  stepsTaken: number,
  readsTaken: number,
): readonly JetMarchResult[] {
  const pixelCount = Math.max(widthPx * heightPx * 3, 1);
  return configs.map(cfg => ({
    widthPx,
    heightPx,
    band: cfg.band,
    linearRgb: cfg.linearRgb,
    transmission: cfg.transmission,
    peakLinear: cfg.peakLinear,
    meanLinear: cfg.sumLinear / pixelCount,
    totalFlux: cfg.sumLinear,
    stepsTaken,
    readsTaken,
  }));
}

function accumulateTubeSamples(
  tubes: readonly FlowTube[],
  tubeLo: Float64Array,
  tubeHi: Float64Array,
  hints: Int32Array,
  l: number,
  px: number,
  py: number,
  pz: number,
  vx: number,
  vy: number,
  vz: number,
  timeUnit: number,
  radioFreqs: readonly [number, number, number],
  basis: ReturnType<typeof cameraBasis>,
  nStep: number,
  sampleBuf: Float64Array,
  tubeScale: number,
  shellOnly: boolean,
  minStep: number,
  stepIn: number,
  outChannels: Float64Array,
): { readonly step: number; readonly reads: number; readonly inside: boolean } {
  let step = stepIn;
  let reads = 0;
  let inside = false;
  outChannels[0] = 0;
  outChannels[1] = 0;
  outChannels[2] = 0;
  outChannels[3] = 0;
  for (let k = 0; k < tubes.length; k++) {
    if (l < tubeLo[k]!) {
      step = Math.min(step, Math.max(tubeLo[k]! - l, 1e-5));
      continue;
    }
    if (l > tubeHi[k]!) continue;
    const tube = tubes[k]!;
    sampleFlowTubeInto(
      tube,
      px, py, pz,
      vx, vy, vz,
      timeUnit,
      radioFreqs,
      basis.right[0], basis.right[1], basis.right[2],
      basis.up[0], basis.up[1], basis.up[2],
      nStep % 6 === 0 ? -1 : hints[k]!,
      sampleBuf,
      shellOnly,
    );
    const scaledR = sampleBuf[0]!;
    const localR = sampleBuf[1]!;
    const nodeIdx = sampleBuf[2]!;
    hints[k] = nodeIdx;
    reads++;
    if (scaledR < 1) inside = true;
    outChannels[0] = outChannels[0]! + sampleBuf[3]! * tubeScale;
    outChannels[1] = outChannels[1]! + sampleBuf[4]! * tubeScale;
    outChannels[2] = outChannels[2]! + sampleBuf[5]! * tubeScale;
    outChannels[3] = outChannels[3]! + sampleBuf[6]! * tubeScale;
    const stepTube = scaledR < 1.45
      ? Math.max(tube.stepFraction * localR, 1e-5)
      : Math.max(0.55 * localR, 0.3 * tube.stepFraction * tube.nodes[nodeIdx]!.radius);
    step = Math.min(step, minStep > 0 ? Math.max(stepTube, minStep) : stepTube);
  }
  return { step, reads, inside };
}

function marchTorusBandsInternal(
  record: JetSystemRecord,
  camera: JetCamera,
  bands: readonly JetMarchBand[],
  timeUnit: number,
  maxSteps: number,
  torus: NonNullable<JetSystemRecord['dustRing']>,
  torusTable: TorusOpticalTable,
): readonly JetMarchResult[] {
  const { widthPx, heightPx } = camera;
  const basis = cameraBasis(camera);
  const rMax = torus.outerRadiusPc;
  const rSub = torus.sublimationRadiusPc;
  const torusSteps = Math.min(maxSteps, 600);
  const lumErgS = torus.luminosityW * 1e7;
  const nuRef = lightSpeedUmS / 0.54;
  const invFourPi2 = 1 / (16 * Math.PI * Math.PI);
  const nBands = bands.length;
  const configs = bands.map(b => {
    const waves = b === 'mid-ir'
      ? BAND_WAVELENGTHS_UM.midIr
      : b === 'near-ir'
        ? BAND_WAVELENGTHS_UM.nearIr
        : BAND_WAVELENGTHS_UM.visible;
    const opts = waves.map(um => grainOptics(um, 3.1));
    const isIr = waves.map(um => um > 3);
    return {
      band: b,
      waves,
      k: opts.map(o => o.k),
      g: opts.map(o => o.g),
      isIr,
      thermalScale: waves.map((um, c) => 1e3 * ((um * um) / lightSpeedUmS) * (isIr[c] ? 1 : 0.45)),
      centreLnu: waves.map((um, c) =>
        isIr[c] ? 0 : opts[c]!.albedo * (lumErgS / (9 * nuRef)) * Math.pow((lightSpeedUmS / um) / nuRef, -0.3) * invFourPi2,
      ),
      linearRgb: new Float32Array(widthPx * heightPx * 3),
      transmission: new Float32Array(widthPx * heightPx).fill(1),
      peakLinear: 0,
      sumLinear: 0,
    };
  });
  const iAcc = new Float64Array(nBands * 3);
  const tAcc = new Float64Array(nBands * 3);
  let stepsTaken = 0;
  let readsTaken = 0;

  forEachPixelRay(camera, basis, (ix, iy, ox, oy, oz, dx, dy, dz) => {
      const b = -(ox * dx + oy * dy + oz * dz);
      const c2 = ox * ox + oy * oy + oz * oz - b * b;
      const disc = rMax * rMax - c2;
      if (disc <= 0) return;
      let l = Math.max(b - Math.sqrt(disc), camera.perspective ? 0 : -1e9);
      const lEnd = b + Math.sqrt(disc);
      iAcc.fill(0);
      tAcc.fill(1);
      const jit = hashPixel(ix, iy, record.seed);
      let nStep = 0;
      while (l < lEnd && nStep < torusSteps) {
        const px = ox + l * dx, py = oy + l * dy, pz = oz + l * dz;
        const r = Math.hypot(px, py, pz);
        let st = Math.min(Math.max(0.068 * r, 0.082 * rSub), 0.62 * rSub + 0.072 * r);
        if (nStep === 0) st *= jit;
        const d = torusDustTauPerPc(px, py, pz, timeUnit, torus);
        stepsTaken++;
        if (d > 1e-5) {
          const tauC = lookupTorusOpticalDepth(torusTable, px, py, pz);
          readsTaken++;
          const rSafe = r > 0.05 * rSub ? r : 0.05 * rSub;
          const mu = Math.abs(pz) / (r > 1e-9 ? r : 1e-9);
          const anisotropy = (2 * mu * (1 + 2 * mu)) / 3 + 0.03;
          const subRatio = (rSub / rSafe) * (rSub / rSafe) * (anisotropy / 0.67) * (Math.exp(-1.6 * tauC) + 0.06 * Math.exp(-0.02 * tauC));
          const tempK = Math.min(1500 * Math.pow(subRatio > 1e-12 ? subRatio : 1e-12, 1 / 5.6), 1700);
          const cosSc = -(px * dx + py * dy + pz * dz) / (r > 1e-9 ? r : 1e-9);
          const invRCm2 = 1 / ((rSafe * parsecCm) * (rSafe * parsecCm));
          for (let bi = 0; bi < nBands; bi++) {
            const cfg = configs[bi]!;
            const base = bi * 3;
            for (let ch = 0; ch < 3; ch++) {
              const tCur = tAcc[base + ch]!;
              if (tCur < 1e-4) continue;
              const k = cfg.k[ch]!;
              const dt = d * k * st;
              const keep = Math.exp(-dt);
              let srcFn = cfg.thermalScale[ch]! * planckUm(cfg.waves[ch]!, tempK);
              if (!cfg.isIr[ch]) {
                const ph = 4 * Math.PI * phaseHg(cosSc, cfg.g[ch]!);
                srcFn += cfg.centreLnu[ch]! * anisotropy * invRCm2 * (Math.exp(-tauC * k) * ph + 0.22 * Math.exp(-0.30 * tauC * k));
              }
              iAcc[base + ch] = iAcc[base + ch]! + tCur * srcFn * (1 - keep);
              tAcc[base + ch] = tCur * keep;
            }
          }
        }
        l += st;
        nStep++;
        let anyOpen = false;
        for (let tIdx = 0; tIdx < nBands * 3; tIdx++) {
          if (tAcc[tIdx]! >= 1e-4) { anyOpen = true; break; }
        }
        if (!anyOpen) break;
      }
      const pIdx = (iy * widthPx + ix) * 3;
      const tIdx = iy * widthPx + ix;
      for (let bi = 0; bi < nBands; bi++) {
        const base = bi * 3;
        recordBandPixel(configs[bi]!, pIdx, tIdx, iAcc[base]!, iAcc[base + 1]!, iAcc[base + 2]!, tAcc[base + 1]!);
      }
  });
  return finishBandResults(configs, widthPx, heightPx, stepsTaken, readsTaken);
}

export function marchTorusBands(
  record: JetSystemRecord,
  camera: JetCamera,
  bands: readonly JetMarchBand[],
  options: { readonly timeUnit?: number; readonly maxSteps?: number; readonly torusTable?: TorusOpticalTable } = {},
): readonly JetMarchResult[] {
  const torus = record.dustRing;
  if (!torus) return bands.map(b => marchJetSystem(record, camera, b, options));
  const timeUnit = options.timeUnit ?? 0;
  const torusTable = options.torusTable ?? buildTorusOpticalDepthTable(torus, timeUnit);
  return marchTorusBandsInternal(record, camera, bands, timeUnit, options.maxSteps ?? 240, torus, torusTable);
}

// source: jets-2/yso.py & live-jets/twin.py, marches visible and near-IR YSO bands together with one shared cavity-dust and stored-flow traversal.
function marchYsoBandsInternal(
  record: JetSystemRecord,
  camera: JetCamera,
  bands: readonly ('visible' | 'near-ir')[],
  timeUnit: number,
  maxSteps: number,
  ysoDust: NonNullable<JetSystemRecord['cavity']>,
  ysoTable: CavityOpticalTable,
  flowPiece: StoredFlowPiece | null,
): readonly JetMarchResult[] {
  const { widthPx, heightPx } = camera;
  const basis = cameraBasis(camera);
  const ysoAxis = unit(ysoDust.axis);
  const flowPlacement = record.storedFlow;
  const useStoredFlow = !!(flowPlacement && flowPiece);
  let flowAxX: Vec3 = [1, 0, 0];
  let flowAxY: Vec3 = [0, 1, 0];
  let flowAxZ: Vec3 = [0, 0, 1];
  let flowCellAu = 1;
  let flowLod = 0;
  let fnx = 0, fny = 0, fnz = 0;
  let stx = 0, sty = 0, stz = 0;
  if (useStoredFlow && flowPlacement && flowPiece) {
    flowAxX = unit(flowPlacement.axis);
    const rawY = across(flowAxX);
    const rawZ = cross(flowAxX, rawY);
    const roll = draw(flowPlacement.seed, 'yso.flow.roll') * 2 * Math.PI;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    flowAxY = [cr * rawY[0] + sr * rawZ[0], cr * rawY[1] + sr * rawZ[1], cr * rawY[2] + sr * rawZ[2]];
    flowAxZ = cross(flowAxX, flowAxY);
    flowCellAu = flowPlacement.lengthUnit / flowPiece.header.dims[0];
    const auPerPx = (2 * camera.halfWidthUnit) / Math.max(widthPx, 1);
    flowLod = Math.min(Math.max(Math.floor(Math.log2(Math.max(auPerPx / flowCellAu, 1))), 0), flowPiece.header.levels - 1);
    [fnx, fny, fnz] = flowPiece.header.dims;
    [stx, sty, stz] = flowPiece.header.star;
  }

  const starLumSuns = Math.max(ysoDust.starLuminosityW / solarLuminosityW, 0.1);
  const lineLumSuns = flowPlacement ? Math.max(flowPlacement.lineLuminosityW / solarLuminosityW, 1e-4) : 0.04;
  // source: radiative transfer surface brightness W / au^2 / sr -> relative unit (L_sun / 4pi au^2 / sr).
  const flowEmissivityScale = useStoredFlow ? (lineLumSuns / (flowCellAu * flowCellAu * flowCellAu)) * 22 : 0;
  const shellEmissivityScale = useStoredFlow ? (lineLumSuns / (record.reachUnit * record.reachUnit * record.reachUnit)) * 1.45e5 : 1;
  const radioFreqs = BAND_WAVELENGTHS_UM.radioGHz;
  const needTubes = !useStoredFlow || bands.includes('near-ir');
  const tubeSampleBuf = new Float64Array(9);
  const tubeChanBuf = new Float64Array(4);
  const nBands = bands.length;
  const scatWeight = useStoredFlow ? 1.0 : 1200;
  const configs = bands.map(b => {
    const waves = b === 'near-ir' ? BAND_WAVELENGTHS_UM.nearIr : BAND_WAVELENGTHS_UM.visible;
    const opts = waves.map(um => grainOptics(um, 3.1));
    return {
      band: b,
      useTube: !useStoredFlow || b === 'near-ir',
      flowWeight: b === 'near-ir' ? 0.68 : 1.0,
      starTint: starTintRgb(ysoDust.starTemperatureK, b),
      starScatterBandShare: b === 'near-ir' ? 0.12 : 0.085,
      ambientFactor: b === 'near-ir' ? 0.014 : 0.64,
      starMult: b === 'near-ir' ? 5.2 : 1.15,
      k: [opts[0]!.k, opts[1]!.k, opts[2]!.k] as const,
      albedo: [opts[0]!.albedo, opts[1]!.albedo, opts[2]!.albedo] as const,
      g: [opts[0]!.g, opts[1]!.g, opts[2]!.g] as const,
      linearRgb: new Float32Array(widthPx * heightPx * 3),
      transmission: new Float32Array(widthPx * heightPx).fill(1),
      peakLinear: 0,
      sumLinear: 0,
    };
  });
  const cAcc = new Float64Array(nBands * 4);
  const scAcc = new Float64Array(nBands * 3);
  const hints = needTubes ? new Int32Array(record.tubes.length) : null;
  const tubeLo = new Float64Array(record.tubes.length);
  const tubeHi = new Float64Array(record.tubes.length);
  const ambientBase = (lineLumSuns / (record.reachUnit * record.reachUnit)) * 3.0;
  const starSoftR = Math.max(record.reachUnit * 0.0068, 95);
  const invTwoStarR2 = 1 / (2 * starSoftR * starSoftR);
  let stepsTaken = 0;
  let readsTaken = 0;

  forEachPixelRay(camera, basis, (ix, iy, ox, oy, oz, dx, dy, dz) => {
      const vx = -dx, vy = -dy, vz = -dz;
      const bRay = -(ox * dx + oy * dy + oz * dz);
      let tMin = Math.max(bRay - record.reachUnit, camera.perspective ? 0 : -1e12);
      let tMax = bRay + record.reachUnit;
      if (needTubes) {
        [tMin, tMax] = boundTubesForRay(record.tubes, ox, oy, oz, dx, dy, dz, camera.perspective, tubeLo, tubeHi, tMin, tMax);
      }
      if (tMax <= tMin) return;

      if (hints) hints.fill(-1);
      cAcc.fill(0);
      scAcc.fill(0);
      let l = tMin;
      let nStep = 0;
      const jit = hashPixel(ix, iy, record.seed);
      let tauV = 0;
      let tauToStar = -1;

      while (l < tMax && nStep < maxSteps) {
        const px = ox + l * dx;
        const py = oy + l * dy;
        const pz = oz + l * dz;
        const rHere = Math.hypot(px, py, pz);
        let step = Math.min(Math.max(0.11 * rHere, 28), 1100);
        let f0 = 0, f1 = 0, f2 = 0, f3 = 0;
        let sh0 = 0, sh1 = 0, sh2 = 0, sh3 = 0;

        if (useStoredFlow && flowPiece) {
          const cx = stx + (px * flowAxX[0] + py * flowAxX[1] + pz * flowAxX[2]) / flowCellAu;
          const cy = sty + (px * flowAxY[0] + py * flowAxY[1] + pz * flowAxY[2]) / flowCellAu;
          const cz = stz + (px * flowAxZ[0] + py * flowAxZ[1] + pz * flowAxZ[2]) / flowCellAu;
          if (cx >= 0 && cx < fnx && cy >= 0 && cy < fny && cz >= 0 && cz < fnz) {
            const clearance = flowLod <= 2 ? blockClearanceAt(flowPiece, cx, cy, cz, flowLod > 1) : 0;
            if (clearance === 0) {
              const sampled = sampleStoredFlow(flowPiece, cx, cy, cz, flowLod);
              readsTaken++;
              f0 = sampled[0] * flowEmissivityScale;
              f1 = sampled[1] * flowEmissivityScale;
              f2 = sampled[2] * flowEmissivityScale;
              f3 = (sampled[1] * 0.85 + sampled[0] * 0.30) * flowEmissivityScale;
              step = Math.min(step, flowCellAu * 1.65 * (1 << flowLod));
            } else {
              step = Math.min(step, Math.max(flowCellAu * 8, 120));
            }
          }
        }
        if (hints) {
          const tubeHit = accumulateTubeSamples(
            record.tubes,
            tubeLo,
            tubeHi,
            hints,
            l,
            px, py, pz,
            vx, vy, vz,
            timeUnit,
            radioFreqs,
            basis,
            nStep,
            tubeSampleBuf,
            shellEmissivityScale,
            useStoredFlow,
            useStoredFlow ? 230 : 0,
            step,
            tubeChanBuf,
          );
          step = tubeHit.step;
          readsTaken += tubeHit.reads;
          sh0 = tubeChanBuf[0]!;
          sh1 = tubeChanBuf[1]!;
          sh2 = tubeChanBuf[2]!;
          sh3 = tubeChanBuf[3]!;
        }

        step = Math.min(Math.max(step, 1e-5), tMax - l + 1e-9);
        if (nStep === 0) step *= Math.max(jit, 0.05);

        const dTau = outflowCavityDustTauFast(px, py, pz, ysoAxis[0], ysoAxis[1], ysoAxis[2], ysoDust);
        const transMol = Math.exp(-tauV * 0.13);
        let starTau = 0;
        let innerFalloffInvR2 = 0;
        let cosScatter = 0;
        const doScatter = dTau > 1e-8;
        if (doScatter) {
          starTau = lookupCavityOpticalDepth(ysoTable, px, py, pz);
          const rSafe = rHere > 110 ? rHere : 110;
          cosScatter = -(px * dx + py * dy + pz * dz) / (rHere > 1 ? rHere : 1);
          innerFalloffInvR2 = (starLumSuns * Math.exp(-((rHere / 3400) ** 2))) / (rSafe * rSafe);
        }
        for (let bi = 0; bi < nBands; bi++) {
          const cfg = configs[bi]!;
          const cBase = bi * 4;
          const scBase = bi * 3;
          const tr0 = Math.exp(-tauV * cfg.k[0]);
          const tr1 = Math.exp(-tauV * cfg.k[1]);
          const tr2 = Math.exp(-tauV * cfg.k[2]);
          const fw = cfg.flowWeight;
          const e0 = f0 * fw + (cfg.useTube ? sh0 : 0);
          const e1 = f1 * fw + (cfg.useTube ? sh1 : 0);
          const e2 = f2 * fw + (cfg.useTube ? sh2 : 0);
          const e3 = f3 * fw + (cfg.useTube ? sh3 : 0);
          cAcc[cBase] = cAcc[cBase]! + e0 * tr0 * step;
          cAcc[cBase + 1] = cAcc[cBase + 1]! + e1 * tr1 * step;
          cAcc[cBase + 2] = cAcc[cBase + 2]! + e2 * tr2 * step;
          cAcc[cBase + 3] = cAcc[cBase + 3]! + e3 * transMol * step;
          if (doScatter) {
            const invR2 = innerFalloffInvR2 * cfg.starScatterBandShare;
            const amb = cfg.ambientFactor * dTau * ambientBase;
            for (let ch = 0; ch < 3; ch++) {
              const kC = cfg.k[ch]!;
              const ph = phaseHg(cosScatter, cfg.g[ch]!);
              const scatter = invR2 * cfg.albedo[ch]! * kC * dTau
                * (Math.exp(-starTau * kC) * ph + 0.04 * Math.exp(-0.28 * starTau * kC)) * cfg.starTint[ch]!;
              const tr = ch === 0 ? tr0 : ch === 1 ? tr1 : tr2;
              const ambTint = ch === 0 ? 1.02 : ch === 1 ? 0.98 : 0.96;
              scAcc[scBase + ch] = scAcc[scBase + ch]! + (scatter + amb * ambTint) * tr * step;
            }
          }
        }
        if (tauToStar < 0 && l + step >= bRay) tauToStar = tauV + dTau * Math.max(0, bRay - l);
        tauV += dTau * step;
        l += step;
        nStep++;
        stepsTaken++;
      }

      const starDist2 = (ox + bRay * dx) ** 2 + (oy + bRay * dy) ** 2 + (oz + bRay * dz) ** 2;
      const starProfile = Math.exp(-starDist2 * invTwoStarR2);
      const tauStarEff = tauToStar >= 0 ? tauToStar : tauV * 0.5;
      const pIdx = (iy * widthPx + ix) * 3;
      const tIdx = iy * widthPx + ix;

      for (let bi = 0; bi < nBands; bi++) {
        const cfg = configs[bi]!;
        const cBase = bi * 4;
        const scBase = bi * 3;
        let sc0 = scAcc[scBase]!, sc1 = scAcc[scBase + 1]!, sc2 = scAcc[scBase + 2]!;
        if (starProfile > 1e-4) {
          const starAmp = (starLumSuns * cfg.starMult / (starSoftR * starSoftR)) * 0.008 * starProfile;
          sc0 += starAmp * cfg.starTint[0] * Math.exp(-tauStarEff * cfg.k[0]);
          sc1 += starAmp * cfg.starTint[1] * Math.exp(-tauStarEff * cfg.k[1]);
          sc2 += starAmp * cfg.starTint[2] * Math.exp(-tauStarEff * cfg.k[2]);
        }
        const lines = bandTripletRgb(
          cfg.band,
          [cAcc[cBase]!, cAcc[cBase + 1]!, cAcc[cBase + 2]!],
          cAcc[cBase + 3]!,
        );
        recordBandPixel(
          cfg,
          pIdx,
          tIdx,
          lines[0] + sc0 * scatWeight,
          lines[1] + sc1 * scatWeight,
          lines[2] + sc2 * scatWeight,
          Math.exp(-tauV * cfg.k[1]),
        );
      }
  });
  return finishBandResults(configs, widthPx, heightPx, stepsTaken, readsTaken);
}

export function marchYsoBands(
  record: JetSystemRecord,
  camera: JetCamera,
  bands: readonly ('visible' | 'near-ir')[],
  options: {
    readonly timeUnit?: number;
    readonly maxSteps?: number;
    readonly cavityTable?: CavityOpticalTable;
    readonly storedFlow?: StoredFlowPiece | null;
  } = {},
): readonly JetMarchResult[] {
  const ysoDust = record.domain === 'young-star' && record.cavity?.kind === 'protostellar-bowl' ? record.cavity : undefined;
  const flowPiece = record.storedFlow ? (options.storedFlow === undefined ? cachedYoungStarFlow() : options.storedFlow) : null;
  if (!ysoDust) return bands.map(b => marchJetSystem(record, camera, b, options));
  const cavityTable = options.cavityTable ?? buildCavityOpticalDepthTable(ysoDust, record.reachUnit * 1.4);
  return marchYsoBandsInternal(record, camera, bands, options.timeUnit ?? 0, options.maxSteps ?? 900, ysoDust, cavityTable, flowPiece);
}

// source: jets-nuclei/field.py, yso.py, nucleus.py & jets-2/yso.py, unified CPU volume march across stored flows, tubes, cavity dust, starlight and nuclear torus.
export function marchJetSystem(
  record: JetSystemRecord,
  camera: JetCamera,
  band: JetMarchBand,
  options: {
    readonly timeUnit?: number;
    readonly maxSteps?: number;
    readonly torusTable?: TorusOpticalTable;
    readonly cavityTable?: CavityOpticalTable;
    readonly includeTorus?: boolean;
    readonly storedFlow?: StoredFlowPiece | null;
  } = {},
): JetMarchResult {
  const { widthPx, heightPx } = camera;
  const basis = cameraBasis(camera);
  const timeUnit = options.timeUnit ?? 0;
  const maxSteps = options.maxSteps ?? 2400;
  const radioFreqs = BAND_WAVELENGTHS_UM.radioGHz;

  const torus = options.includeTorus && record.dustRing ? record.dustRing : undefined;
  if (torus) {
    const torusTable = options.torusTable ?? buildTorusOpticalDepthTable(torus, timeUnit);
    return marchTorusBandsInternal(record, camera, [band], timeUnit, maxSteps, torus, torusTable)[0]!;
  }

  const cavity = record.cavity;
  const ysoDust = record.domain === 'young-star' && cavity?.kind === 'protostellar-bowl' ? cavity : undefined;
  if (ysoDust && (band === 'visible' || band === 'near-ir')) {
    const ysoTable = options.cavityTable ?? buildCavityOpticalDepthTable(ysoDust, record.reachUnit * 1.4);
    const flowPiece = record.storedFlow ? (options.storedFlow === undefined ? cachedYoungStarFlow() : options.storedFlow) : null;
    return marchYsoBandsInternal(record, camera, [band], timeUnit, maxSteps, ysoDust, ysoTable, flowPiece)[0]!;
  }

  const xrayGas = band === 'soft-xray' && cavity?.kind === 'cluster-cavity' ? cavity : undefined;
  const tubeSampleBuf = new Float64Array(9);
  const tubeChanBuf = new Float64Array(4);
  const activeHeartShare = record.domain === 'galactic-heart'
    ? smoothstep01(1e33, 1e35, record.totalPowerW) * smoothstep01(0.02, 0.25, record.causes.powerW / Math.max(record.causes.luminosityW / 0.05, record.totalPowerW, 1e33))
    : 0;
  const hasActiveJet = record.tubes.some(t => t.label.startsWith('jet-'));
  const isTail = record.causes.sourceKind === 'bent-radio-tail';
  const hasRadioCore = band === 'radio' && !!record.jetBase && activeHeartShare > 0.05 && (hasActiveJet || isTail);
  const coreR = Math.max(record.reachUnit * (isTail ? 0.011 : 0.014), 0.3);
  const haloR = coreR * 3.1;
  const acc: BandAccumulator = {
    band,
    linearRgb: new Float32Array(widthPx * heightPx * 3),
    transmission: new Float32Array(widthPx * heightPx).fill(1),
    peakLinear: 0,
    sumLinear: 0,
  };
  const tubeLo = new Float64Array(record.tubes.length);
  const tubeHi = new Float64Array(record.tubes.length);
  const hints = new Int32Array(record.tubes.length);
  let stepsTaken = 0;
  let readsTaken = 0;

  forEachPixelRay(camera, basis, (ix, iy, ox, oy, oz, dx, dy, dz) => {
      const vx = -dx, vy = -dy, vz = -dz;
      let [tMin, tMax] = boundTubesForRay(record.tubes, ox, oy, oz, dx, dy, dz, camera.perspective, tubeLo, tubeHi, Infinity, -Infinity);
      if (xrayGas) {
        const box = record.reachUnit;
        const b = -(ox * dx + oy * dy + oz * dz);
        tMin = Math.min(tMin, Math.max(b - box, camera.perspective ? 0 : -1e12));
        tMax = Math.max(tMax, b + box);
      }
      const tStarPlane = -(ox * dx + oy * dy + oz * dz);
      let coreBoost = 0;
      if (hasRadioCore) {
        // source: jets-2/views.py & jets-nuclei/views.py, scale-invariant active nuclear synchrotron core where both beams launch.
        const coreDist2 = (ox + tStarPlane * dx) ** 2 + (oy + tStarPlane * dy) ** 2 + (oz + tStarPlane * dz) ** 2;
        const coreVal = Math.exp(-coreDist2 / (2 * coreR * coreR)) + 0.16 * Math.exp(-coreDist2 / (2 * haloR * haloR));
        if (coreVal > 1e-4) coreBoost = (isTail ? 0.032 : 0.088) * record.reachUnit * activeHeartShare * coreVal;
      }
      if (tMax <= tMin && coreBoost === 0) return;

      hints.fill(-1);
      let l = tMin;
      let nStep = 0;
      const jit = hashPixel(ix, iy, record.seed);
      let c0 = 0, c1 = 0, c2 = 0, c3 = 0;
      let xraySum = 0;

      while (l < tMax && nStep < maxSteps) {
        const px = ox + l * dx;
        const py = oy + l * dy;
        const pz = oz + l * dz;
        const tubeHit = accumulateTubeSamples(
          record.tubes,
          tubeLo,
          tubeHi,
          hints,
          l,
          px, py, pz,
          vx, vy, vz,
          timeUnit,
          radioFreqs,
          basis,
          nStep,
          tubeSampleBuf,
          1,
          false,
          0,
          (tMax - tMin) / 40,
          tubeChanBuf,
        );
        readsTaken += tubeHit.reads;
        let step = Math.min(Math.max(tubeHit.step, 1e-5), tMax - l + 1e-9);
        if (nStep === 0) step *= Math.max(jit, 0.05);
        c0 += tubeChanBuf[0]! * step;
        c1 += tubeChanBuf[1]! * step;
        c2 += tubeChanBuf[2]! * step;
        c3 += tubeChanBuf[3]! * step;
        if (xrayGas && !tubeHit.inside) {
          xraySum += clusterHotGasDensitySquared([px, py, pz], xrayGas) * step;
        }
        l += step;
        nStep++;
        stepsTaken++;
      }

      let rgb: readonly [number, number, number];
      if (band === 'soft-xray') {
        rgb = [xraySum * 0.4 + c3 * 0.3, xraySum * 0.75 + c3 * 0.6, xraySum * 1.0 + c3 * 1.0];
      } else if (band === 'radio') {
        const radio = bandTripletRgb('radio', [c0, c1, c2]);
        rgb = coreBoost > 0
          ? [radio[0] + coreBoost * 1.06, radio[1] + coreBoost * 0.96, radio[2] + coreBoost * 0.85]
          : radio;
      } else {
        rgb = bandTripletRgb(band === 'mid-ir' ? 'mid-ir' : 'visible', [c0, c1, c2], c3);
      }
      const tIdx = iy * widthPx + ix;
      recordBandPixel(acc, tIdx * 3, tIdx, rgb[0], rgb[1], rgb[2], 1);
  });
  return finishBandResults([acc], widthPx, heightPx, stepsTaken, readsTaken)[0]!;
}

function blurRgbSeparable(src: Float32Array, width: number, height: number, sigma: number, dst: Float32Array, tmp: Float32Array): void {
  const radius = Math.min(Math.max(1, Math.ceil(sigma * 3)), Math.max(width, height) - 1);
  const kernel = new Float32Array(2 * radius + 1);
  let kSum = 0;
  const inv2s2 = 1 / (2 * sigma * sigma);
  for (let k = -radius; k <= radius; k++) {
    const w = Math.exp(-k * k * inv2s2);
    kernel[k + radius] = w;
    kSum += w;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] = kernel[i]! / kSum;

  for (let y = 0; y < height; y++) {
    const rowBase = y * width;
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let k = -radius; k <= radius; k++) {
        let sx = x + k;
        if (sx < 0) sx = -sx;
        if (sx >= width) sx = 2 * width - 2 - sx;
        sx = Math.max(0, Math.min(width - 1, sx));
        const w = kernel[k + radius]!;
        const idx = (rowBase + sx) * 3;
        r += src[idx]! * w;
        g += src[idx + 1]! * w;
        b += src[idx + 2]! * w;
      }
      const outIdx = (rowBase + x) * 3;
      tmp[outIdx] = r;
      tmp[outIdx + 1] = g;
      tmp[outIdx + 2] = b;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let k = -radius; k <= radius; k++) {
        let sy = y + k;
        if (sy < 0) sy = -sy;
        if (sy >= height) sy = 2 * height - 2 - sy;
        sy = Math.max(0, Math.min(height - 1, sy));
        const w = kernel[k + radius]!;
        const idx = (sy * width + x) * 3;
        r += tmp[idx]! * w;
        g += tmp[idx + 1]! * w;
        b += tmp[idx + 2]! * w;
      }
      const outIdx = (y * width + x) * 3;
      dst[outIdx] = r;
      dst[outIdx + 1] = g;
      dst[outIdx + 2] = b;
    }
  }
}

// source: jets-2/develop.py glare & jets-nuclei/look.py glare, energy-conserving optical PSF core + multi-scale wings.
export function glareLinearRgb(
  linearRgb: Float32Array,
  widthPx: number,
  heightPx: number,
  options: { readonly corePx?: number; readonly wing?: number } = {},
): Float32Array {
  const wing = options.wing ?? 0.08;
  const coreSigma = (options.corePx ?? 1.4) / 2.355;
  const out = new Float32Array(linearRgb.length);
  const tmp = new Float32Array(linearRgb.length);
  const pass = new Float32Array(linearRgb.length);
  const coreWeight = Math.max(0, 1 - wing);
  if (coreSigma >= 0.35) {
    blurRgbSeparable(linearRgb, widthPx, heightPx, coreSigma, pass, tmp);
    for (let i = 0; i < out.length; i++) out[i] = pass[i]! * coreWeight;
  } else {
    for (let i = 0; i < out.length; i++) out[i] = linearRgb[i]! * coreWeight;
  }
  if (wing > 0) {
    const scaleFactor = Math.max(widthPx / 640, 0.35);
    const scales: readonly (readonly [number, number])[] = [
      [2.6 * scaleFactor, 0.52],
      [8.5 * scaleFactor, 0.32],
      [24 * scaleFactor, 0.16],
    ];
    for (const [sigma, share] of scales) {
      blurRgbSeparable(linearRgb, widthPx, heightPx, Math.max(sigma, 1), pass, tmp);
      const w = wing * share;
      for (let i = 0; i < out.length; i++) out[i]! += pass[i]! * w;
    }
  }
  return out;
}

// source: jets-2/develop.py film & jets-nuclei/look.py film + rgb_stretch, linear camera light to display sRGB bytes.
export function developLinearRgb(
  linearRgb: Float32Array,
  widthPx: number,
  heightPx: number,
  options: {
    readonly exposure?: number;
    readonly percentile?: number;
    readonly glareWing?: number;
    readonly glareCorePx?: number;
    readonly stretchSoft?: number;
    readonly perChannel?: boolean;
    readonly saturation?: number;
  } = {},
): Uint8Array {
  const count = widthPx * heightPx;
  const glareWing = options.glareWing ?? (widthPx >= 120 ? 0.06 : 0);
  const src = glareWing > 0
    ? glareLinearRgb(linearRgb, widthPx, heightPx, { corePx: options.glareCorePx ?? 1.4, wing: glareWing })
    : linearRgb;

  const pct = options.percentile ?? 0.99;
  const channelExposures: [number, number, number] = [1, 1, 1];
  if (options.perChannel) {
    for (let ch = 0; ch < 3; ch++) {
      let maxVal = 0;
      for (let i = 0; i < count; i++) {
        const v = src[3 * i + ch]!;
        if (v > maxVal) maxVal = v;
      }
      const floor = maxVal * 1e-4;
      const lit: number[] = [];
      for (let i = 0; i < count; i++) {
        const v = src[3 * i + ch]!;
        if (v > floor) lit.push(v);
      }
      lit.sort((a, b) => a - b);
      const ref = lit[Math.min(lit.length - 1, Math.floor(lit.length * pct))] ?? 1;
      channelExposures[ch] = ref > 0 ? 1.0 / ref : 1;
    }
  } else if (options.exposure !== undefined) {
    channelExposures[0] = options.exposure;
    channelExposures[1] = options.exposure;
    channelExposures[2] = options.exposure;
  } else {
    let maxLum = 0;
    for (let i = 0; i < count; i++) {
      const m = Math.max(src[3 * i]!, src[3 * i + 1]!, src[3 * i + 2]!);
      if (m > maxLum) maxLum = m;
    }
    const floor = maxLum * 1e-4;
    const lit: number[] = [];
    for (let i = 0; i < count; i++) {
      const m = Math.max(src[3 * i]!, src[3 * i + 1]!, src[3 * i + 2]!);
      if (m > floor) lit.push(m);
    }
    lit.sort((a, b) => a - b);
    const ref = lit[Math.min(lit.length - 1, Math.floor(lit.length * pct))] ?? 1;
    const expo = ref > 0 ? (options.stretchSoft ? 1.0 : 1.2) / ref : 1;
    channelExposures[0] = expo;
    channelExposures[1] = expo;
    channelExposures[2] = expo;
  }

  const soft = options.stretchSoft ?? 0;
  const invAsinh = soft > 0 ? 1 / Math.asinh(1 / soft) : 1;
  const sat = options.saturation ?? 1.0;
  const rgba = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    let r = Math.max(0, src[3 * i]! * channelExposures[0]);
    let g = Math.max(0, src[3 * i + 1]! * channelExposures[1]);
    let b = Math.max(0, src[3 * i + 2]! * channelExposures[2]);
    let outR: number, outG: number, outB: number;
    if (soft > 0) {
      const m = Math.max(r, g, b);
      if (m > 1e-12) {
        const stretched = Math.pow(Math.asinh(m / soft) * invAsinh, 1.18) * 0.92;
        const scaleM = stretched / m;
        r *= scaleM; g *= scaleM; b *= scaleM;
      }
      const peak = Math.max(r, g, b, 1e-9);
      const y = 1 - Math.exp(-1.25 * Math.pow(peak, 1.08));
      let cr = r / peak, cg = g / peak, cb = b / peak;
      const bleach = Math.pow(Math.min(Math.max((Math.log10(peak) - 0.15) / 1.5, 0), 1), 1.2);
      cr += (1 - cr) * bleach;
      cg += (1 - cg) * bleach;
      cb += (1 - cb) * bleach;
      if (sat !== 1) {
        const mean = (cr + cg + cb) / 3;
        cr = Math.min(Math.max(mean + (cr - mean) * sat, 0), 1);
        cg = Math.min(Math.max(mean + (cg - mean) * sat, 0), 1);
        cb = Math.min(Math.max(mean + (cb - mean) * sat, 0), 1);
      }
      outR = y * cr;
      outG = y * cg;
      outB = y * cb;
    } else {
      const mr = Math.max(0, 0.90 * r + 0.08 * g + 0.02 * b);
      const mg = Math.max(0, 0.07 * r + 0.86 * g + 0.07 * b);
      const mb = Math.max(0, 0.02 * r + 0.08 * g + 0.90 * b);
      outR = 1 - Math.exp((-mr * (1 + 0.15 * mr)) / (1 + 0.12 * mr));
      outG = 1 - Math.exp((-mg * (1 + 0.15 * mg)) / (1 + 0.12 * mg));
      outB = 1 - Math.exp((-mb * (1 + 0.15 * mb)) / (1 + 0.12 * mb));
    }
    const srgb = linearToSrgb([outR, outG, outB]);
    rgba[4 * i] = Math.round(Math.min(Math.max(srgb[0]! * 255, 0), 255));
    rgba[4 * i + 1] = Math.round(Math.min(Math.max(srgb[1]! * 255, 0), 255));
    rgba[4 * i + 2] = Math.round(Math.min(Math.max(srgb[2]! * 255, 0), 255));
    rgba[4 * i + 3] = 255;
  }
  return rgba;
}

export function jetBandPower(record: JetSystemRecord, band: SpectralBand): {
  readonly totalWatts: number;
  readonly jetWatts: number;
  readonly dustRingWatts: number;
  readonly cavityWatts: number;
} {
  let jetWatts = 0;
  let dustRingWatts = 0;
  let cavityWatts = 0;
  const z = record.causes.redshiftZ;

  if (record.domain === 'young-star') {
    const lineTotal = record.causes.luminosityW;
    const isMolecular = record.causes.sourceKind === 'protostellar-class-0-jet';
    const shares = isMolecular ? [0.18, 0.24, 0.08, 0.50] as const : [0.50, 0.28, 0.12, 0.10] as const;
    for (let g = 0; g < 4; g++) {
      jetWatts += lineTotal * shares[g]! * shockGroupBandShare(band, g as 0 | 1 | 2 | 3, record.causes.speedKmS, z);
    }
    if (record.cavity && record.cavity.starLuminosityW > 0) {
      const dustWarmK = 140;
      const areaM2 = (0.04 * record.cavity.starLuminosityW) / (STEFAN_BOLTZMANN_W_M2_K4 * dustWarmK ** 4);
      cavityWatts += blackBodySurfaceWatts(band, dustWarmK, areaM2).watts;
    }
  } else {
    const breakGHz = Math.max(0.05, 0.5 * (record.causes.breakHeadGHz + record.causes.breakCoreGHz));
    jetWatts += synchrotronBandWatts(band, record.causes.luminosityW, 0.65, breakGHz, z);
    if (record.dustRing) {
      const torusPowerW = record.dustRing.torusCover * record.dustRing.luminosityW;
      const hotK = 1150;
      const warmK = 240;
      const hotArea = (0.35 * torusPowerW) / (STEFAN_BOLTZMANN_W_M2_K4 * hotK ** 4);
      const warmArea = (0.65 * torusPowerW) / (STEFAN_BOLTZMANN_W_M2_K4 * warmK ** 4);
      dustRingWatts += blackBodySurfaceWatts(band, hotK, hotArea).watts + blackBodySurfaceWatts(band, warmK, warmArea).watts;
    }
    if (record.cavity?.kind === 'cluster-cavity' && (band.id === 'soft-xray' || band.id === 'hard-xray')) {
      cavityWatts += record.causes.powerW * (band.id === 'soft-xray' ? 0.004 : 0.0006);
    }
  }

  return {
    totalWatts: jetWatts + dustRingWatts + cavityWatts,
    jetWatts,
    dustRingWatts,
    cavityWatts,
  };
}

// source: JOB.md light-picture adapter, exposes volumes, surfaces and points with their stuffs and LOD handover weights.
export function jetLightPictureItems(
  record: JetSystemRecord,
  options: { readonly distanceM: number; readonly focalPx: number },
): LightPictureItems {
  const volumes: LightPictureVolume[] = [];
  const surfaces: LightPictureSurface[] = [];
  const distM = Math.max(options.distanceM, 1);
  const lengthPx = (2 * record.reachUnit * record.unitMetres * options.focalPx) / distM;

  if (record.storedFlow) {
    const w = storedFlowHandoverWeights(lengthPx);
    volumes.push({
      id: `${record.address}/stored-flow`,
      kind: 'stored-flow',
      stuffId: 'shock-gas',
      centreUnit: record.storedFlow.centreUnit,
      radiusUnit: record.storedFlow.lengthUnit * 0.5,
      unitMetres: record.unitMetres,
      volumeWeight: w.volume,
      pointWeight: w.point,
      radiation: 'shock-lines',
    });
  }
  for (const tube of record.tubes) {
    const mid = tube.nodes[Math.floor(tube.nodes.length / 2)]!;
    const end = tube.nodes[tube.nodes.length - 1]!;
    const radiusM = Math.max(mid.radius, 1e-6) * record.unitMetres;
    const radiusPx = (radiusM * options.focalPx) / distM;
    const pixelPerRadius = radiusPx > 0 ? 1 / radiusPx : 1e9;
    const w = tubeHandoverWeights(pixelPerRadius, (end.arcLength * record.unitMetres * options.focalPx) / distM);
    volumes.push({
      id: `${record.address}/${tube.label}`,
      kind: 'flow-tube',
      stuffId: tube.radiation === 'shock-lines' ? 'shock-gas' : 'synchrotron-plasma',
      centreUnit: mid.position,
      radiusUnit: Math.max(end.arcLength * 0.5, mid.radius),
      unitMetres: record.unitMetres,
      volumeWeight: w.volume,
      pointWeight: w.point + w.line,
      radiation: tube.radiation,
    });
    if (tube.shocks.length > 0) {
      const lead = tube.shocks[tube.shocks.length - 1]!;
      surfaces.push({
        id: `${record.address}/${tube.label}/front`,
        kind: 'shock-front',
        stuffId: tube.radiation === 'shock-lines' ? 'shock-gas' : 'synchrotron-plasma',
        centreUnit: end.position,
        radiusUnit: Math.max(lead.innerRadiusShare, mid.radius),
        unitMetres: record.unitMetres,
        temperatureK: tube.radiation === 'shock-lines' ? 1.5e4 : 1e7,
      });
    }
  }
  if (record.dustRing) {
    const ringRadiusM = record.dustRing.outerRadiusPc * parsecM;
    const ringPx = (ringRadiusM * options.focalPx) / distM;
    const w = storedFlowHandoverWeights(ringPx * 2);
    volumes.push({
      id: `${record.address}/dust-ring`,
      kind: 'dust-ring',
      stuffId: 'silicate-graphite-dust',
      centreUnit: [0, 0, 0],
      radiusUnit: record.dustRing.outerRadiusPc / (record.unitMetres / parsecM),
      unitMetres: record.unitMetres,
      volumeWeight: w.volume,
      pointWeight: w.point,
      radiation: 'thermal-dust',
    });
    surfaces.push({
      id: `${record.address}/dust-ring/sublimation`,
      kind: 'sublimation-throat',
      stuffId: 'silicate-graphite-dust',
      centreUnit: [0, 0, 0],
      radiusUnit: record.dustRing.sublimationRadiusPc / (record.unitMetres / parsecM),
      unitMetres: record.unitMetres,
      temperatureK: 1500,
    });
  }
  if (record.cavity) {
    volumes.push({
      id: `${record.address}/cavity`,
      kind: 'outflow-cavity',
      stuffId: record.cavity.kind === 'protostellar-bowl' ? 'molecular-cloud-dust' : 'hot-cluster-gas',
      centreUnit: [0, 0, 0],
      radiusUnit: record.cavity.lengthUnit,
      unitMetres: record.unitMetres,
      volumeWeight: storedFlowHandoverWeights(lengthPx).volume,
      pointWeight: storedFlowHandoverWeights(lengthPx).point,
      radiation: record.cavity.kind === 'protostellar-bowl' ? 'thermal-dust' : 'bremsstrahlung',
    });
  }
  return { address: record.address, domain: record.domain, volumes, surfaces, points: record.points };
}

import {
  telescopeKernels,
  commonSupport,
  draftKernels,
  deliveredFwhm,
  type Kernel,
  type OpticalGrid,
  integralImage,
  transformSize,
  kernelBlocks,
} from '../camera/observe/psf';
import {
  buildPyramidTransfer,
  pyramidTransferBuffers,
  type PyramidTransfer,
} from './telescope-pyramid';
import { cellKernel, seeingLevels, splitSharpKernel } from './telescope-split';
import { bandCamera } from '../camera/observe/telescope';
import { computeCameraPixelScaleArcsec } from '../camera/camera-optics';

// The CPU half of a telescope plan: kernels, summed-area tables and
// transfer spectra. It holds no GPU objects, so a worker can build it
// while the main thread keeps drawing with the previous plan.
export type TransferEntry = {
  sums: Float32Array<ArrayBuffer>;
  // Narrow kernels carry all three channel spectra in one transfer.
  groups: { first: number; count: number; packed: Float32Array<ArrayBuffer> }[];
  blocks: { dx: number; dy: number; group: number }[];
};

export type TransferPlan = {
  // Live ACS uses the same transform size and scratch for both scales.
  wing?: { decimate: number; radius: number; fullRadius: number; transfer: Float32Array<ArrayBuffer> };
  // The transfer below acts on cells of 2^levels pixels, reached by tent
  // filters, and adds to a native 5x5 or 7x7 core if `cores` has one (telescope-split.ts).
  split?: { levels: number; cores: number[][][] };
  // Multi-resolution anti-aliased pyramid for wide kernels (replaces wide partitioned FFT).
  pyramid?: PyramidTransfer;
  /** Per-layer pyramids when supplementary filter layers are active on a wide kernel. */
  pyramidLayers?: PyramidTransfer[];
  r: number;
  n: number;
  wide: boolean;
  step: number;
  layers: number;
  // Pinhole weights per layer, for the virtual 3x3 path.
  pinhole: number[][];
  // Entry for each layer, or -1 for an empty layer.
  slots: number[][];
  entries: TransferEntry[];
  bytes: number;
};

export type TransferLimits = { maxStorageBufferBindingSize?: number; maxBufferSize?: number };

// Live frames may approximate the PSF where the display cannot tell. The
// far wing beyond WING_EPSILON of the flux returns to the kernel, which is
// renormalised, so every source keeps its flux.
// Readbacks and snapshots always build the exact plan.
export const WING_EPSILON = 1e-4;

// RMS error of a split kernel relative to the kernel's own RMS.
export const SPLIT_TOLERANCE = .035;
// A wing on cells reaches no further than this many: one 1024 transform holds it.
const CELL_REACH = 248;

const unique = (kernels: Kernel[]) => [...new Set(kernels)];
const total = (k: Kernel) => k.flux.reduce((a, v) => a + v, 0);

/** Flux moving from a source cell to the cell offset by (i,j): the pixel
 * offsets weighted by their cell overlap, so each kernel keeps its sum. */
export function coarseKernel(k: Kernel, d: number): Kernel {
  const r = k.radius, side = 2 * r + 1, rc = Math.ceil(r / d), m = 2 * rc + 1;
  // Offset o falls between cells floor(o/d) and the next, by linear weights.
  const cell = new Int32Array(side), weight = new Float64Array(side);
  for (let o = -r; o <= r; o++) {
    const c = Math.floor(o / d);
    cell[o + r] = c + rc;
    weight[o + r] = (d - (o - c * d)) / d;
  }
  const rows = new Float64Array(side * m);
  for (let y = 0; y < side; y++) {
    const src = y * side, dst = y * m;
    for (let x = 0; x < side; x++) {
      const v = k.flux[src + x]!;
      if (!v) continue;
      const c = dst + cell[x]!, w = weight[x]!;
      rows[c]! += v * w;
      if (w < 1) rows[c + 1]! += v * (1 - w);
    }
  }
  const flux = new Float64Array(m * m);
  for (let y = 0; y < side; y++) {
    const c = cell[y]! * m, w = weight[y]!, src = y * m;
    for (let x = 0; x < m; x++) {
      const v = rows[src + x]!;
      flux[c + x]! += w * v;
      if (w < 1) flux[c + m + x]! += (1 - w) * v;
    }
  }
  return { radius: rc, flux };
}

// Crop every kernel to the smallest common square holding all but
// WING_EPSILON of its flux, then drop the faintest wide-PSF blocks within
// the same budget. Each kernel is rescaled to its original sum.
export function trimWings(kernels: Kernel[]): Kernel[] {
  kernels = commonSupport(kernels);
  const list = unique(kernels);
  const r = list[0]!.radius;
  let keep = 0;
  for (const k of list) {
    const side = 2 * r + 1, ring = new Float64Array(r + 1);
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) ring[Math.max(Math.abs(x), Math.abs(y))]! += k.flux[(y + r) * side + x + r]!;
    const sum = ring.reduce((a, v) => a + v, 0);
    let outside = 0, R = r;
    while (R > 0 && outside + ring[R]! <= WING_EPSILON * sum) outside += ring[R--]!;
    keep = Math.max(keep, R);
  }
  const map = new Map<Kernel, Kernel>();
  for (const k of list) {
    const side = 2 * r + 1, m = 2 * keep + 1, sum = total(k);
    const flux = new Float64Array(m * m);
    for (let y = -keep; y <= keep; y++)
      for (let x = -keep; x <= keep; x++) flux[(y + keep) * m + x + keep] = k.flux[(y + r) * side + x + r]!;
    const out = { radius: keep, flux };
    // A wide kernel is partitioned into blocks of n/2 pixels (kernelBlocks).
    const n = transformSize(keep);
    if (keep > n / 4) {
      const half = n / 2, cell = (v: number) => Math.sign(v) * Math.floor((Math.abs(v) + n / 4 - 1) / half);
      const reach = cell(keep), across = 2 * reach + 1;
      const index = Int32Array.from({ length: m }, (_, i) => cell(i - keep) + reach);
      const energy = new Float64Array(across * across);
      for (let y = 0; y < m; y++)
        for (let x = 0; x < m; x++) energy[index[y]! * across + index[x]!]! += flux[y * m + x]!;
      let dropped = sum - total(out);
      const drop = new Uint8Array(across * across);
      const centre = reach * across + reach;
      const order = [...energy.keys()].filter(i => i !== centre).sort((a, b) => energy[a]! - energy[b]!);
      for (const i of order) {
        if (dropped + energy[i]! > 2 * WING_EPSILON * sum) break;
        dropped += energy[i]!;
        drop[i] = 1;
      }
      for (let y = 0; y < m; y++)
        for (let x = 0; x < m; x++) if (drop[index[y]! * across + index[x]!]) flux[y * m + x] = 0;
    }
    const kept = total(out);
    if (kept) for (let i = 0; i < flux.length; i++) flux[i]! *= sum / kept;
    map.set(k, out);
  }
  return kernels.map(k => map.get(k)!);
}

// Equal side and equal corner weights: the direct pass holds two per channel.
const symmetric3x3 = ({ flux: f }: Kernel) =>
  f[1] === f[3] && f[1] === f[5] && f[1] === f[7] && f[0] === f[2] && f[0] === f[6] && f[0] === f[8];

// Split an already trimmed PSF without renormalising the parts. A smooth
// transition avoids ringing at the boundary of the decimated annulus.
export function splitKernel(kernel: Kernel, radius: number, d: number) {
  const r = kernel.radius, side = 2*r+1, m = 2*radius+1;
  const flux = new Float64Array(m*m);
  const outer = kernel.flux.slice();
  for (let y=-radius; y<=radius; y++) {
    for (let x=-radius; x<=radius; x++) {
      const t = Math.min(1, (radius-Math.max(Math.abs(x),Math.abs(y)))/(2*d));
      const i = (y+r)*side+x+r;
      const value = outer[i]! * (t*t*(3-2*t));
      flux[(y+radius)*m+x+radius] = value;
      outer[i]! -= value;
    }
  }
  return { core: { radius, flux }, wing: coarseKernel({ radius: r, flux: outer }, d) };
}

// When the scene is smaller than the kernel table, store only the three
// edge masses each source actually uses. Match source3's f32 subtraction
// order so changing the table layout does not shift faint photon counts.
export function edgeMasses(prefix: Float32Array, r: number, width: number, height: number) {
  const side = 2*r+2;
  const masses = new Float32Array(3*width*height);
  const f = Math.fround;
  for (let y=0; y<height; y++) {
    const top = Math.max(0,r-y)*side;
    const bottom = Math.min(side-1,height+r-y)*side;
    for (let x=0; x<width; x++) {
      const left = Math.max(0,r-x);
      const right = Math.min(side-1,width+r-x);
      for (let c=0; c<3; c++) {
        const start = c*side*side;
        const diff = f(prefix[start+top+left]! - prefix[start+bottom+left]!);
        masses[3*(y*width+x)+c] = prefix[start+bottom+right]! + f(diff-prefix[start+top+right]!);
      }
    }
  }
  return masses;
}

/** The transform length for a kernel on this grid. A longer line wastes less of
 * each tile on the overlap, unless the grid leaves most of a tile empty. */
export function transferSize(radius: number, width: number, height: number) {
  const n = transformSize(radius);
  const work = (n: number) => Math.ceil(width / (n - 2 * radius)) * Math.ceil(height / (n - 2 * radius)) * n * n * Math.log2(n);
  return n === 256 && work(512) < work(256) ? 512 : n;
}

// The shortest total work for a kernel no wider than half the transform.
function cellTransferSize(radius: number, width: number, height: number) {
  const work = (n: number) => {
    const step = (n - 2 * radius) & ~3;
    return step > 0 ? Math.ceil(width / step) * Math.ceil(height / step) * n * n * Math.log2(n) : Infinity;
  };
  return [256, 512, 1024].reduce((a, b) => work(b) < work(a) ? b : a);
}

const unit = (k: Kernel): Kernel => {
  const sum = total(k);
  return { radius: k.radius, flux: k.flux.map((v, i) => sum ? v / sum : Number(i === (k.flux.length - 1) / 2)) };
};

/** What to draw with until the plan is there: Gaussians of the delivered width (true), or kernels made another way (telescope-fade.ts). */
export type KernelMaker = (grid: OpticalGrid, reach: number) => Kernel[];
type Draft = boolean | KernelMaker;

// A PSF many pixels wide is computed and applied on cells of two or more
// pixels. Otherwise these are its native kernels.
function splitPlan(grid: OpticalGrid, width: number, height: number, pupils: Map<string, Float32Array> | undefined, draft: Draft):
  { kernels: Kernel[]; split?: TransferPlan['split'] } {
  const { camera, survey, supplements = [] } = grid;
  const scale = grid.pixelScaleArcsec ?? computeCameraPixelScaleArcsec(camera);
  const waves = [...supplements.flatMap(f => f.wavelengths), ...survey.wavelengthsUm].filter(Boolean);
  const narrowest = Math.min(...waves.map(um => deliveredFwhm(bandCamera(camera, survey.id, um), um))) / scale;
  const build = typeof draft === 'function' ? draft : draft ? draftKernels : (g: OpticalGrid, reach: number) => telescopeKernels(g, reach, pupils);
  const levels = seeingLevels(narrowest);
  if (levels) {
    const cell = 2 ** levels;
    const kernels = build({ ...grid, pixelScaleArcsec: scale * cell },
      Math.min(CELL_REACH, Math.ceil(Math.max(width, height) / cell) - 1));
    const trimmed = trimWings(kernels);
    const map = new Map(unique(trimmed).map(k => [k, cellKernel(k, levels)]));
    return { split: { levels, cores: [] as number[][][] }, kernels: trimmed.map(k => map.get(k)!) };
  }
  return { kernels: build(grid, Math.max(width, height) - 1) };
}

// The sharp case: 5x5 native taps over cells of two pixels, or 7x7, if that
// describes every band.
function splitSharp(kernels: Kernel[]) {
  if (kernels[0]!.radius > 480) return;
  const split = (reach: number) => {
    const parts = new Map(unique(kernels).map(k => [k, splitSharpKernel(k, reach)]));
    const all = kernels.map(k => parts.get(k)!);
    return all.some(p => p.error > SPLIT_TOLERANCE) ? undefined : all;
  };
  const all = split(2) ?? split(3);
  if (!all) return;
  // Per layer and symmetry orbit, the weights of the three bands.
  const cores = Array.from({ length: kernels.length / 3 }, (_, layer) =>
    all[0]!.core.map((_, orbit) => [0, 1, 2].map(c => all[3 * layer + c]!.core[orbit]!)));
  return { split: { levels: 1, cores }, kernels: all.map(p => p.coarse) };
}

export function buildTransferPlan(grid: OpticalGrid, width: number, height: number,
  _limits: TransferLimits, pupils?: Map<string, Float32Array>, approximate = false, draft: Draft = false): TransferPlan {
  const { camera } = grid;
  const layers = grid.supplements?.length ?? 0;
  const first: ReturnType<typeof splitPlan> = grid.bypass ? { kernels: [] }
    : approximate ? splitPlan(grid, width, height, pupils, draft)
    : { kernels: telescopeKernels(grid, Math.max(width, height) - 1, pupils) };
  const rawKernels = commonSupport(first.kernels);
  let kernels = rawKernels;
  let split = first.split;
  // The ideal 3x3 transfer is exact and cheap: never approximate it.
  if (approximate && !split && kernels.length && kernels[0]!.radius > 1) {
    kernels = trimWings(kernels);
    // A PSF inside one pixel has no wing to put on cells: it takes the direct pass.
    const inside = !kernels[0]!.radius;
    if (inside) kernels = kernels.map(({ flux }) => ({ radius: 1, flux: Float64Array.of(0, 0, 0, 0, flux[0]!, 0, 0, 0, 0) }));
    const sharp = !inside && splitSharp(kernels);
    if (sharp) ({ split, kernels } = sharp);
  }
  if (split) {
    width = Math.ceil(width / 2 ** split.levels);
    height = Math.ceil(height / 2 ** split.levels);
  }
  // Keep the full kernel's edge integral for both source planes. Restrict
  // the split to one live layer with two non-partitioned 512 transforms.
  const normalisation = kernels;
  let wing: TransferPlan['wing'];
  const fullRadius = kernels[0]?.radius ?? 0;
  if (approximate && !split && camera.presetId === 'hst_acs' && !layers &&
      fullRadius > 256 && fullRadius <= 512) {
    const d = 4, radius = 120, n = transformSize(radius);
    const area = (n/2+1)*n*2;
    const transfer = new Float32Array(3*area);
    kernels = kernels.map((k,c) => {
      const parts = splitKernel(k,radius,d);
      for (const block of kernelBlocks(parts.wing,Math.ceil(width/d),Math.ceil(height/d),n))
        transfer.set(block.otf,c*area);
      return parts.core;
    });
    wing = { decimate: d, fullRadius, radius: Math.ceil(fullRadius/d), transfer };
  }
  // The ideal 3x3 transfer fits in the direct pass on every GPU tier. A
  // live plan draws any symmetric 3x3 kernel there too: it differs from the
  // transform only in how the outermost pixels keep their flux.
  // The direct pass overwrites the result, so only a single-layer live
  // plan takes this route; supplementary layers accumulate in transforms.
  const direct = !split && kernels.length > 0 && kernels[0]!.radius === 1 &&
    (camera.virtualCamera || (approximate && !layers && kernels.every(symmetric3x3)));
  const r = grid.bypass || direct ? 0 : kernels[0]!.radius;
  const n = split ? cellTransferSize(r, width, height) : transferSize(r, width, height);
  const wide = !split && r > n / 4;
  const usePyramid = !grid.bypass && !direct && rawKernels.length >= 3 && wide;
  if (usePyramid) {
    const pyramidLayers: PyramidTransfer[] = [];
    for (let layer = 0; layer <= layers; layer++) {
      pyramidLayers.push(buildPyramidTransfer(rawKernels.slice(3 * layer, 3 * layer + 3)));
    }
    const primary = pyramidLayers[layers]!;
    return {
      pyramid: primary,
      pyramidLayers: layers > 0 ? pyramidLayers : undefined,
      r: primary.fullRadius,
      n: 64,
      wide: false,
      step: 32,
      layers,
      pinhole: Array.from({ length: layers + 1 }, () => []),
      slots: Array.from({ length: layers + 1 }, () => []),
      entries: [],
      bytes: pyramidLayers.reduce((s, p) => s + p.bytes, 0),
    };
  }
  // Whole 4x4 metering blocks per tile (telescope-meter.wgsl).
  const step = (n - 2 * r) & ~3;
  const bytes = (n / 2 + 1) * n * 8;
  const pinhole: number[][] = [];
  const slots: number[][] = [];
  const entries: TransferEntry[] = [];
  let sum = 0;
  for (let layer = 0; layer <= layers; layer++) {
    pinhole.push(!r && !grid.bypass && direct
      ? kernels.slice(3*layer,3*layer+3).flatMap(k => [k.flux[1]!, k.flux[0]!]) : []);
    slots.push([]);
    if (!r) continue;
    const side = 2 * fullRadius + 2;
    const tables = new Float32Array(3 * side * side);
    const spectra = new Float32Array((3 * bytes) / 4);
    for (let c = 0; c < 3; c++) {
      const kernel = kernels[3 * layer + c]!;
      tables.set(integralImage(split ? unit(kernel) : normalisation[3 * layer + c]!), c * side * side);
      for (const block of kernelBlocks(kernel, width, height, n, !!split))
        spectra.set(block.otf, (c * bytes) / 4);
    }
    const sums = split && width*height < side*side
      ? edgeMasses(tables, fullRadius, width, height) : tables;
    const entry: TransferEntry = {
      sums,
      groups: [{ first: 0, count: 1, packed: spectra }],
      blocks: [{ dx: 0, dy: 0, group: 0 }],
    };
    const index = entries.push(entry) - 1;
    sum += entry.sums.byteLength + entry.groups.reduce((s, g) => s + g.packed.byteLength, 0);
    slots[layer]!.push(index);
  }
  return { split, wing, r, n, wide: false, step, layers, pinhole, slots, entries, bytes: sum + (wing?.transfer.byteLength ?? 0) };
}

/** Buffers to transfer from a worker without copying. */
export function transferBuffers(plan: TransferPlan) {
  const buffers = plan.entries.flatMap(e => [e.sums.buffer, ...e.groups.map(g => g.packed.buffer)]);
  if (plan.wing) buffers.push(plan.wing.transfer.buffer);
  if (plan.pyramidLayers) {
    for (const p of plan.pyramidLayers) buffers.push(...pyramidTransferBuffers(p));
  } else if (plan.pyramid) {
    buffers.push(...pyramidTransferBuffers(plan.pyramid));
  }
  return buffers;
}

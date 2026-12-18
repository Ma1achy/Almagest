import {
  telescopeKernels,
  type Kernel,
  type OpticalGrid,
  integralImage,
  transformSize,
  kernelBlocks,
} from '../observe/psf';

// The CPU half of a telescope plan: kernels, summed-area tables and
// transfer spectra. It holds no GPU objects, so a worker can build it
// while the main thread keeps drawing with the previous plan.
export type TransferEntry = {
  sums: Float32Array<ArrayBuffer>;
  // Wide kernels pack shifted transfers per binding. Narrow kernels carry
  // all three channel spectra in one transfer.
  groups: { first: number; count: number; packed: Float32Array<ArrayBuffer> }[];
  blocks: { dx: number; dy: number; group: number }[];
};

export type TransferPlan = {
  r: number;
  n: number;
  wide: boolean;
  step: number;
  layers: number;
  // Pinhole weights per layer, for the virtual 3x3 path.
  pinhole: number[][];
  // Entry for each layer and band step, or -1 for an empty supplement band.
  slots: number[][];
  entries: TransferEntry[];
  bytes: number;
};

export type TransferLimits = { maxStorageBufferBindingSize?: number; maxBufferSize?: number };

export function buildTransferPlan(grid: OpticalGrid, width: number, height: number,
  limits: TransferLimits, pupils?: Map<string, Float32Array>): TransferPlan {
  const { camera } = grid;
  const layers = grid.supplements?.length ?? 0;
  const kernels = grid.bypass ? [] : telescopeKernels(grid, Math.max(width, height) - 1, pupils);
  // The ideal 3x3 transfer fits in the direct pass on every GPU tier.
  const r = grid.bypass || (camera.virtualCamera && kernels[0]!.radius === 1) ? 0 : kernels[0]!.radius;
  const n = transformSize(r);
  const wide = r > n / 4;
  const step = wide ? n / 2 : n - 2 * r;
  const bytes = (n / 2 + 1) * n * 8;
  const channels = wide ? 1 : 3;
  const pinhole: number[][] = [];
  const slots: number[][] = [];
  const entries: TransferEntry[] = [];
  const cache = new Map<Kernel, number>();
  let total = 0;
  for (let layer = 0; layer <= layers; layer++) {
    pinhole.push(!r && !grid.bypass && camera.virtualCamera
      ? kernels.slice(3*layer,3*layer+3).flatMap(k => [k.flux[1]!, k.flux[0]!]) : []);
    slots.push([]);
    if (!r) continue;
    for (let band = 0; band < 3; band += channels) {
      // A missing mix term has an all-zero LUT and supplements never
      // receive sky or in-scattering.
      if (wide && grid.supplements?.[layer]?.wavelengths[band] === 0) { slots[layer]!.push(-1); continue; }
      const k = kernels[3 * layer + band]!;
      let index = wide ? cache.get(k) : undefined;
      if (index === undefined) {
        let entry: TransferEntry;
        if (wide) {
          // Pack as many shifted transfers per binding as the device allows.
          const per = Math.max(1, Math.floor(Math.min(limits.maxStorageBufferBindingSize ?? Infinity,
            limits.maxBufferSize ?? Infinity) / bytes));
          const otfs = [...kernelBlocks(k, width, height, n)];
          entry = { sums: Float32Array.from(integralImage(k)), groups: [], blocks: [] };
          for (let first = 0; first < otfs.length; first += per) {
            const part = otfs.slice(first, first + per);
            const packed = new Float32Array((part.length * bytes) / 4);
            part.forEach(({ otf }, i) => packed.set(otf, (i * bytes) / 4));
            const group = entry.groups.length;
            entry.groups.push({ first, count: part.length, packed });
            for (const { cx, cy } of part) entry.blocks.push({ dx: cx / step, dy: cy / step, group });
          }
        } else {
          const side = 2 * r + 2;
          const tables = new Float32Array(3 * side * side);
          const spectra = new Float32Array((3 * bytes) / 4);
          for (let c = 0; c < 3; c++) {
            const kernel = kernels[3 * layer + c]!;
            tables.set(integralImage(kernel), c * side * side);
            for (const block of kernelBlocks(kernel, width, height, n))
              spectra.set(block.otf, (c * bytes) / 4);
          }
          entry = { sums: tables, groups: [{ first: 0, count: 1, packed: spectra }], blocks: [{ dx: 0, dy: 0, group: 0 }] };
        }
        index = entries.push(entry) - 1;
        total += entry.sums.byteLength + entry.groups.reduce((s, g) => s + g.packed.byteLength, 0);
        if (wide) cache.set(k, index);
      }
      slots[layer]!.push(index);
    }
  }
  return { r, n, wide, step, layers, pinhole, slots, entries, bytes: total };
}

/** Buffers to transfer from a worker without copying. */
export function transferBuffers(plan: TransferPlan) {
  return plan.entries.flatMap(e => [e.sums.buffer, ...e.groups.map(g => g.packed.buffer)]);
}

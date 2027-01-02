import { attemptAsync, failed, type Result } from '../../../../core/result';
import { computePipeline } from '../../gpu/pipelines.gpu';
import { MAX_PIXELS_PER_DISPATCH, WORKGROUP_2D } from '../work-bounds';
import law from './scan.wgsl?raw';

// source: OURS, a solid that lets so much of the light behind it through is not to be seen
export const CLEAR = 0.98;
// source: OURS, air, cloud and water all send light of their own where the sun lights the solid under them, so less than this share of what it sends is a pixel without light
export const BLACK = 1e-3;
// source: ESTIMATE, the middle of a star's disc is less than twice as bright as the whole of it
export const OVER = 2;
export const scanCode = `const CLEAR = ${CLEAR};
const OVER = ${OVER}.0;
const BLACK = ${BLACK};
${law}`;

export const SCANNED = ['light that is no number', 'solids that are no number', 'solids', 'solids known to depth but not to be seen', 'solids that send no light', 'things', 'water', 'water that no ray has met', 'solids in light shown black', 'light brighter than the star'] as const;
export type Scanned = Readonly<Record<typeof SCANNED[number], { readonly pixels: number; readonly at?: readonly [number, number] }>>;
type ScanFault = { readonly kind: 'scan'; readonly message: string };

export function scannedOf(words: ArrayLike<number>, width: number): Scanned {
  return Object.fromEntries(SCANNED.map((name, kind) => {
    const pixels = words[2 * kind]!, last = words[2 * kind + 1]! - 1;
    return [name, { pixels, ...last >= 0 && { at: [last % width, Math.floor(last / width)] as const } }];
  })) as Scanned;
}

export async function scanLight(device: GPUDevice, hits: GPUBuffer, light: GPUBuffer, width: number, height: number, laid: boolean, brightestWm2Sr = 0): Promise<Result<Scanned, ScanFault>> {
  const label = 'Scan of the light', kept: GPUBuffer[] = [];
  const pipe = await computePipeline(device, label, { label, layout: 'auto', compute: { module: device.createShaderModule({ label, code: scanCode }), entryPoint: 'scanPixels' } });
  if (!pipe.ok) return failed({ kind: 'scan', message: pipe.error.message });
  const make = (size: number, usage: GPUBufferUsageFlags) => { const buffer = device.createBuffer({ label, size, usage }); kept.push(buffer); return buffer; };
  const read = await attemptAsync(async () => {
    const { STORAGE, UNIFORM, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage, bytes = 8 * SCANNED.length;
    const found = make(bytes, STORAGE | COPY_SRC), back = make(bytes, COPY_DST | MAP_READ);
    const rows = WORKGROUP_2D * Math.max(1, Math.floor(MAX_PIXELS_PER_DISPATCH / width / WORKGROUP_2D)), encoder = device.createCommandEncoder({ label });
    for (let rowStart = 0; rowStart < height; rowStart += rows) {
      const rowCount = Math.min(rows, height - rowStart), slice = make(32, UNIFORM | COPY_DST), pass = encoder.beginComputePass({ label });
      device.queue.writeBuffer(slice, 0, Uint32Array.of(width, rowStart, rowCount, Number(laid)));
      device.queue.writeBuffer(slice, 16, Float32Array.of(brightestWm2Sr));
      pass.setPipeline(pipe.value);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.value.getBindGroupLayout(0), entries: [hits, light, found, slice].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
      pass.dispatchWorkgroups(Math.ceil(width / WORKGROUP_2D), Math.ceil(rowCount / WORKGROUP_2D));
      pass.end();
    }
    encoder.copyBufferToBuffer(found, 0, back, 0, bytes);
    device.queue.submit([encoder.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    return scannedOf(new Uint32Array(back.getMappedRange()), width);
  }, cause => ({ kind: 'scan', message: 'The light could not be scanned. ' + String(cause) } as const));
  for (const buffer of kept) buffer.destroy();
  return read;
}

import lattice from '../../../../core/random/lattice.wgsl?raw';
import { attempt, failed, succeeded } from '../../../../core/result';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import { flat } from '../../debug-picture/code';
import { waterRows } from '../../debug-picture/scene';
import { computePipeline, type Compiled } from '../../gpu/pipelines.gpu';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import type { SurfaceHitEncodeStep } from '../../picture/screen.gpu';
import { planRowDispatches, UNIFORM_ALIGN_BYTES, WORKGROUP_2D } from '../../picture/work-bounds';
import froth from '../foam/froth.wgsl?raw';
import lace from '../foam/lace.wgsl?raw';
import store from '../foam/store.wgsl?raw';
import { foundWords, LACE_KEY, placesKey, seaWords, shoreWords, wavesKey } from '../part';
import corner from './corner.wgsl?raw';
import arc from './arc.wgsl?raw';
import levelUp from './level-up.wgsl?raw';
import { WATER_FOUND_ROWS } from './found';
import find from './find.wgsl?raw';
import found from './found.wgsl?raw';
import sheets from './tiles/sheets.wgsl?raw';
import { WaveSheets } from './tiles/sheets.gpu';
import waves from './waves.wgsl?raw';
import noise from './shore/noise.wgsl?raw';
import map from './shore/map.wgsl?raw';
import surf from './shore/surf.wgsl?raw';
import near from './shore/near.wgsl?raw';

const LABEL = 'Water surface';
// source: ESTIMATE, a wet pixel took 6 us on an M3 for 1,900 loads of rows; it needs 450 samples of a texture here, and in the surf 930 loads, 300 samples and 1,800 looks of noise: at 4 us a pixel a pass is 16 ms there, and under 100 on a chip six times slower
const PIXELS_PER_PASS = 4_096;
const FIND_BYTES = 44;
const fault = (cause: unknown): AnswerFault => ({ kind: 'outside-law', law: 'waters', says: String(cause) });

export const findCode = (tiles = sheets) => [flat, waterRows.wgsl(), seaWords('1'), foundWords, shoreWords, resolveWgslModule('engine/render/waters/surface/find.wgsl', {
  'core/random/lattice.wgsl': lattice,
  'engine/render/waters/foam/froth.wgsl': froth,
  'engine/render/waters/foam/store.wgsl': store,
  'engine/render/waters/foam/lace.wgsl': lace,
  'engine/render/waters/surface/waves.wgsl': waves,
  'engine/render/waters/surface/tiles/sheets.wgsl': tiles,
  'engine/render/waters/surface/corner.wgsl': corner,
  'engine/render/waters/surface/arc.wgsl': arc,
  'engine/render/waters/surface/level-up.wgsl': levelUp,
  'engine/render/waters/surface/found.wgsl': found,
  'engine/render/waters/surface/shore/noise.wgsl': noise,
  'engine/render/waters/surface/shore/map.wgsl': map,
  'engine/render/waters/surface/shore/surf.wgsl': surf,
  'engine/render/waters/surface/shore/near.wgsl': near,
  'engine/render/waters/surface/find.wgsl': find,
})].join('\n');

interface Strip { readonly width: number; readonly rowStart: number; readonly rowCount: number; readonly frame: number; readonly view: number; readonly triangles: number; readonly laced: boolean }
export const findWords = ({ width, rowStart, rowCount, frame, view, triangles, laced }: Strip, first: (key: string) => number) => [width, rowStart, rowCount, frame,
  first('waters/corners'), first('waters/modes'), first(wavesKey(frame)), laced ? 1 + first(LACE_KEY) : 0, first(placesKey(frame)), triangles, view];

export interface StandingWaters { readonly waters: readonly { readonly frame: number; readonly revision: number }[]; readonly laced: boolean }
export interface FindAsk extends Omit<StandingWaters, 'waters'> { readonly waters: readonly (StandingWaters['waters'][number] & { readonly view: number })[]; readonly views: GPUBuffer; readonly triangles: number }

export class WaterFinder {
  private uniform?: GPUBuffer;
  private last?: { readonly volumes: GPUBuffer; readonly places: number; readonly width: number };
  constructor(private readonly device: GPUDevice, private readonly pipeline: Compiled<GPUComputePipeline>, private readonly sheets: WaveSheets) {}

  static async open(device: GPUDevice) {
    const module = attempt(() => device.createShaderModule({ label: LABEL, code: findCode() }),
      cause => ({ kind: 'pipeline', label: LABEL, cause, message: 'Could not load the shader of the water surface' } as const));
    return new WaterFinder(device, module.ok ? await computePipeline(device, LABEL, {
      label: LABEL, layout: 'auto', compute: { module: module.value, entryPoint: 'findWater' },
    }) : module, await WaveSheets.open(device));
  }

  get bytes() { return (this.uniform?.size ?? 0) + this.sheets.bytes; }

  encode({ encoder, target: { width, height, buffer: hits }, volumes }: SurfaceHitEncodeStep, { views, waters, triangles, laced }: FindAsk): Answer<void> {
    const { device, pipeline, sheets } = this;
    if (!pipeline.ok) return failed(fault(pipeline.error.message));
    if (!sheets.pipeline.ok) return failed(fault(sheets.pipeline.error.message));
    if (!volumes) return failed({ kind: 'part-not-in-yet', what: 'The volumes of the picture' });
    this.last = waters[0] && { volumes: volumes.buffer, places: volumes.first(placesKey(waters[0].frame)), width };
    const laying = sheets.pipeline.value, finding = pipeline.value, sent = attempt(() => {
      const strips = planRowDispatches(width, height, PIXELS_PER_PASS), stride = Math.max(UNIFORM_ALIGN_BYTES, device.limits.minUniformBufferOffsetAlignment);
      const words = new Uint32Array(strips.length * waters.length * stride / 4);
      waters.forEach(({ frame, view }, f) => strips.forEach(({ rowStart, rowCount }, s) => {
        const at = (f * strips.length + s) * stride / 4;
        words.set(findWords({ width, rowStart, rowCount, frame, view, triangles, laced }, key => volumes.first(key)), at);
      }));
      if (!this.uniform || this.uniform.size < words.byteLength) {
        this.uniform?.destroy();
        this.uniform = device.createBuffer({ label: LABEL, size: words.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      }
      device.queue.writeBuffer(this.uniform, 0, words);
      sheets.keep(waters.map(({ frame }) => wavesKey(frame)));
      waters.forEach(({ frame, revision }, f) => {
        const waves = sheets.view(encoder, laying, volumes, wavesKey(frame), revision);
        strips.forEach(({ rowCount }, s) => {
          const pass = encoder.beginComputePass({ label: LABEL });
          pass.setPipeline(finding);
          pass.setBindGroup(0, device.createBindGroup({ layout: finding.getBindGroupLayout(0), entries: [
            { binding: 0, resource: { buffer: views } }, { binding: 4, resource: { buffer: this.uniform!, offset: (f * strips.length + s) * stride, size: FIND_BYTES } },
            { binding: 5, resource: { buffer: hits } }, { binding: 6, resource: { buffer: volumes.buffer } }, { binding: 7, resource: waves }, { binding: 8, resource: sheets.sampler },
          ] }));
          pass.dispatchWorkgroups(Math.ceil(width / WORKGROUP_2D), Math.ceil(rowCount / WORKGROUP_2D));
          pass.end();
        });
      });
    }, fault);
    return sent.ok ? succeeded(undefined) : sent;
  }

  // source: OURS, what the search itself wrote for a pixel, read back from the chip
  async read([x, y]: readonly [number, number]) {
    const { last, device } = this;
    if (!last) return undefined;
    const take = async (row: number, rows: number) => {
      const back = device.createBuffer({ label: LABEL + ', read', size: 16 * rows, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), encoder = device.createCommandEncoder({ label: LABEL + ', read' });
      encoder.copyBufferToBuffer(last.volumes, 16 * row, back, 0, 16 * rows);
      device.queue.submit([encoder.finish()]);
      await back.mapAsync(GPUMapMode.READ);
      const floats = [...new Float32Array(back.getMappedRange())];
      back.destroy();
      return floats;
    };
    const [first] = await take(last.places, 1);
    return { places: last.places, first, rows: await take(first! + WATER_FOUND_ROWS * (y * last.width + x), WATER_FOUND_ROWS) };
  }

  destroy() { this.uniform?.destroy(); this.uniform = undefined; this.sheets.destroy(); }
}

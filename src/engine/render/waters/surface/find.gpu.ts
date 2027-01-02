import lattice from '../../../../core/random/lattice.wgsl?raw';
import { attempt, failed, succeeded } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import { flat } from '../../debug-picture/code';
import { waterRows } from '../../debug-picture/scene';
import { computePipeline, type Compiled } from '../../gpu/pipelines.gpu';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import type { SurfaceHitEncodeStep } from '../../picture/screen.gpu';
import type { UnitInterval } from '../../../../core/units';
import { floatBits } from '../../volume/tree';
import { UNIFORM_ALIGN_BYTES, WORKGROUP_2D } from '../../picture/work-bounds';
import type { Strip } from '../../things/hits/strips';
import { around, LOOKS_PER_PASS, stretchIn, waterPasses, type Wet } from './pieces';
import { TurnCounts } from './turns.gpu';
import froth from '../foam/froth.wgsl?raw';
import lace from '../foam/lace.wgsl?raw';
import store from '../foam/store.wgsl?raw';
import { foundWords, LACE_KEY, placesKey, seaWords, shoreWords, wavesKey } from '../part';
import corner from './corner.wgsl?raw';
import cornerRow from './corner-row.wgsl?raw';
import arc from './arc.wgsl?raw';
import levelUp from './level-up.wgsl?raw';
import { WATER_FOUND_ROWS } from './found';
import even from './even.wgsl?raw';
import find from './find.wgsl?raw';
import found from './found.wgsl?raw';
import search from './search.wgsl?raw';
import stood from './stood.wgsl?raw';
import asks from './turns.wgsl?raw';
import rows from './tiles/rows.wgsl?raw';
import sheets from './tiles/sheets.wgsl?raw';
import { WaveSheets } from './tiles/sheets.gpu';
import waves from './waves.wgsl?raw';
import noise from './shore/noise.wgsl?raw';
import map from './shore/map.wgsl?raw';
import known from './shore/known.wgsl?raw';
import surf from './shore/surf.wgsl?raw';
import near from './shore/near.wgsl?raw';
import grain from './shore/grain.wgsl?raw';
import look from './shore/look.wgsl?raw';
import net from './shore/net.wgsl?raw';
import { GRAIN_CELLS, GRAIN_TEXELS } from '../../../../makers/land/waters/shore/grain';
import { NET_LEVELS, NET_M, NET_TEXELS } from '../../../../makers/land/waters/shore/net';
import { grainIn, netIn, netSide, SURF_TILE_BYTES } from '../../../../makers/land/waters/shore/surf-tiles';

const LABEL = 'Water surface';
const FIND_BYTES = 68;
const fault = (cause: unknown): AnswerFault => ({ kind: 'outside-law', law: 'waters', says: String(cause) });

const constants = `const GRAIN_CELLS = ${GRAIN_CELLS}.0;\nconst GRAIN_TEXELS = ${GRAIN_TEXELS}.0;\nconst NET_M = ${NET_M}.0;\nconst NET_TEXELS = ${NET_TEXELS}.0;`;
const shoreParts = (grains: string, nets: string) => ({
  'engine/render/waters/surface/shore/noise.wgsl': noise,
  'engine/render/waters/surface/shore/grain.wgsl': grains,
  'engine/render/waters/surface/shore/look.wgsl': look,
  'engine/render/waters/surface/shore/net.wgsl': nets,
  'engine/render/waters/surface/shore/map.wgsl': map,
  'engine/render/waters/surface/shore/known.wgsl': known,
  'engine/render/waters/surface/shore/surf.wgsl': surf,
  'engine/render/waters/surface/shore/near.wgsl': near,
});

export const findCode = (tiles = sheets, grains = grain, nets = net, turns = asks) => [constants, `const LOOKS_PER_PASS = ${LOOKS_PER_PASS}u;`, flat, waterRows.wgsl(), seaWords('1'), foundWords, shoreWords, resolveWgslModule('engine/render/waters/surface/find.wgsl', {
  'core/random/lattice.wgsl': lattice,
  'engine/render/waters/foam/froth.wgsl': froth,
  'engine/render/waters/foam/store.wgsl': store,
  'engine/render/waters/foam/lace.wgsl': lace,
  'engine/render/waters/surface/waves.wgsl': waves,
  'engine/render/waters/surface/tiles/sheets.wgsl': tiles,
  'engine/render/waters/surface/corner.wgsl': corner,
  'engine/render/waters/surface/corner-row.wgsl': cornerRow,
  'engine/render/waters/surface/arc.wgsl': arc,
  'engine/render/waters/surface/level-up.wgsl': levelUp,
  'engine/render/waters/surface/found.wgsl': found,
  'engine/render/waters/surface/search.wgsl': search,
  'engine/render/waters/surface/turns.wgsl': turns,
  'engine/render/waters/surface/stood.wgsl': stood,
  ...shoreParts(grains, nets),
  'engine/render/waters/surface/find.wgsl': find,
})].join('\n');

export const evenCode = (grains = grain, nets = net) => [constants, flat, waterRows.wgsl(), seaWords('1'), foundWords, shoreWords, resolveWgslModule('engine/render/waters/surface/even.wgsl', {
  'engine/render/waters/surface/waves.wgsl': waves,
  'engine/render/waters/surface/tiles/rows.wgsl': rows,
  'core/random/lattice.wgsl': lattice,
  'engine/render/waters/foam/froth.wgsl': froth,
  ...shoreParts(grains, nets),
  'engine/render/waters/surface/level-up.wgsl': levelUp,
  'engine/render/waters/surface/corner.wgsl': corner,
  'engine/render/waters/surface/corner-row.wgsl': cornerRow,
  'engine/render/waters/surface/arc.wgsl': arc,
  'engine/render/waters/surface/found.wgsl': found,
  'engine/render/waters/surface/search.wgsl': search,
  'engine/render/waters/surface/even.wgsl': even,
})].join('\n');

// source: OURS, the bindings of both searches; only the one for the surf has the last six
function layout(whole: boolean): GPUBindGroupLayoutEntry[] {
  const visibility = GPUShaderStage.COMPUTE, rows = { visibility, buffer: { type: 'read-only-storage' } } as const, store = { visibility, buffer: { type: 'storage' } } as const;
  return [{ binding: 0, ...rows }, { binding: 4, visibility, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: FIND_BYTES } }, { binding: 5, ...rows }, { binding: 6, ...store },
    ...whole ? [{ binding: 7, visibility, texture: { viewDimension: '2d-array' } }, { binding: 8, visibility, sampler: {} }, { binding: 9, visibility, texture: { viewDimension: '3d' } },
      { binding: 10, visibility, sampler: {} }, { binding: 11, visibility, texture: {} }, { binding: 12, ...store }] as const : []];
}

async function program(device: GPUDevice, label: string, code: () => string, entryPoint: string, whole: boolean): Promise<Compiled<GPUComputePipeline>> {
  const bindGroupLayout = device.createBindGroupLayout({ label, entries: layout(whole) }), module = attempt(() => device.createShaderModule({ label, code: code() }),
    cause => ({ kind: 'pipeline', label, cause, message: 'Could not load the shader of the water surface' } as const));
  return module.ok ? computePipeline(device, label, { label, layout: device.createPipelineLayout({ label, bindGroupLayouts: [bindGroupLayout] }), compute: { module: module.value, entryPoint } }) : module;
}

interface Found extends Strip { readonly width: number; readonly frame: number; readonly view: number; readonly triangles: number; readonly laced: boolean; readonly rise: UnitInterval; readonly stretch: number; readonly claims: number; readonly calls: number }
export const findWords = ({ width, rowStart, rowCount, left, wide, frame, view, triangles, laced, rise, stretch, claims, calls }: Found, first: (key: string) => number) => [width, rowStart, rowCount, frame,
  first('waters/corners'), first('waters/modes'), first(wavesKey(frame)), laced ? 1 + first(LACE_KEY) : 0, first(placesKey(frame)), triangles, view, floatBits(rise), left, wide, stretch, claims, calls];

export interface StandingWaters { readonly waters: readonly { readonly frame: number; readonly revision: number; readonly isSearched: boolean; readonly shored: boolean }[]; readonly laced: boolean }
export interface FindAsk extends Omit<StandingWaters, 'waters'> { readonly waters: readonly (Omit<StandingWaters['waters'][number], 'isSearched'> & { readonly view: number })[]; readonly views: GPUBuffer; readonly triangles: number; readonly rise: UnitInterval; readonly wetOf: (frame: number) => Wet }

export class WaterFinder {
  private uniform?: GPUBuffer;
  private readonly grains: { readonly view: GPUTextureView; readonly texture: GPUTexture; readonly sampler: GPUSampler };
  private readonly nets: GPUTexture;
  private filled = false;
  passes = 0;
  private readonly turns: TurnCounts;
  private last?: { readonly volumes: GPUBuffer; readonly places: number; readonly width: number };
  private pipeline?: Compiled<GPUComputePipeline>;
  private asked = false;
  constructor(private readonly device: GPUDevice, private readonly even: Compiled<GPUComputePipeline>, private readonly sheets: WaveSheets) {
    this.turns = new TurnCounts(device);
    const size = [GRAIN_TEXELS, GRAIN_TEXELS, GRAIN_TEXELS], repeat = 'repeat';
    const texture = device.createTexture({ label: LABEL + ', grain', dimension: '3d', format: 'rgba8snorm', size, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.grains = { texture, view: texture.createView(), sampler: device.createSampler({ addressModeU: repeat, addressModeV: repeat, addressModeW: repeat, magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }) };
    this.nets = device.createTexture({ label: LABEL + ', net', format: 'r8unorm', size: [NET_TEXELS, NET_TEXELS], mipLevelCount: NET_LEVELS, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  }

  // source: OURS, the tiles come from a hand with the first scene that holds a shore, and never change
  fill(tiles: Float32Array) {
    if (this.filled) return;
    this.filled = true;
    const { queue } = this.device, whole = tiles as Float32Array<ArrayBuffer>, side = GRAIN_TEXELS;
    queue.writeTexture({ texture: this.grains.texture }, grainIn(whole), { bytesPerRow: 4 * side, rowsPerImage: side }, [side, side, side]);
    for (let mipLevel = 0; mipLevel < NET_LEVELS; mipLevel++) queue.writeTexture({ texture: this.nets, mipLevel }, netIn(whole, mipLevel), { bytesPerRow: netSide(mipLevel) }, [netSide(mipLevel), netSide(mipLevel)]);
  }

  // source: OURS, a search that could not be made is told by the maker of programs, and the even sea goes on standing
  get finds() { return !!this.pipeline?.ok; }
  get coming() { return this.asked && !this.pipeline; }
  ask(): void {
    if (this.asked) return;
    this.asked = true;
    heard(program(this.device, LABEL, findCode, 'findWater', true).then(made => { this.pipeline = made; }), 'The search for the surface of the water could not be made');
  }

  static async open(device: GPUDevice) {
    return new WaterFinder(device, await program(device, LABEL + ', even', evenCode, 'evenWater', false), await WaveSheets.open(device));
  }

  forget(): void { this.last = undefined; }

  get bytes() { return (this.uniform?.size ?? 0) + this.sheets.bytes + this.turns.bytes + SURF_TILE_BYTES; }

  encode({ encoder, target: { width, height, buffer: hits }, volumes }: SurfaceHitEncodeStep, { views, waters, triangles, laced, rise, wetOf }: FindAsk): Answer<void> {
    const { device, sheets } = this, whole = this.finds, pipeline = whole ? this.pipeline! : this.even;
    if (!pipeline.ok) return failed(fault(pipeline.error.message));
    if (!sheets.pipeline.ok) return failed(fault(sheets.pipeline.error.message));
    if (!volumes) return failed({ kind: 'part-not-in-yet', what: 'The volumes of the picture' });
    if (!waters.length) { this.last = undefined; this.passes = 0; return succeeded(undefined); }
    this.last = { volumes: volumes.buffer, places: volumes.first(placesKey(waters[0]!.frame)), width };
    const laying = sheets.pipeline.value, finding = pipeline.value, sent = attempt(() => {
      const stride = Math.max(UNIFORM_ALIGN_BYTES, device.limits.minUniformBufferOffsetAlignment), wets = waters.map(({ frame }) => wetOf(frame)), all = wets.map(wet => waterPasses(wet, width, height));
      const arounds = all.map((passes, f) => whole && waters[f]!.shored && passes.length ? around(passes.flat()) : undefined), { plan, counts } = this.turns.begin(all.map((passes, f) => ({ frame: waters[f]!.frame, firsts: passes.length, over: arounds[f] }))), pieces = all.flat(2).length + plan.waters.reduce((sum, { turns }) => sum + turns.reduce((many, { claims }) => many + claims.length, 0), 0);
      this.passes = all.flat().length;
      sheets.keep(waters.map(({ frame }) => wavesKey(frame)));
      if (!pieces) return;
      const words = new Uint32Array(pieces * stride / 4);
      let at = 0;
      waters.forEach(({ frame, view }, f) => {
        const put = (strip: Strip, turn: Pick<Found, 'stretch' | 'claims' | 'calls'>) => { words.set(findWords({ ...strip, ...turn, width, frame, view, triangles, laced, rise }, key => volumes.first(key)), stride / 4 * at++); };
        const { calls, turns } = plan.waters[f]!, over = arounds[f];
        for (const piece of all[f]!.flat()) put(piece, { stretch: stretchIn(wets[f]!, piece), claims: 0, calls });
        if (over) for (const turn of turns) for (const claims of turn.claims) put(over, { stretch: 0, claims, calls: turn.calls });
      });
      if (!this.uniform || this.uniform.size < words.byteLength) {
        this.uniform?.destroy();
        this.uniform = device.createBuffer({ label: LABEL, size: words.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      }
      device.queue.writeBuffer(this.uniform, 0, words);
      at = 0;
      waters.forEach(({ frame, revision }, f) => {
        if (!all[f]!.length) return;
        const waves = sheets.view(encoder, laying, volumes, wavesKey(frame), revision);
        const bound = device.createBindGroup({ layout: finding.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: views } }, { binding: 4, resource: { buffer: this.uniform!, size: FIND_BYTES } },
          { binding: 5, resource: { buffer: hits } }, { binding: 6, resource: { buffer: volumes.buffer } }, ...whole ? [{ binding: 7, resource: waves }, { binding: 8, resource: sheets.sampler },
          { binding: 9, resource: this.grains.view }, { binding: 10, resource: this.grains.sampler }, { binding: 11, resource: this.nets.createView() }, { binding: 12, resource: { buffer: counts } }] : [],
        ] });
        for (const together of all[f]!) {
          const pass = encoder.beginComputePass({ label: LABEL });
          pass.setPipeline(finding);
          for (const { rowCount, wide } of together) {
            pass.setBindGroup(0, bound, [stride * at++]);
            pass.dispatchWorkgroups(Math.ceil(wide / WORKGROUP_2D), Math.ceil(rowCount / WORKGROUP_2D));
          }
          pass.end();
        }
        for (const turn of plan.waters[f]!.turns) {
          const called = this.turns.call(encoder, turn.call);
          for (const _ of turn.claims) {
            const pass = encoder.beginComputePass({ label: LABEL + ', later' });
            pass.setPipeline(finding);
            pass.setBindGroup(0, bound, [stride * at++]);
            pass.dispatchWorkgroupsIndirect(called, 4 * turn.call);
            pass.end();
          }
        }
      });
      if (arounds.some(Boolean)) this.turns.end(encoder, plan);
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
    if (this.last !== last) return undefined;
    return { places: last.places, first, rows: await take(first! + WATER_FOUND_ROWS * (y * last.width + x), WATER_FOUND_ROWS) };
  }

  destroy() { this.forget(); this.uniform?.destroy(); this.uniform = undefined; this.grains.texture.destroy(); this.nets.destroy(); this.sheets.destroy(); this.turns.destroy(); }
}

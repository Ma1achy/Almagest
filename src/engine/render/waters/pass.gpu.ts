import { ThingHits } from '../things/hits/pass.gpu';
import type { LightScene } from '../picture/contract';
import type { SurfaceHitEncodeStep } from '../picture/screen.gpu';
import { LitCorners } from './lit-corners.gpu';
import { LACE_KEY, seaWords, waterPart, waterVolumes, wavesKey } from './part';
import { WaterFinder, type StandingWaters } from './surface/find.gpu';
import tileRows from './surface/tiles/rows.wgsl?raw';
import type { Answer } from '../../../universe/address/faces';
import froth from './foam/froth.wgsl?raw';
import harmonic from '../clear/harmonic.wgsl?raw';
import glitter from '../clear/glitter.wgsl?raw';
import attenuation from '../clear/attenuation.wgsl?raw';
import { attempt, failed, succeeded, type Result } from '../../../core/result';
import srgb from '../shaders/srgb.wgsl?raw';
import { flat } from '../debug-picture/code';
import fresnel from '../../../core/physics/light/fresnel.wgsl?raw';
import beckmann from '../../../core/physics/light/within/beckmann.wgsl?raw';
import erf from '../../../core/math/integration/erf.wgsl?raw';
import surfaceWgsl from './surface/shade.wgsl?raw';
import waves from './surface/waves.wgsl?raw';
import arc from './surface/arc.wgsl?raw';
import lattice from '../../../core/random/lattice.wgsl?raw';
import pass from './pass.wgsl?raw';
import type { FlatFrame, Host } from '../frame/hosts';
import type { Lease } from '../gpu/lease.gpu';
import { renderPipeline, type PipelineFault } from '../gpu/pipelines.gpu';
import { NEAR_M } from '../debug-picture/view';
import { uploadRows, type FlatRows } from '../debug-picture/rows/upload.gpu';
import { resolveWgslModule } from '../gpu/wgsl-modules';

const SOURCES = {
  'core/random/lattice.wgsl': lattice,
  'engine/render/waters/foam/froth.wgsl': froth,
  'engine/render/clear/harmonic.wgsl': harmonic,
  'engine/render/clear/glitter.wgsl': glitter,
  'engine/render/clear/attenuation.wgsl': attenuation,
  'core/math/integration/erf.wgsl': erf,
  'core/physics/light/within/beckmann.wgsl': beckmann,
  'core/physics/light/fresnel.wgsl': fresnel,
  'engine/render/waters/surface/shade.wgsl': surfaceWgsl,
  'engine/render/waters/pass.wgsl': pass,
  'engine/render/waters/surface/waves.wgsl': waves,
  'engine/render/waters/surface/arc.wgsl': arc,
  'engine/render/waters/surface/tiles/rows.wgsl': tileRows,
};

export const waterCode = () => [flat, srgb, seaWords('1'), resolveWgslModule('engine/render/waters/pass.wgsl', SOURCES)].join('\n');

const deviceFault = (cause: unknown) => ({ kind: 'water-device', cause } as const);
type Ready = Result<GPURenderPipeline, PipelineFault>;

async function prepareWater(device: GPUDevice, crossing = false): Promise<Ready> {
  const made = attempt(() => ({ module: device.createShaderModule({ label: 'Water', code: waterCode() }),
    format: navigator.gpu.getPreferredCanvasFormat() }), cause => ({ kind: 'pipeline', label: 'Water', message: 'Could not open water shader', cause } as const));
  if (!made.ok) return made;
  const { module, format } = made.value;
  return renderPipeline(device, 'Water', {
    label: 'Water', layout: 'auto', primitive: { topology: 'triangle-list' },
    vertex: { module, entryPoint: crossing ? 'crossingVertex' : 'waterVertex', constants: { nearM: NEAR_M } },
    fragment: crossing ? { module, entryPoint: 'crossingHit', targets: [{ format: 'rgba32uint' }, { format: 'rgba32uint' }] } : { module, entryPoint: 'waterPixel', targets: [{ format,
      blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' },
  });
}

export async function openWaterPass(lease: Lease): Promise<Host<FlatFrame>> {
  return new WaterHost(lease.device, await prepareWater(lease.device), await prepareWater(lease.device, true), await ThingHits.open(lease.device), await WaterFinder.open(lease.device));
}

class WaterHost implements Host<FlatFrame> {
  readonly name = 'water';
  readonly reusable = true;
  readonly chipMs = null;
  private rows?: GPUBuffer;
  private readonly lit: LitCorners;
  private modes?: GPUBuffer;
  private tiles?: { buffer: GPUBuffer; key: string; revision: number };
  private exposure?: GPUBuffer;
  private readonly word = new Float32Array(4);
  drawnRows = 0;
  laidRows = 0;
  waiting = false;
  private readonly told = { corners: { of: '', revision: 0 }, modes: { of: '', revision: 0 }, given: 0 };
  private given?: StandingWaters;
  private standing: StandingWaters = { waters: [], laced: false };
  constructor(private readonly device: GPUDevice, private readonly ready: Ready,
    private readonly crossing: Ready, private readonly hits: ThingHits, private readonly finder: WaterFinder) { this.lit = new LitCorners(device); }

  volumeShaderParts() { return [waterPart]; }

  giveLight({ scene, points }: FlatFrame, picture: LightScene) {
    this.lit.give(scene.water);
    this.given = { laced: !!scene.volumes.get(LACE_KEY), waters: scene.spaces.flatMap((_, frame) => {
      const tiles = scene.volumes.get(wavesKey(frame));
      return tiles ? [{ frame, revision: tiles.revision }] : [];
    }) };
    const { corners, modes } = this.told;
    for (const [told, { version, count }] of [[corners, scene.water], [modes, scene.waves]] as const) {
      const now = version + '/' + count;
      if (told.of === now) continue;
      told.of = now;
      told.revision++;
    }
    return waterVolumes(scene, picture, { corners: corners.revision, modes: modes.revision, given: ++this.told.given }, points?.view);
  }

  lightStands() {
    this.lit.stand();
    this.standing = this.given ?? this.standing;
  }

  encodeSurfaceHits({ views, points }: FlatFrame, step: SurfaceHitEncodeStep, preserve = false): Answer<void> {
    if (!this.crossing.ok) return failed({ kind: 'outside-law', law: 'waters', says: this.crossing.error.message });
    if (!views || !points) return failed({ kind: 'part-not-in-yet', what: 'Water camera' });
    const pipeline = this.crossing.value, corners = this.lit.buffer();
    if (!corners.ok) return corners;
    const looks = step.target.kind === 'look';
    if (!looks) this.laidRows = 0;
    if (!corners.value) return succeeded(undefined);
    const { buffer, count } = corners.value;
    // source: OURS, water that is marked and not found would be read from an old picture, so none is marked until its volumes stand
    if (!looks) this.waiting = !step.volumes;
    if (!looks && !step.volumes) return succeeded(undefined);
    const marked = this.hits.encode(step, preserve, points.light.bands, pass => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: views } }, { binding: 7, resource: { buffer } },
      ] }));
      pass.draw(count);
      return count;
    });
    if (!marked.ok || looks) return marked;
    this.laidRows = count / 3;
    return this.finder.encode(step, { views, triangles: count / 3, ...this.standing });
  }

  get needs() { return this.ready.ok ? ['scene', 'surface', 'views', 'pass'] as const : []; }
  get bytes() { return this.hits.bytes + this.lit.bytes + this.finder.bytes + (this.rows?.size ?? 0) + (this.modes?.size ?? 0) + (this.tiles?.buffer.size ?? 0) + (this.exposure?.size ?? 0); }

  private tell(frame: FlatFrame, text: string) {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(text)) faults.push(text);
    return false;
  }

  prepare(frame: FlatFrame) {
    this.drawnRows = 0;
    const { water, waves, volumes, spaces } = frame.scene;
    if (!water.count) return false;
    // source: OURS, the view of the bare engine shows the waves of one water at a time, the first that is drawn
    const tiles = spaces.map((_, space) => volumes.get(wavesKey(space))).find(block => block);
    if (!tiles) return false;
    if (!this.ready.ok) return this.tell(frame, 'Water ' + this.ready.error.message);
    const { device } = this;
    if (Math.max(water.bytes, waves.bytes) > Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize))
      return this.tell(frame, 'Water draw fewer corners than ' + water.count + ' on this device');
    const sent = attempt(() => {
      const upload = (buffer: GPUBuffer | undefined, rows: FlatRows, label: string) => {
        const fresh = !buffer || rows.bytes > buffer.size;
        if (fresh) {
          buffer?.destroy();
          buffer = device.createBuffer({ label, size: rows.bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        }
        uploadRows(rows, device.queue, buffer!, fresh);
        return buffer!;
      };
      this.rows = upload(this.rows, water, 'Water corners');
      this.modes = upload(this.modes, waves, 'Water waves');
      if (this.tiles?.key !== tiles.key || this.tiles.revision !== tiles.revision) {
        if (!this.tiles || this.tiles.buffer.size !== tiles.data.byteLength) {
          this.tiles?.buffer.destroy();
          this.tiles = { buffer: device.createBuffer({ label: 'Sea wave tiles', size: tiles.data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }), key: '', revision: 0 };
        }
        device.queue.writeBuffer(this.tiles.buffer, 0, tiles.data as Float32Array<ArrayBuffer>);
        this.tiles = { buffer: this.tiles.buffer, key: tiles.key, revision: tiles.revision };
      }
      this.exposure ??= device.createBuffer({ label: 'Water exposure', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    }, deviceFault);
    if (!sent.ok) return this.tell(frame, 'Water device error. ' + String(sent.error.cause));
    this.drawnRows = water.count / 3;
    return true;
  }

  draw(frame: FlatFrame) {
    const { pass, views, surface } = frame;
    if (!this.ready.ok || !pass || !views || !this.drawnRows) return false;
    const pipeline = this.ready.value;
    const drawn = attempt(() => {
      // source: the exposure the ground of the same picture is shown at, so that both are one photograph
      this.word[0] = surface?.exposure ?? frame.points?.light.exposure ?? 0;
      this.device.queue.writeBuffer(this.exposure!, 0, this.word);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: views } }, { binding: 4, resource: { buffer: this.rows! } }, { binding: 5, resource: { buffer: this.exposure! } }, { binding: 6, resource: { buffer: this.modes! } }, { binding: 8, resource: { buffer: this.tiles!.buffer } },
      ] }));
      pass.draw(frame.scene.water.count);
    }, deviceFault);
    return drawn.ok || this.tell(frame, 'Water device error. ' + String(drawn.error.cause));
  }

  destroy() { this.hits.destroy(); this.finder.destroy(); this.lit.destroy(); this.rows?.destroy(); this.modes?.destroy(); this.tiles?.buffer.destroy(); this.exposure?.destroy(); }
}

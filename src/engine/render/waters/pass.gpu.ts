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
import type { FlatFrame, Host, HostState, LayingNote } from '../frame/hosts';
import type { Lease } from '../gpu/lease.gpu';
import { renderPipeline, type PipelineFault } from '../gpu/pipelines.gpu';
import { NEAR_M } from '../debug-picture/view';
import { wet } from '../../../makers/land/planet-sites/wet';
import { laterHost } from '../frame/later';
import type { Seconds, UnitInterval } from '../../../core/units';
import { profileMs } from '../../../core/tape/profile';
import { arrivalStep, shareAfter } from '../../run/level/passing';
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

const wetAhead = ({ bodies }: FlatFrame) => !!bodies?.some(({ planet }) => planet && wet(planet));
export const waterLater = ({ device }: Lease): Host<FlatFrame> => laterHost({
  name: 'water', needs: ['scene', 'surface', 'views', 'pass'], laysHits: true, asks: ({ scene }) => scene.water.count > 0,
  async open() {
    const [drawn, crossing, hits, finder] = await Promise.all([prepareWater(device), prepareWater(device, true), ThingHits.open(device), WaterFinder.open(device)]);
    return new WaterHost(device, drawn, crossing, hits, finder);
  },
});

class WaterHost implements Host<FlatFrame> {
  readonly name = 'water';
  get reusable() { return this.rise === 1 || this.rise === 0; }
  readonly chipMs = null;
  private rows?: GPUBuffer;
  private readonly lit: LitCorners;
  private modes?: GPUBuffer;
  private tiles?: { buffer: GPUBuffer; key: string; revision: number };
  private exposure?: GPUBuffer;
  private readonly word = new Float32Array(4);
  drawnRows = 0;
  private laidRows = 0;
  private volumesWait = false;
  get waiting() { return this.volumesWait || this.finder.coming && this.drawnRows > 0; }
  // source: OURS, how far the waves have risen over the even sea that stood until they could be found
  private rise: UnitInterval = 0;
  private risenAtS?: Seconds;
  get surfaceRevision() { return 'risen ' + this.rise; }
  private hitsSay = 'nothing has been laid';
  private unready = 'no scene has been prepared';
  private readonly told = { corners: { of: '', revision: 0 }, modes: { of: '', revision: 0 }, given: 0 };
  private given?: StandingWaters;
  private standing: StandingWaters = { waters: [], laced: false };
  constructor(private readonly device: GPUDevice, private readonly ready: Ready,
    private readonly crossing: Ready, private readonly hits: ThingHits, private readonly finder: WaterFinder) { this.lit = new LitCorners(device); }

  volumeShaderParts() { return [waterPart]; }

  giveLight({ scene, points }: FlatFrame, picture: LightScene) {
    this.lit.give(scene.water, scene.spaces);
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

  get hitsStand() { return this.crossing.ok && this.lit.stands; }

  lightStands() {
    this.lit.stand();
    this.standing = this.given ?? this.standing;
  }

  holdsHits({ scene }: FlatFrame): boolean { return scene.water.count > 0; }

  encodeSurfaceHits({ views, points, scene }: FlatFrame, step: SurfaceHitEncodeStep, preserve = false): Answer<readonly string[]> {
    if (!this.crossing.ok) return failed({ kind: 'outside-law', law: 'waters', says: this.crossing.error.message });
    if (!views || !points) return failed({ kind: 'part-not-in-yet', what: 'Water camera' });
    const pipeline = this.crossing.value, corners = this.lit.buffer(scene.spaces);
    if (!corners.ok) return corners;
    const looks = step.target.kind === 'look';
    if (!looks) { this.laidRows = 0; this.hitsSay = 'no corners of water stand in the light, or their body is not in the newest scene'; }
    if (!corners.value) return succeeded(scene.water.count ? [this.hitsSay] : []);
    const { buffer, count } = corners.value;
    // source: OURS, water that is marked and not found would be read from an old picture, so none is marked until its volumes stand
    if (!looks) this.volumesWait = !step.volumes;
    if (!looks && !step.volumes) { this.hitsSay = 'the volumes of the light are on their way'; return succeeded([this.hitsSay]); }
    const marked = this.hits.encode(step, preserve, points.light.bands, pass => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: views } }, { binding: 7, resource: { buffer } },
      ] }));
      pass.draw(count);
      return count;
    });
    if (!marked.ok) return marked;
    if (looks) return succeeded([]);
    this.laidRows = count / 3;
    step.note?.('water, joined', this.hits.drawn);
    const waters = this.standing.waters.flatMap(water => { const view = this.lit.viewOf(water.frame, scene.spaces); return view === undefined ? [] : [{ ...water, view }]; }), gone = this.standing.waters.length - waters.length;
    const first = corners.value.views, seen = this.standing.waters.map(({ frame }) => `${frame} through view ${this.lit.viewOf(frame, scene.spaces) ?? 'none'}`);
    this.hitsSay = `${count / 3} triangles drawn through views ${first}; waves of ${seen.join(', ') || 'no water'}`;
    const found = this.finder.encode(step, { views, triangles: count / 3, laced: this.standing.laced, waters, rise: this.rise });
    if (!found.ok) return found;
    return succeeded([...gone ? [`the row of the frame of ${gone} waters`] : [], ...this.standing.waters.length ? [] : ['its waves']]);
  }

  laying(ready: boolean): LayingNote { return ready ? { laid: this.laidRows > 0, says: this.hitsSay, draws: this.laidRows } : { laid: false, says: 'the water was not prepared: ' + this.unready }; }
  // source: OURS, what the chip itself holds of the last drawing of the water: the mark that it drew at a pixel, the corners of one triangle and the view that they were drawn through
  async probe(views: GPUBuffer, at: readonly [number, number], triangle: number) {
    const drawn = this.hits.drawn, corners = this.lit.drawn;
    if (!drawn || !corners) return { says: 'nothing has been drawn' };
    const { device } = this, back = device.createBuffer({ label: 'Water, read', size: 1024, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), encoder = device.createCommandEncoder({ label: 'Water, read' });
    encoder.copyTextureToBuffer({ texture: drawn, origin: [...at] }, { buffer: back, bytesPerRow: 256 }, [1, 1]);
    encoder.copyBufferToBuffer(corners, 96 * triangle, back, 256, 96);
    encoder.copyBufferToBuffer(views, 0, back, 512, Math.min(480, views.size));
    device.queue.submit([encoder.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const bytes = back.getMappedRange().slice(0), floats = new Float32Array(bytes), words = new Uint32Array(bytes);
    back.destroy();
    return { found: await this.finder.read(at), mark: [...floats.subarray(0, 4)], widthPx: drawn.width, corners: [0, 1, 2].map(k => ({ at: [...floats.subarray(64 + 8 * k, 71 + 8 * k)], view: words[71 + 8 * k] })), views: Array.from({ length: 5 }, (_, k) => [...floats.subarray(128 + 24 * k, 152 + 24 * k)]) };
  }

  state(): HostState { return { laid: [], coming: [], refused: [], shaders: {}, counts: {} }; }

  get needs() { return this.ready.ok ? ['scene', 'surface', 'views', 'pass'] as const : []; }
  get drawnMarks() { return this.hits.drawn; }
  get bytes() { return this.hits.bytes + this.lit.bytes + this.finder.bytes + (this.rows?.size ?? 0) + (this.modes?.size ?? 0) + (this.tiles?.buffer.size ?? 0) + (this.exposure?.size ?? 0); }

  private tell(frame: FlatFrame, text: string) {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(text)) faults.push(text);
    return false;
  }

  prepare(frame: FlatFrame) {
    this.drawnRows = 0;
    const { water, waves, volumes, spaces } = frame.scene;
    // source: OURS, the search for the waves is the longest program of the sea: it is made for a scene with water or for a wet world on the way, and an even sea stands until it is there
    if (water.count || wetAhead(frame)) this.finder.ask();
    if (!water.count) { this.unready = 'the scene has no water'; return false; }
    // source: OURS, the view of the bare engine shows the waves of one water at a time, the first that is drawn
    const tiles = spaces.map((_, space) => volumes.get(wavesKey(space))).find(block => block);
    if (!tiles) { this.unready = `the scene has no waves at any of its ${spaces.length} spaces`; return false; }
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
    const nowS = profileMs() / 1000;
    if (this.finder.finds) this.rise = shareAfter(this.rise, arrivalStep(nowS, this.risenAtS));
    this.risenAtS = nowS;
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

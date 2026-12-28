import { heard, noteFault } from '../../../../core/workers/spawn';
import { retire } from '../../gpu/memory/retired.gpu';
import { compiled, computePipeline } from '../../gpu/pipelines.gpu';
import type { BodyFrame } from '../../../simulate/worlds/frame';
import { type Moment } from '../../../../universe/time/clock';
import answerWgsl from '../shaders/senses.wgsl?raw';
import toneWgsl from '../shaders/senses-tone.wgsl?raw';
import srgbWgsl from '../../shaders/srgb.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import { HEAT_FLOATS, heatRow, heatScale } from './heat';
import { keyPicture, keyZoom } from '../meter/key';
import { senseKey, type Told } from './legend';
import type { SenseObs } from '../../../../makers/cosmos/galaxy/obs';
import { KEY, RAMP, SPAN, WEIGH, mediumOf, reach } from './sense';
import { eachPx, momentOf, heatCode, SENSE_BYTES, TONE_BYTES, senseRow } from './samples';

const ENTRIES = ['knock_places', 'sense_answer', 'sense_shrink', 'sense_bell'] as const;
type Entry = typeof ENTRIES[number];

export class SensePass {
  private readonly pipes = new Map<Entry, GPUComputePipeline>();
  private asked = false; private failed = false;
  private readonly tone: GPUShaderModule;
  private readonly over = new Map<GPUTextureFormat, { key: GPURenderPipeline; legend: GPURenderPipeline }>();
  private heat?: { row: GPUBuffer; module: GPUShaderModule; of: Map<GPUTextureFormat, GPURenderPipeline> };
  private readonly view: GPUBuffer; private readonly look: GPUBuffer; private readonly stood: GPUBuffer; private readonly ways: GPUBuffer[];
  private planes: { size: string; answers: GPUTexture; between: GPUTexture; fine: GPUTexture; small: GPUTexture; smallBetween: GPUTexture; wide: GPUTexture } | null = null;
  private legend?: GPUTexture; private legendOf = '';
  pending = false;

  constructor(private readonly device: GPUDevice, private readonly onReady: () => void) {
    const buffer = (label: string, size: number, usage: number) => device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
    this.view = buffer('senses', SENSE_BYTES, GPUBufferUsage.UNIFORM);
    this.look = buffer('senses key', TONE_BYTES, GPUBufferUsage.UNIFORM);
    this.stood = buffer('knocks', 64, GPUBufferUsage.STORAGE);
    this.ways = [[1, 0, 0, 0], [0, 1, 0, 0], [1, 0, 1, 0], [0, 1, 1, 0]].map(v => {
      const b = buffer('senses way', 16, GPUBufferUsage.UNIFORM);
      device.queue.writeBuffer(b, 0, new Float32Array(v));
      return b;
    });
    this.tone = device.createShaderModule({ code: resolveWgslModule('engine/render/camera/shaders/senses-tone.wgsl', { 'engine/render/camera/shaders/senses-tone.wgsl': toneWgsl, 'engine/render/shaders/srgb.wgsl': srgbWgsl }), label: 'senses key' });
  }

  private ready(): boolean {
    if (!this.asked) {
      this.asked = true;
      const module = this.device.createShaderModule({ code: answerWgsl, label: 'senses' });
      heard(compiled(ENTRIES.map(entryPoint => computePipeline(this.device, `senses, ${entryPoint}`, { label: entryPoint, layout: 'auto', compute: { module, entryPoint } })))
        .then(result => {
          if (result.ok) ENTRIES.forEach((name, i) => this.pipes.set(name, result.value[i]!));
          else { this.failed = true; noteFault(result.error.message); }
          this.onReady();
        }), 'The senses could not start');
    }
    return this.pipes.size === ENTRIES.length;
  }
  private keys(format: GPUTextureFormat) {
    let set = this.over.get(format);
    if (!set) {
      const make = (entryPoint: string, blend?: GPUBlendState) => this.device.createRenderPipeline({
        label: entryPoint,
        layout: 'auto',
        vertex: { module: this.tone, entryPoint: 'sense_full' },
        fragment: { module: this.tone, entryPoint, targets: [{ format, blend }] } });
      this.over.set(
        format,
        set = {
          key: make('sense_tone'),
          legend: make('sense_legend', { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } }) }
      );
    }
    return set;
  }
  private sized(w: number, h: number) {
    const size = `${w}x${h}`;
    if (this.planes?.size === size) return this.planes;
    this.drop();
    const make = (label: string, w: number, h: number) => this.device.createTexture({
      label,
      size: [w, h],
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }),
      sw = Math.ceil(w / 4),
      sh = Math.ceil(h / 4);
    return this.planes = {
      size,
      answers: make('senses, answers', w, h),
      between: make('senses, rows', w, h),
      fine: make('senses, high pitches', w, h),
      small: make('senses, coarse', sw, sh),
      smallBetween: make('senses, coarse rows', sw, sh),
      wide: make('senses, low pitch', sw, sh) };
  }
  private drop() { const p = this.planes; if (p) retire(this.device, p.answers, p.between, p.fine, p.small, p.smallBetween, p.wide); this.planes = null; }

  private run(enc: GPUCommandEncoder, entry: Entry, to: GPUTexture | null, buffers: [number, GPUBuffer][], textures: [number, GPUTexture][]) {
    const pipe = this.pipes.get(entry)!, p = enc.beginComputePass({ label: entry });
    p.setPipeline(pipe);
    p.setBindGroup(
      0,
      this.device.createBindGroup({
        label: entry,
        layout: pipe.getBindGroupLayout(0),
        entries: [
          ...buffers.map(([binding, buffer]) => ({ binding, resource: { buffer } })),
          ...textures.map(([binding, t]) => ({ binding, resource: t.createView() })),
          ...to ? [{ binding: 3, resource: to.createView() }] : []
        ] })
    );
    p.dispatchWorkgroups(to ? Math.ceil(to.width / 8) : 1, to ? Math.ceil(to.height / 8) : 1);
    p.end();
  }

  encode(enc: GPUCommandEncoder, target: () => GPUTextureView, format: GPUTextureFormat, o: {
    obs: SenseObs;
    frame: BodyFrame | null;
    way: GPUTexture;
    through: GPUTexture;
    light: GPUTexture;
    highM: number;
    clock: Moment;
    width: number;
    height: number }) {
    const { obs, frame: f, way, through } = o, dev = this.device, laser = obs.sense === 'laser', warm = obs.sense === 'heat';
    this.pending = false;
    if (!obs.sense || this.failed) return;
    if (!warm && !this.ready()) { this.pending = true; return; }
    const medium = laser || warm || !f ? null : mediumOf(f.order[0]?.air),
      running = o.clock !== 0n,
      at = momentOf(o.clock, obs.senseAt),
      each = eachPx(o.width),
      p = warm ? null : this.sized(Math.ceil(o.width / each), Math.ceil(o.height / each));
    const empty = !f || !laser && !warm && !medium, told: Told = warm ? 'heat' : laser ? f ? 'laser' : 'nothing' : medium ? 'sound' : 'no air', range = warm ? heatScale(obs) : reach(o.highM);
    if (!empty && p) {
      dev.queue.writeBuffer(this.view, 0, senseRow(f, medium, laser, o.highM, at, running));
      this.run(enc, 'knock_places', null, [[0, this.view], [2, this.stood]], [[1, way]]);
      this.run(enc, 'sense_answer', laser ? p.fine : p.answers, [[0, this.view], [2, this.stood]], [[1, way], [6, through]]);
      if (!laser) {
        const bell = (from: GPUTexture, to: GPUTexture, k: number) => this.run(enc, 'sense_bell', to, [[0, this.view], [5, this.ways[k]!]], [[4, from]]);
        this.run(enc, 'sense_shrink', p.small, [], [[4, p.answers]]);
        bell(p.small, p.smallBetween, 2); bell(p.smallBetween, p.wide, 3);
        bell(p.answers, p.between, 0); bell(p.between, p.fine, 1);
      }
    }
    const zoom = keyZoom(o.height), pad = 12 * zoom, key = JSON.stringify([zoom, told, range, running || warm ? null : at]);
    if (obs.senseLegend !== false && key !== this.legendOf) {
      this.legendOf = key; const canvas = keyPicture(senseKey(told, range, running ? null : at), zoom), size: [number, number] = [canvas.width, canvas.height];
      if (this.legend?.width !== size[0] || this.legend.height !== size[1]) {
        retire(dev, this.legend);
        this.legend = dev.createTexture({
          label: 'senses legend',
          size,
          format: 'rgba8unorm',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      }
      dev.queue.copyExternalImageToTexture({ source: canvas }, { texture: this.legend }, size);
    }
    const size = this.legend ? [this.legend.width, this.legend.height] as const : [0, 0] as const;
    dev.queue.writeBuffer(
      this.look,
      0,
      new Float32Array([
        o.width,
        o.height,
        each,
        Number(laser),
        pad,
        o.height - pad - size[1],
        ...size,
        ...KEY.flatMap(c => [...c, 0]),
        ...WEIGH,
        empty ? 1e-3 : SPAN,
        ...RAMP.flatMap(c => [...c, 0])
      ])
    );
    const pipes = this.keys(format),
      q = enc.beginRenderPass({ label: 'senses key', colorAttachments: [{ view: target(), loadOp: empty ? 'clear' : 'load', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
    const draw = (pipe: GPURenderPipeline, entries: GPUBindGroupEntry[]) => {
      q.setPipeline(pipe);
      q.setBindGroup(0, dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.look } }, ...entries] }));
      q.draw(3);
    };
    if (!empty && warm) this.warmth(q, format, heatRow(o.width, o.height, f.focal, range), o.light);
    if (!empty && p) draw(pipes.key, [{ binding: 1, resource: p.fine.createView() }, { binding: 2, resource: p.wide.createView() }]);
    if (obs.senseLegend !== false) draw(pipes.legend, [{ binding: 3, resource: this.legend!.createView() }]);
    q.end();
  }

  private warmth(q: GPURenderPassEncoder, format: GPUTextureFormat, row: Float32Array<ArrayBuffer>, light: GPUTexture) {
    const d = this.device,
      H = this.heat ??= {
        row: d.createBuffer({ label: 'warmth', size: 4 * HEAT_FLOATS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        module: d.createShaderModule({ label: 'warmth', code: heatCode }),
        of: new Map() };
    let pipe = H.of.get(format);
    if (!pipe) H.of.set(
      format,
      pipe = d.createRenderPipeline({
        label: 'warmth',
        layout: 'auto',
        vertex: { module: H.module, entryPoint: 'heat_full' },
        fragment: { module: H.module, entryPoint: 'heat_tone', targets: [{ format }] } })
    );
    d.queue.writeBuffer(H.row, 0, row);
    q.setPipeline(pipe);
    q.setBindGroup(
      0,
      d.createBindGroup({ label: 'warmth', layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: H.row } }, { binding: 1, resource: light.createView() }] })
    );
    q.draw(3);
  }

  destroy() { this.drop(); for (const x of [this.heat?.row, this.view, this.look, this.stood, this.legend, ...this.ways]) x?.destroy(); }
}

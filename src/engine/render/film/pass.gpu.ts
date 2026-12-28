import { succeeded } from '../../../core/result';
import { heard, noteFailure } from '../../../core/workers/spawn';
import { profileMs } from '../../../core/tape/profile';
import { attemptAsync, broken } from '../../../core/result';
import { compiled, computePipeline, renderPipeline } from '../gpu/pipelines.gpu';
import {deviceMemoryBudget} from '../gpu/memory/budget';
import {HalationPass} from './halation/pass.gpu';
import {controlOptics,hasTable,loadTable} from './halation';
import type { Lease } from '../gpu/context.gpu';
import { filmDevice, grainTexture, type FilmId } from '../../../makers/cosmos/galaxy/spectrum/film-device';
import leakSource from './instant/leak.wgsl?raw';
import instantSource from './shaders/instant.wgsl?raw';
import { filmParameters, type FilmFrame } from './parameters';
import { instantParameters, instantRows } from './instant';
import { exposureText, steadySeconds } from './exposure';

import meterShader from './pass.wgsl?raw';
import projectionShader from './shaders/projection.wgsl?raw';
import lensShader from './shaders/lens.wgsl?raw';
import grainShader from './shaders/grain.wgsl?raw';
import negativeShader from './shaders/negative.wgsl?raw';
import scanShader from './shaders/scan.wgsl?raw';
import srgbWgsl from '../shaders/srgb.wgsl?raw';
import reading from '../camera/meter/light-reading.wgsl?raw';

export const source = srgbWgsl + reading + meterShader + projectionShader + lensShader + grainShader + negativeShader + scanShader;

const bindings = {
  compare_scene: [0,1,2,9], meter_tiles: [0,1,9], meter: [0,3,9,10],
  prefix_flux: [0,1,2], prefix_rows: [0,1,2], project: [0,1,2,3,4],
  mass_x: [0,1,2,3], mass_y: [0,1,2,3], mix_veil: [0,1,2,3],
  veil_x: [0,1,2,3], veil_y: [0,1,2,3],
  scanner_light: [0,1,2],
  lens_x: [0,1,2,3], lens_y: [0,1,2,3], grain_field: [0,5,8], negative: [0,1,2,3,4,5,6,7,8],
  dye_x: [0,1,2], dye_y: [0,1,2], white_x: [0,1,2], white_y: [0,1,2],
  scan: [0,1,3],
  leak_ambient: [0,2,7], leak: [0,2,3,6,7], spread: [0,2,6], print: [0,1,2,6], sheet: [0,1,2,6],
};
const modules: Partial<Record<keyof typeof bindings,'leak'|'instant'>> = {
  leak_ambient:'leak', leak:'leak', spread:'instant', print:'instant', sheet:'instant'};
type Kernel = Exclude<keyof typeof bindings,'scan'>;

const pipelineCache = new WeakMap<GPUDevice,ReturnType<typeof compileFilm>>();
function filmPipelines(device: GPUDevice) {
  let cache = pipelineCache.get(device);
  if (!cache) {
    cache = compileFilm(device);
    pipelineCache.set(device,cache);
  }
  return cache;
}

function compileFilm(device: GPUDevice) {
  const module = device.createShaderModule({code:source,label:'Film camera'});
  const extra = {
    leak: device.createShaderModule({code:leakSource,label:'Film light leaks'}),
    instant: device.createShaderModule({code:instantSource,label:'Instant print'}),
  };
  const descriptors = new Map<Kernel,GPUComputePipelineDescriptor>();
  for (const entryPoint of Object.keys(bindings) as (keyof typeof bindings)[]) {
    if (entryPoint==='scan') continue;
    const owner = modules[entryPoint];
    descriptors.set(entryPoint,{layout:'auto',compute:{module:owner ? extra[owner] : module,entryPoint}});
  }
  const scan = (format: GPUTextureFormat): GPURenderPipelineDescriptor => ({
    layout:'auto', vertex:{module,entryPoint:'fullscreen'},
    fragment:{module,entryPoint:'scan',targets:[{format}]},
  });
  const displays = new Map<GPUTextureFormat,GPURenderPipeline>();
  function display(format: GPUTextureFormat) {
    if (!displays.has(format)) displays.set(format,device.createRenderPipeline(scan(format)));
    return displays.get(format)!;
  }
  return {descriptors,scan,display,displays,compute:new Map<Kernel,GPUComputePipeline>()};
}

type Workspace = { readonly input: GPUBuffer; readonly result: GPUBuffer };

export interface FilmTimestamps {querySet: GPUQuerySet; begin: number; end: number}

export class FilmPass {
  private pipelines: Map<Kernel,GPUComputePipeline>;
  private display: GPURenderPipeline;
  private parameters: GPUBuffer;
  readonly meter: GPUBuffer;
  readonly density: GPUBuffer;
  private workspace: Workspace;
  get scratch() { return this.workspace.result; }
  private get rows() { return this.workspace.input; }
  private grain: GPUBuffer;
  private fieldNoise?: GPUBuffer;
  private grainParams?: Float32Array;
  private lastFrame?: FilmFrame;
  private params!: Float32Array<ArrayBuffer>;
  private print!: Float32Array<ArrayBuffer>;
  private groups = new Map<string, GPUBindGroup>();
  private unprocessed?: GPUBuffer;
  private sceneInput: GPUBuffer;
  private transport: HalationPass;
  private extra: GPUBuffer[] = [];
  private state: GPUBuffer;
  private dispatch: GPUBuffer;
  private instant: GPUBuffer;
  private ambient: GPUBuffer;
  readonly stride: number;

  constructor(private device: GPUDevice, readonly width: number, readonly height: number,
              readonly format: GPUTextureFormat, private readonly lease?: Lease,
              private readonly borrowed?: () => Workspace,
              private readonly foreground?: () => GPUBuffer) {
    this.stride = Math.ceil(width/16)*16;
    const allocate = (size = this.stride*height*16) => device.createBuffer({
      label: 'film plane',
      size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });
    this.transport = new HalationPass(device);
    this.parameters = device.createBuffer({ label: 'film settings',size:16384,usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
    const texture = grainTexture();
    this.grain = allocate(texture.byteLength);
    device.queue.writeBuffer(this.grain,0,texture);
    this.meter = device.createBuffer({ label: 'film meter',size:16,usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC});
    this.density = allocate();
    const { input, result } = borrowed?.() ?? {input:allocate(),result:allocate()};
    this.workspace = { input, result };
    this.sceneInput = allocate();
    this.state = allocate(544);
    this.dispatch = device.createBuffer({ label: 'film dispatch',size:21*16,usage:GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT});
    if (!deviceMemoryBudget().mobile) this.fieldNoise = allocate();
    this.instant = allocate(4*4*instantRows);
    this.ambient = allocate(16);
    const cache = filmPipelines(device);
    this.pipelines = cache.compute;
    this.display = cache.display(format);
    for (const [name,desc] of cache.descriptors) {
      if (!this.pipelines.has(name)) this.pipelines.set(name,device.createComputePipeline(desc));
    }
  }

  static ready(device: GPUDevice, format: GPUTextureFormat, id?: FilmId): boolean {
    const cache = pipelineCache.get(device);
    if (id && !FilmPass.hasFilm(id)) return false;
    return !!cache && cache.displays.has(format) && cache.compute.size >= cache.descriptors.size && HalationPass.ready(device);
  }

  static hasFilm(id: FilmId): boolean { const {stock,reflection} = filmDevice(id); return !!reflection || hasTable(stock.id); }
  static async loadFilm(id: FilmId): Promise<void> { if (!FilmPass.hasFilm(id)) await loadTable(filmDevice(id).stock.id); }

  static async warmup(device: GPUDevice, format: GPUTextureFormat, urgent = false) {
    const cache = filmPipelines(device);
    const ready = await compiled([
      HalationPass.warmup(device, urgent),
      ...Array.from(cache.descriptors, async ([name, desc]) => {
        if (cache.compute.has(name)) return succeeded(undefined);
        const pipe = await computePipeline(device, `film ${name}`, desc, urgent);
        if (!pipe.ok) return pipe;
        if (!cache.compute.has(name)) cache.compute.set(name, pipe.value);
        return succeeded(undefined);
      }),
      renderPipeline(device, 'film scan', cache.scan(format), urgent).then(pipe => {
        if (!pipe.ok) return pipe;
        if (!cache.displays.has(format)) cache.displays.set(format, pipe.value);
        return succeeded(undefined);
      }),
    ]);
    return ready.ok ? succeeded(undefined) : ready;
  }

  private lastMeterTime = 0;
  private lastTracking?: boolean;
  private lastStock?: FilmFrame['id'];
  private pending = false;
  private nextPoll = 0;
  reading = '';
  metered: readonly [f: number, seconds: number, status: number] | null = null;
  seconds = 0;
  onSeconds?: () => void;

  pollMeter(now = profileMs()) {
    if (this.pending || now < this.nextPoll) return;
    this.nextPoll = now+400;
    this.pending = true;
    const buf = this.device.createBuffer({ label: 'film meter, read',size:16, usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.meter,0,buf,0,16);
    this.device.queue.submit([enc.finish()]);
    const longest = this.lastFrame ? filmDevice(this.lastFrame.id).body.shutterS![1]! : Infinity;
    let released = false;
    const mapped = this.lease?.map(buf) ?? attemptAsync(() => buf.mapAsync(GPUMapMode.READ), cause => ({ kind: 'mapping', cause } as const));
    heard(mapped.then(result => {
      if (!result.ok) {
        released = !!this.lease;
        this.metered = null;
        if (result.error.kind === 'changed') return;
        this.reading = 'The film meter could not be read.';
        noteFailure(this.reading, result.error.cause);
        return;
      }
      if (this.lease && !this.lease.active) return;
      const v = new Float32Array(buf.getMappedRange());
      this.reading = exposureText(v[0]!,v[1]!,v[3]!,longest);
      this.metered = [v[0]!,v[1]!,v[3]!];
      const now = steadySeconds(v[1]!,this.seconds);
      if (now !== this.seconds) { this.seconds = now; this.onSeconds?.(); }
    }).finally(() => {
      if (!released) buf.destroy();
      this.pending = false;
    }), 'Could not update the film meter');
  }

  private releaseLayers() {
    if (!this.foreground) for (const image of this.extra) image.destroy();
    this.extra = [];
    this.groups.clear();
  }

  destroy() {
    this.transport.destroy();
    this.releaseLayers();
    this.fieldNoise?.destroy();
    this.unprocessed?.destroy();
    if (!this.borrowed) {
      this.scratch.destroy();
      this.rows.destroy();
    }
    for (const buffer of [this.parameters,this.meter,this.density,this.grain,this.sceneInput,
      this.instant,this.ambient,this.state,this.dispatch]) buffer.destroy();
  }

  reprocess(enc: GPUCommandEncoder, scene: GPUTexture, target: GPUTextureView | (() => GPUTextureView),
            changes: Pick<FilmFrame,'metering'|'developmentMin'|'temperatureC'>, stamps?: FilmTimestamps) {
    if (!this.lastFrame) broken('Missing film exposure');
    this.encode(enc, scene, target, {...this.lastFrame, ...changes}, true, stamps);
  }

  encode(enc: GPUCommandEncoder, scene: GPUTexture, target: GPUTextureView | (() => GPUTextureView), frame: FilmFrame, timeOnly = false,
         stamps?: FilmTimestamps, sceneChanged = false, now = profileMs()) {
    const workspace = this.borrowed?.();
    if (workspace && (workspace.input !== this.rows || workspace.result !== this.scratch)) {
      this.transport.destroy();
      this.workspace = { input: workspace.input, result: workspace.result };
      this.groups.clear();
    }
    const last = this.lastFrame;
    const resume = timeOnly && this.unprocessed && last && last.developmentMin !== frame.developmentMin &&
      Object.keys({...last,...frame}).every(k => k === 'developmentMin' ||
        Object.is(last[k as keyof FilmFrame], frame[k as keyof FilmFrame])) && this.params[40];
    const same = last && !frame.spectra && !frame.halation && !this.params[40] && !this.print[23*4] && Object.keys(last).length===Object.keys(frame).length &&
      (Object.keys(frame) as (keyof FilmFrame)[]).every(k=>Object.is(last[k],frame[k]));
    if (!same) {
      const params = filmParameters(frame,this.width,this.height);
      this.print = instantParameters(frame);
      this.params = params;
      this.lastFrame = {...frame};
    }
    const {params,print} = this;
    const a = this.density, b = this.scratch;
    const {stock,reflection,print:paper} = filmDevice(frame.id);
    const scannerFlare = controlOptics(stock) && !paper;
    const layered = stock.id==='cinestill';
    params[1006*4+2] = Number(!!frame.lineNm);
    params[1006*4+3] = Number(!this.fieldNoise);
    if (scannerFlare) params[1006*4+1]=.003;
    const raster = this.foreground?.();
    if (this.extra.length && (!layered || (raster && raster !== this.extra[0]))) {
      this.transport.destroy();
      this.releaseLayers();
    }
    if (layered && !this.extra.length) {
      if (raster) this.extra = [raster,this.sceneInput];
      else for (let i=0;i<2;i++) this.extra.push(this.device.createBuffer({ label: 'film plane',size:a.size,usage:GPUBufferUsage.STORAGE}));
      this.groups.clear();
    }
    if (layered) params[1006*4]=1;
    if (!params[40] && this.unprocessed) {
      this.unprocessed.destroy();
      this.unprocessed = undefined;
    }
    if (reflection) this.transport.destroy();
    else this.transport.configure(stock,params,a,layered ? [b,...this.extra] : [b],
      frame.spectra,frame.lineNm,frame.halation,this.rows);
    params[470*4+1]=frame.automatic && this.lastStock===frame.id && this.lastTracking===frame.tracking ?
      -Math.expm1(-(now-this.lastMeterTime)/850) : 1;
    this.lastTracking=frame.tracking;
    this.lastStock=frame.automatic ? frame.id : undefined;
    this.lastMeterTime=now;
    if (!same) {
      this.device.queue.writeBuffer(this.parameters,0,params);
      this.device.queue.writeBuffer(this.instant,0,print);
    } else if (frame.automatic) {
      const i = 470*4+1;
      this.device.queue.writeBuffer(this.parameters,i*4,params.subarray(i,i+1));
    }
    const shared = layered && !!raster;
    const compare = same && !shared;
    this.device.queue.writeBuffer(this.state,0,Uint32Array.of(same && !(shared && sceneChanged) ? 0 : 1));
    enc.copyTextureToBuffer({texture:scene},{buffer:compare ? this.rows : this.sceneInput,bytesPerRow:this.stride*16},[this.width,this.height]);
    const group = (name: keyof typeof bindings, pipe: GPUComputePipeline | GPURenderPipeline,
                   input: GPUBuffer, output?: GPUBuffer) => {
      const key = name+':'+[input,output].map(buf=>buf===a ? 'a' : buf===b ? 'b' :
        buf===this.sceneInput ? 's' : buf===this.rows ? 'r' : this.extra.indexOf(buf!)).join(',');
      const cached = this.groups.get(key);
      if (cached) return cached;
      const resources = [this.parameters,input,output,this.meter,this.rows,this.grain,this.instant,this.ambient,this.fieldNoise ?? this.state,this.state,this.dispatch];
      if (name==='grain_field' && !this.fieldNoise) resources[8] = a;
      if (name==='negative') {
        resources[6] = this.extra[0] ?? input;
        resources[7] = this.extra[1] ?? input;
      }
      const created = this.device.createBindGroup({layout:pipe.getBindGroupLayout(0),
        entries:bindings[name].map(binding => ({binding,resource:{buffer:resources[binding]!}}))});
      this.groups.set(key,created);
      return created;
    };
    let pass = enc.beginComputePass(stamps && {timestampWrites:{querySet:stamps.querySet,beginningOfPassWriteIndex:stamps.begin}});
    const run = (name: Kernel, input: GPUBuffer, output?: GPUBuffer) => {
      const pipe = this.pipelines.get(name)!;
      pass.setPipeline(pipe);
      pass.setBindGroup(0,group(name,pipe,input,output));
      if (resume) pass.dispatchWorkgroups(Math.ceil(this.width/8),Math.ceil(this.height/8));
      else if (name==='meter') pass.dispatchWorkgroups(1);
      else if (name==='meter_tiles') pass.dispatchWorkgroups(Math.min(256,Math.ceil(this.width/4)*Math.ceil(this.height/4)));
      else if ((name==='grain_field' && this.fieldNoise) || name==='compare_scene' ||
               ((name==='print' || name==='scanner_light') && this.borrowed)) {
        pass.dispatchWorkgroups(Math.ceil(this.width/8),Math.ceil(this.height/8));
      } else {
        const slot = name==='prefix_rows' ? 1 : name==='leak_ambient' ? 2 :
          name==='negative' ? 3 : name==='prefix_flux' ? 4 : 0;
        pass.dispatchWorkgroupsIndirect(this.dispatch,slot*16);
      }
    };
    if (resume) {
      pass.end();
      enc.copyBufferToBuffer(this.unprocessed!,0,a,0,a.size);
      pass = enc.beginComputePass();
    } else {
      if (compare) run('compare_scene',this.rows,this.sceneInput);
      run('meter_tiles',this.sceneInput,this.rows);
      run('meter',this.rows);
      if (!frame.tracking && !frame.still) run('prefix_flux',this.sceneInput,this.rows);
      run('project',this.sceneInput,reflection ? b : a);
      if (!reflection) this.transport.encode(pass,this.meter,this.dispatch);
      const lens = (image: GPUBuffer) => {
        run('veil_x',image,this.rows);
        run('mass_x',a,image);
        run('lens_x',image,a);
        run('mass_y',image,a);
        run('lens_y',a,image);
        run('veil_y',this.rows,a);
        run('mix_veil',a,image);
      };
      lens(b);
      if (layered) for (const image of this.extra) lens(image);
      run('prefix_rows',b,this.rows);
      if (print[0]) {
        run('leak_ambient',b,b);
        run('leak',b,b);
      }
      const prev = this.grainParams;
      if (!this.fieldNoise || !prev || (prev!==params && (prev[2]!==params[2] || prev[39]!==params[39] ||
          prev[787*4]!==params[787*4] || params.subarray(788*4,985*4).some((v,i)=>v!==prev[788*4+i])))) {
        run('grain_field',a);
        this.grainParams = params;
      }
      run('negative',b,a);
      if (params[40]) {
        pass.end();
        this.unprocessed ??= this.device.createBuffer({ label: 'film, not developed',size:a.size,
          usage:GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST});
        enc.copyBufferToBuffer(a,0,this.unprocessed,0,a.size);
        pass = enc.beginComputePass();
      }
    }
    if (print[7]) run('spread',a,a);
    if (params[40]) {
      run('dye_x',a,b);
      run('dye_y',b,a);
      run('white_x',a,b);
      run('white_y',b,a);
      if (print[2]) run('print',a,b);
    } else if (print[23*4]) run('sheet',a,b);
    if (scannerFlare) run('scanner_light',a,b);
    pass.end();
    const draw = enc.beginRenderPass({colorAttachments:[{
      view:typeof target === 'function' ? target() : target,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1],
    }], timestampWrites:stamps && {querySet:stamps.querySet,endOfPassWriteIndex:stamps.end}});
    draw.setPipeline(this.display);
    draw.setBindGroup(0,group('scan',this.display,scannerFlare || (params[40] && print[2]) || print[23*4] ? b : a));
    draw.draw(3);
    draw.end();
  }
}

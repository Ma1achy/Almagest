import type { Lease } from '../gpu/context';
import { grainTexture } from './device';
import source from '../../shaders/photometric/film.wgsl?raw';
import leakSource from '../../shaders/photometric/leak.wgsl?raw';
import instantSource from '../../shaders/photometric/instant.wgsl?raw';
import { filmParameters, type FilmFrame } from './parameters';
import { instantParameters, instantRows } from './instant';

// Bindings used by each entry point in film.wgsl. All bodies and media
// share the same pipelines, including the four extra integral-print passes.
const bindings = {
  compare_scene: [0,1,2,9], meter_tiles: [0,1,2,9], meter: [0,1,3,9,10],
  prefix_flux: [0,1,2], prefix_rows: [0,1,2], project: [0,1,2,3,4],
  veil_x: [0,1,2,3], veil_y: [0,1,2,3,9],
  scatter_x: [0,1,2,3,9], scatter_y: [0,1,2,3,9],
  lens_x: [0,1,2,3,9], lens_y: [0,1,2,3,9], grain_field: [0,5,8], negative: [0,1,2,3,4,5,8,9],
  dye_x: [0,1,2], dye_y: [0,1,2], white_x: [0,1,2], white_y: [0,1,2],
  scan: [0,1,3],
  // In-place stages in their own modules: leak.wgsl and instant.wgsl.
  leak_ambient: [0,2,7], leak: [0,2,3,6,7], spread: [0,2,6], print: [0,1,2,6], sheet: [0,1,2,6],
};
const modules: Partial<Record<keyof typeof bindings,'leak'|'instant'>> = {
  leak_ambient:'leak', leak:'leak', spread:'instant', print:'instant', sheet:'instant'};
type Kernel = Exclude<keyof typeof bindings,'scan'>;

// Pipelines depend on the device, and only the scan depends on format.
// The viewer, thumbnails and resized viewports share the same compilation.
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
  private fieldNoise: GPUBuffer;
  private grainParams?: Float32Array;
  private lastFrame?: FilmFrame;
  private params!: Float32Array<ArrayBuffer>;
  private print!: Float32Array<ArrayBuffer>;
  private groups = new Map<string, GPUBindGroup>();
  private unprocessed?: GPUBuffer;
  private sceneInput: GPUBuffer;
  private state: GPUBuffer;
  private dispatch: GPUBuffer;
  private instant: GPUBuffer;
  private ambient: GPUBuffer;
  readonly stride: number;

  constructor(private device: GPUDevice, readonly width: number, readonly height: number,
              readonly format: GPUTextureFormat, private readonly lease?: Lease,
              private readonly borrowed?: () => Workspace) {
    this.stride = Math.ceil(width/16)*16;
    const allocate = (size = this.stride*height*16) => device.createBuffer({
      size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });
    this.parameters = allocate(16384);
    const texture = grainTexture();
    this.grain = allocate(texture.byteLength);
    device.queue.writeBuffer(this.grain,0,texture);
    this.meter = allocate(16);
    this.density = allocate();
    this.workspace = borrowed?.() ?? {input:allocate(),result:allocate()};
    this.sceneInput = allocate();
    this.state = allocate(64);
    this.dispatch = device.createBuffer({size:80,usage:GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT});
    this.fieldNoise = allocate();
    this.instant = allocate(4*4*instantRows);
    this.ambient = allocate(16);
    const cache = filmPipelines(device);
    this.pipelines = cache.compute;
    this.display = cache.display(format);
    // The synchronous API also serves offline renderers and callers that
    // start drawing while background compilation is still pending.
    for (const [name,desc] of cache.descriptors) {
      if (!this.pipelines.has(name)) this.pipelines.set(name,device.createComputePipeline(desc));
    }
  }

  static async warmup(device: GPUDevice, format: GPUTextureFormat) {
    const cache = filmPipelines(device);
    await Promise.all([
      ...Array.from(cache.descriptors, async ([name,desc])=>{
        if (cache.compute.has(name)) return;
        const pipe = await device.createComputePipelineAsync(desc);
        // Keep existing bind groups compatible if first draw won the race.
        if (!cache.compute.has(name)) cache.compute.set(name,pipe);
      }),
      device.createRenderPipelineAsync(cache.scan(format)).then(pipe=>{
        if (!cache.displays.has(format)) cache.displays.set(format,pipe);
      }),
    ]);
  }

  private lastMeterTime = 0;
  private lastTracking?: boolean;
  private lastStock?: FilmFrame['id'];
  private pending = false;
  private nextPoll = 0;
  reading = '';

  // Keep the UI asynchronous. Metering itself never waits for this copy.
  pollMeter() {
    const now = performance.now();
    if (this.pending || now < this.nextPoll) return;
    this.nextPoll = now+400;
    this.pending = true;
    const buf = this.device.createBuffer({size:16, usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.meter,0,buf,0,16);
    this.device.queue.submit([enc.finish()]);
    void (this.lease?.map(buf) ?? buf.mapAsync(GPUMapMode.READ)).then(() => {
      this.lease?.check();
      const v = new Float32Array(buf.getMappedRange());
      const flag = v[3]! < 0 ? 'Low light · ' : v[3]===1 ? 'Too bright · ' : v[3]!>1 ? v[3]+' × ' : '';
      this.reading = flag + 'f/' + v[0]!.toFixed(1) + ' · ' + Number(v[1]!.toPrecision(4)) + ' s';
    }).catch(() => { this.reading = ''; }).finally(() => {
      buf.destroy();
      this.pending = false;
    });
  }

  destroy() {
    this.unprocessed?.destroy();
    if (!this.borrowed) {
      this.scratch.destroy();
      this.rows.destroy();
    }
    for (const buffer of [this.parameters,this.meter,this.density,this.grain,this.sceneInput,
      this.instant,this.ambient,this.fieldNoise,this.state,this.dispatch]) buffer.destroy();
  }

  // The session has verified the scene, camera, crop, stock and noise seed.
  // Development time only changes dye transfer and veil. The next
  // adaptation frame resumes the meter with the full elapsed time.
  reprocess(enc: GPUCommandEncoder, scene: GPUTexture, target: GPUTextureView,
            changes: Pick<FilmFrame,'metering'|'developmentMin'|'temperatureC'>) {
    if (!this.lastFrame) throw Error('Missing film exposure');
    this.encode(enc, scene, target, {...this.lastFrame, ...changes}, true);
  }

  encode(enc: GPUCommandEncoder, scene: GPUTexture, target: GPUTextureView, frame: FilmFrame, timeOnly = false) {
    // A thumbnail can replace the telescope while this camera is idle.
    // Neither borrowed plane carries persistent state between submissions.
    const workspace = this.borrowed?.();
    if (workspace && workspace !== this.workspace) {
      this.workspace = workspace;
      this.groups.clear();
    }
    const last = this.lastFrame;
    // FilmFrame contains only scalar values. Snapshot it since callers can
    // mutate the same object, including dropping optional overrides.
    const resume = timeOnly && this.unprocessed && last && last.developmentMin !== frame.developmentMin &&
      Object.keys({...last,...frame}).every(k => k === 'developmentMin' ||
        Object.is(last[k as keyof FilmFrame], frame[k as keyof FilmFrame])) && this.params[40];
    const same = last && !this.params[40] && !this.print[23*4] && Object.keys(last).length===Object.keys(frame).length &&
      (Object.keys(frame) as (keyof FilmFrame)[]).every(k=>Object.is(last[k],frame[k]));
    if (!same) {
      const params = filmParameters(frame,this.width,this.height);
      this.print = instantParameters(frame);
      this.params = params;
      this.lastFrame = {...frame};
    }
    const {params,print} = this;
    const now=performance.now();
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
    const a = this.density, b = this.scratch;
    // Global leak metering and diffusion-transfer prints couple distant
    // rows. Only reuse portions of a fixed, sealed transmission exposure.
    const partial = same && !print[0] && !params[40] && !print[7];
    this.device.queue.writeBuffer(this.state,0,Uint32Array.of(same ? 0 : 1,partial ? this.height : 0,partial ? 0 : this.height));
    enc.copyTextureToBuffer({texture:scene},{buffer:same ? this.rows : this.sceneInput,bytesPerRow:this.stride*16},[this.width,this.height]);
    const group = (name: keyof typeof bindings, pipe: GPUComputePipeline | GPURenderPipeline,
                   input: GPUBuffer, output?: GPUBuffer) => {
      const key = name==='scan' && input===b ? 'scan-print' :
        (input===this.sceneInput || output===this.sceneInput) ? name+'-scene' : name;
      const cached = this.groups.get(key);
      if (cached) return cached;
      const resources = [this.parameters,input,output,this.meter,this.rows,this.grain,this.instant,this.ambient,this.fieldNoise,this.state,this.dispatch];
      const created = this.device.createBindGroup({layout:pipe.getBindGroupLayout(0),
        entries:bindings[name].map(binding => ({binding,resource:{buffer:resources[binding]!}}))});
      this.groups.set(key,created);
      return created;
    };
    let pass = enc.beginComputePass();
    const run = (name: Kernel, input: GPUBuffer, output?: GPUBuffer) => {
      const pipe = this.pipelines.get(name)!;
      pass.setPipeline(pipe);
      pass.setBindGroup(0,group(name,pipe,input,output));
      // The final print lives in scratch. When shared, only the negative
      // survives, so also regenerate the print on a cache hit.
      if (resume) pass.dispatchWorkgroups(Math.ceil(this.width/8),Math.ceil(this.height/8));
      else if (name==='meter') pass.dispatchWorkgroups(1);
      else if (name==='meter_tiles') pass.dispatchWorkgroups(Math.min(256,this.width*this.height));
      else if (name==='grain_field' || name==='compare_scene' ||
               (name==='print' && this.borrowed)) {
        pass.dispatchWorkgroups(Math.ceil(this.width/8),Math.ceil(this.height/8));
      } else {
        // Four-word records written by meter, zero width on cache hits.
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
      if (same) run('compare_scene',this.rows,this.sceneInput);
      run('meter_tiles',this.sceneInput,this.rows);
      run('meter',this.rows);
      if (!frame.tracking) run('prefix_flux',this.sceneInput,this.rows);
      run('project',this.sceneInput,b);
      run('veil_x',b,this.rows);
      // Preserve the previous density outside the optical footprint. The
      // scene is dead after project and can be restored by a texture copy.
      const temp = partial ? this.sceneInput : a;
      run('lens_x',b,temp);
      run('lens_y',temp,b);
      run('veil_y',this.rows,b);
      // Keep b sharp for direct exposure. Only the reflected paths
      // sample the irradiated source, via its horizontal integrals.
      run('scatter_x',b,this.rows);
      run('scatter_y',this.rows,temp);
      run('prefix_rows',temp,this.rows);
      // Stray light joins the exposure before development. Sealed bodies
      // skip both dispatches, leaving the exposure untouched.
      if (print[0]) {
        run('leak_ambient',b,b);
        run('leak',b,b);
      }
      // Width and height are immutable. Only pitch, exposure seed, radius
      // and the radial weights affect this field, even across stock changes.
      const prev = this.grainParams;
      if (!prev || (prev!==params && (prev[2]!==params[2] || prev[39]!==params[39] ||
          prev[787*4]!==params[787*4] || params.subarray(788*4,985*4).some((v,i)=>v!==prev[788*4+i])))) {
        run('grain_field',a);
        this.grainParams = params;
      }
      run('negative',b,a);
      if (params[40]) {
        pass.end();
        this.unprocessed ??= this.device.createBuffer({size:a.size,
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
    pass.end();
    if (partial) enc.copyTextureToBuffer({texture:scene},{buffer:this.sceneInput,bytesPerRow:this.stride*16},[this.width,this.height]);
    const draw = enc.beginRenderPass({colorAttachments:[{
      view:target,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1],
    }]});
    draw.setPipeline(this.display);
    draw.setBindGroup(0,group('scan',this.display,(params[40] && print[2]) || print[23*4] ? b : a));
    draw.draw(3);
    draw.end();
  }
}

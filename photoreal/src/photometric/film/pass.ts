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
  meter_tiles: [0,1,2], meter: [0,1,3], prefix_flux: [0,1,2], prefix_rows: [0,1,2], project: [0,1,2,3,4],
  veil_x: [0,1,2,3], veil_y: [0,1,2,3],
  scatter_x: [0,1,2,3], scatter_y: [0,1,2,3],
  lens_x: [0,1,2,3], lens_y: [0,1,2,3], negative: [0,1,2,3,4,5],
  dye_x: [0,1,2], dye_y: [0,1,2], white_x: [0,1,2], white_y: [0,1,2],
  scan: [0,1,3],
  // In-place stages in their own modules: leak.wgsl and instant.wgsl.
  leak_ambient: [0,2,7], leak: [0,2,3,6,7], spread: [0,2,6], print: [0,1,2,6], sheet: [0,1,2,6],
};
const modules: Partial<Record<keyof typeof bindings,'leak'|'instant'>> = {
  leak_ambient:'leak', leak:'leak', spread:'instant', print:'instant', sheet:'instant'};
type Kernel = Exclude<keyof typeof bindings,'scan'>;

export class FilmPass {
  private pipelines = new Map<Kernel,GPUComputePipeline>();
  private display: GPURenderPipeline;
  private parameters: GPUBuffer;
  readonly meter: GPUBuffer;
  readonly density: GPUBuffer;
  readonly scratch: GPUBuffer;
  private grain: GPUBuffer;
  private rows: GPUBuffer;
  private instant: GPUBuffer;
  private ambient: GPUBuffer;
  readonly stride: number;

  constructor(private device: GPUDevice, readonly width: number, readonly height: number,
              readonly format: GPUTextureFormat, private readonly lease?: Lease) {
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
    this.scratch = allocate();
    this.rows = allocate();
    this.instant = allocate(4*4*instantRows);
    this.ambient = allocate(16);
    const module = device.createShaderModule({code:source,label:'Film camera'});
    const extra = {
      leak: device.createShaderModule({code:leakSource,label:'Film light leaks'}),
      instant: device.createShaderModule({code:instantSource,label:'Instant print'}),
    };
    for (const entryPoint of Object.keys(bindings) as (keyof typeof bindings)[]) {
      const owner = modules[entryPoint];
      if (entryPoint !== 'scan') this.pipelines.set(entryPoint as Kernel,
        device.createComputePipeline({layout:'auto',compute:{module:owner ? extra[owner] : module,entryPoint}}));
    }
    this.display = device.createRenderPipeline({
      layout:'auto', vertex:{module,entryPoint:'fullscreen'},
      fragment:{module,entryPoint:'scan',targets:[{format}]},
    });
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
    for (const buffer of [this.parameters,this.meter,this.density,this.scratch,this.rows,this.grain,
      this.instant,this.ambient]) buffer.destroy();
  }

  private lastFrame?: FilmFrame;

  // The session has verified the scene, camera, crop, stock and noise seed.
  // Development time only changes dye transfer and veil. The next
  // adaptation frame resumes the meter with the full elapsed time.
  reprocess(enc: GPUCommandEncoder, scene: GPUTexture, target: GPUTextureView,
            changes: Pick<FilmFrame,'metering'|'developmentMin'|'temperatureC'>) {
    if (!this.lastFrame) throw Error('Missing film exposure');
    const prior=this.lastFrame;
    const timeOnly=changes.developmentMin!==prior.developmentMin &&
      changes.metering===prior.metering && changes.temperatureC===prior.temperatureC;
    this.encode(enc,scene,target,{...prior,...changes},timeOnly);
  }

  encode(enc: GPUCommandEncoder, scene: GPUTexture, target: GPUTextureView, frame: FilmFrame, timeOnly=false) {
    this.lastFrame = frame;
    const params = filmParameters(frame,this.width,this.height);
    const resume=timeOnly && !!params[40];
    if (!resume) {
      const now=performance.now();
      params[470*4+1]=frame.automatic && this.lastStock===frame.id && this.lastTracking===frame.tracking ?
        -Math.expm1(-(now-this.lastMeterTime)/850) : 1;
      this.lastTracking=frame.tracking;
      this.lastStock=frame.automatic ? frame.id : undefined;
      this.lastMeterTime=now;
      this.device.queue.writeBuffer(this.parameters,0,params);
    }
    const print = instantParameters(frame);
    this.device.queue.writeBuffer(this.instant,0,print);
    const a = this.density, b = this.scratch;
    if (resume) enc.copyBufferToBuffer(this.rows,0,a,0,a.size);
    else enc.copyTextureToBuffer({texture:scene},{buffer:a,bytesPerRow:this.stride*16},[this.width,this.height]);
    const group = (name: keyof typeof bindings, pipe: GPUComputePipeline | GPURenderPipeline,
                   input: GPUBuffer, output?: GPUBuffer) => {
      const resources = [this.parameters,input,output,this.meter,this.rows,this.grain,this.instant,this.ambient];
      return this.device.createBindGroup({layout:pipe.getBindGroupLayout(0),
        entries:bindings[name].map(binding => ({binding,resource:{buffer:resources[binding]!}}))});
    };
    let pass = enc.beginComputePass();
    const run = (name: Kernel, input: GPUBuffer, output?: GPUBuffer) => {
      const pipe = this.pipelines.get(name)!;
      pass.setPipeline(pipe);
      pass.setBindGroup(0,group(name,pipe,input,output));
      if (name === 'meter_tiles') pass.dispatchWorkgroups(Math.min(256,this.width*this.height));
      else if (name === 'meter' || name === 'leak_ambient') pass.dispatchWorkgroups(1);
      else if (name === 'prefix_rows' || name === 'prefix_flux') pass.dispatchWorkgroups(Math.ceil(this.height/64));
      else pass.dispatchWorkgroups(Math.ceil(this.width/8),Math.ceil(this.height/8));
    };
    if (!resume) {
      run('meter_tiles',a,b);
      run('meter',b);
      if (!frame.tracking) run('prefix_flux',a,this.rows);
      run('project',a,b);
      run('veil_x',b,this.rows);
      run('lens_x',b,a);
      run('lens_y',a,b);
      run('veil_y',this.rows,b);
      // Keep b sharp for direct exposure. Only the reflected paths
      // sample the irradiated source, via its horizontal integrals.
      run('scatter_x',b,this.rows);
      run('scatter_y',this.rows,a);
      run('prefix_rows',a,this.rows);
      // Stray light joins the exposure before development. Sealed bodies
      // skip both dispatches, leaving the exposure untouched.
      if (print[0]) {
        run('leak_ambient',b,b);
        run('leak',b,b);
      }
      run('negative',b,a);
      // The prefix sums are dead after negative(). Keep the unprocessed
      // density in their buffer so changing print time needs no new dose.
      if (params[40]) {
        pass.end();
        enc.copyBufferToBuffer(a,0,this.rows,0,a.size);
        pass=enc.beginComputePass();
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
    const draw = enc.beginRenderPass({colorAttachments:[{
      view:target,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1],
    }]});
    draw.setPipeline(this.display);
    draw.setBindGroup(0,group('scan',this.display,(params[40] && print[2]) || print[23*4] ? b : a));
    draw.draw(3);
    draw.end();
  }
}

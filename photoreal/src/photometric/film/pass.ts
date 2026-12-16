import type { Lease } from '../gpu/context';
import {HalationPass} from './halation-pass';
import { filmDevice, grainTexture } from './device';
import source from '../../shaders/photometric/film.wgsl?raw';
import {controlOptics,stencils} from './halation';
import { filmPitch, filmParameters, type FilmFrame } from './parameters';

// Bindings used by each entry point in film.wgsl. All bodies and media
// share the same pipelines, including the four extra integral-print passes.
const bindings = {
  meter: [0,1,3], prefix_flux: [0,1,2], prefix_rows: [0,1,2], project: [0,1,2,3,4],
  veil_x: [0,1,2,3], veil_y: [0,1,2,3],
  lens_x: [0,1,2,3], lens_y: [0,1,2,3], negative: [0,1,2,3,4,5,6,7],
  dye_x: [0,1,2], dye_y: [0,1,2], white_x: [0,1,2], white_y: [0,1,2],
  scanner_light: [0,1,2], scan: [0,1,3],
};
type Kernel = Exclude<keyof typeof bindings,'scan'>;

// Integral transfer and drift are compiled only when first used.
const common=['meter','prefix_rows','project','veil_x','veil_y','lens_x','lens_y','negative','scanner_light'] as const;
function scanPipeline(module:GPUShaderModule,format:GPUTextureFormat):GPURenderPipelineDescriptor {
  return {layout:'auto',vertex:{module,entryPoint:'fullscreen'},
    fragment:{module,entryPoint:'scan',targets:[{format}]}};
}

export class FilmPass {
  private pipelines: Map<Kernel,GPUComputePipeline>;
  private module: GPUShaderModule;
  private display: GPURenderPipeline;
  private parameters: GPUBuffer;
  readonly meter: GPUBuffer;
  readonly density: GPUBuffer;
  readonly scratch: GPUBuffer;
  private grain: GPUBuffer;
  private transport: HalationPass;
  private extra:{pass:HalationPass;image:GPUBuffer}[]=[];
  private rows: GPUBuffer;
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
    this.transport=new HalationPass(device);
    const programs=FilmPass.prepare(device,format);
    this.module=programs.module;
    this.pipelines=programs.compute;
    this.display=programs.display;
  }

  // Compile alongside the scene graph. Reuse only immutable pipelines,
  // never per-view meter history or image buffers.
  private static cache=new WeakMap<GPUDevice,{
    module:GPUShaderModule;
    compute:Map<Kernel,GPUComputePipeline>;
    scans:Map<GPUTextureFormat,GPURenderPipeline>;
  }>();

  // Let the driver compile independent entry points concurrently with
  // the display LUT loads. Synchronous construction is still supported
  // for callers that use the pass without a renderer.
  static async warmup(device:GPUDevice,formats:GPUTextureFormat[],
                      first?:Pick<FilmFrame,'id'|'crop'|'lineNm'|'halation'> & {width:number;height:number}) {
    if (this.cache.has(device)) return;
    const module=device.createShaderModule({code:source,label:'Film camera'});
    const compute=new Map<Kernel,GPUComputePipeline>();
    const scans=new Map<GPUTextureFormat,GPURenderPipeline>();
    const compilation=Promise.all([
      HalationPass.warmup(device),
      ...common.map(async entryPoint=>{
        compute.set(entryPoint,await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint}}));
      }),
      ...Array.from(new Set(formats),async format=>{
        scans.set(format,await device.createRenderPipelineAsync(scanPipeline(module,format)));
      }),
    ]);
    // A standalone viewer can already know its gate and stock. Integrate
    // the radial tables while the driver compiles the camera pipelines.
    if (first) {
      const {stock,reflection}=filmDevice(first.id);
      if (!reflection) {
        const pitch=filmPitch(first.id,first.width,first.height,first.crop);
        const layered=stock.id==='cinestill';
        for(let speed=0;speed<(layered ? 3 : 1);speed++) {
          stencils(stock,Math.fround(pitch),undefined,first.lineNm,speed,layered,first.halation);
        }
      }
    }
    await compilation;
    if (!this.cache.has(device)) this.cache.set(device,{module,compute,scans});
  }

  static prepare(device:GPUDevice,format:GPUTextureFormat) {
    let camera=this.cache.get(device);
    if (!camera) {
      HalationPass.prepare(device);
      const module=device.createShaderModule({code:source,label:'Film camera'});
      const compute=new Map<Kernel,GPUComputePipeline>();
      for (const entryPoint of common) {
        compute.set(entryPoint,device.createComputePipeline({layout:'auto',compute:{module,entryPoint}}));
      }
      camera={module,compute,scans:new Map()};
      this.cache.set(device,camera);
    }
    const {module,compute,scans}=camera;
    let display=scans.get(format);
    if (!display) {
      display=device.createRenderPipeline(scanPipeline(module,format));
      scans.set(format,display);
    }
    return {module,compute,display};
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
    this.transport.destroy();
    for(const {pass,image} of this.extra) { pass.destroy(); image.destroy(); }
    for (const buffer of [this.parameters,this.meter,this.density,this.scratch,this.rows,this.grain]) buffer.destroy();
  }

  encode(enc: GPUCommandEncoder, scene: GPUTexture, target: GPUTextureView, frame: FilmFrame) {
    const params = filmParameters(frame,this.width,this.height);
    const now=performance.now();
    params[470*4+1]=frame.automatic && this.lastStock===frame.id && this.lastTracking===frame.tracking ?
      -Math.expm1(-(now-this.lastMeterTime)/850) : 1;
    this.lastTracking=frame.tracking;
    this.lastStock=frame.automatic ? frame.id : undefined;
    this.lastMeterTime=now;

    const a = this.density, b = this.scratch;
    const {stock,reflection,print}=filmDevice(frame.id);
    const scannerFlare=controlOptics(stock) && !print;
    if(scannerFlare) params[1006*4+1]=.003;
    if (!reflection) this.transport.configure(stock,params,a,b,frame.spectra,frame.lineNm,0,frame.halation);
    const layered=stock.id==='cinestill';
    if (layered) {
      params[1006*4]=1;
      for(let i=0;i<2;i++) {
        const layer=this.extra[i]??={pass:new HalationPass(this.device,this.transport),
          image:this.device.createBuffer({size:a.size,usage:GPUBufferUsage.STORAGE})};
        layer.pass.configure(stock,params,a,layer.image,frame.spectra,frame.lineNm,i+1,frame.halation);
      }
    }
    this.device.queue.writeBuffer(this.parameters,0,params);
    const input=reflection ? a : b;
    enc.copyTextureToBuffer({texture:scene},{buffer:input,bytesPerRow:this.stride*16},[this.width,this.height]);
    const group = (name: keyof typeof bindings, pipe: GPUComputePipeline | GPURenderPipeline,
                   input: GPUBuffer, output?: GPUBuffer) => {
      const resources = [this.parameters,input,output,this.meter,this.rows,this.grain,
        this.extra[0]?.image??input,this.extra[1]?.image??input];
      return this.device.createBindGroup({layout:pipe.getBindGroupLayout(0),
        entries:bindings[name].map(binding => ({binding,resource:{buffer:resources[binding]!}}))});
    };
    const pass = enc.beginComputePass();
    const run = (name: Kernel, input: GPUBuffer, output?: GPUBuffer) => {
      let pipe = this.pipelines.get(name);
      if (!pipe) {
        pipe = this.device.createComputePipeline({layout:'auto',compute:{module:this.module,entryPoint:name}});
        this.pipelines.set(name,pipe);
      }
      pass.setPipeline(pipe);
      pass.setBindGroup(0,group(name,pipe,input,output));
      if (name === 'meter') pass.dispatchWorkgroups(1);
      else if (name === 'prefix_rows' || name === 'prefix_flux') pass.dispatchWorkgroups(Math.ceil(this.height/64));
      else pass.dispatchWorkgroups(Math.ceil(this.width/8),Math.ceil(this.height/8));
    };
    run('meter',input);
    if (!frame.tracking) run('prefix_flux',input,this.rows);
    run('project',input,reflection ? b : a);
    if (!reflection) this.transport.encode(pass,this.meter);
    if (layered) for(const layer of this.extra) layer.pass.encode(pass,this.meter);
    const lens=(image:GPUBuffer)=>{
      run('veil_x',image,this.rows);
      run('lens_x',image,a);
      run('lens_y',a,image);
      run('veil_y',this.rows,image);
    };
    lens(b);
    if (layered) for(const layer of this.extra) lens(layer.image);
    run('prefix_rows',b,this.rows);
    run('negative',b,a);
    if (params[40]) {
      run('dye_x',a,b);
      run('dye_y',b,a);
      run('white_x',a,b);
      run('white_y',b,a);
    }
    if (scannerFlare) run('scanner_light',a,b);
    pass.end();
    const draw = enc.beginRenderPass({colorAttachments:[{
      view:target,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1],
    }]});
    draw.setPipeline(this.display);
    draw.setBindGroup(0,group('scan',this.display,scannerFlare ? b : a));
    draw.draw(3);
    draw.end();
  }
}

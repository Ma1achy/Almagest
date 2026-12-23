import wgsl from '../../shaders/photometric/dark-matter.wgsl?raw';
import { bodyReach, CLUMP_COLUMN, det3, REACH_COLUMN, type DarkBody, type Term } from '../physics/dark-matter';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../../rosse-core/camera';
import { contrastRamp, darkRamp, gasRamp, RAMP_SIZE } from '../observe/dark-matter-look';
import { shareOut, type DarkScene } from '../scene/dark-matter-scene';
import { f32ToF16Bits } from '../types';
import { darkSettings, drawLegend, LEGEND_SIZE, type DarkObs } from '../observe/dark-matter-look';

const BODY_FLOATS = 20;
/** Bodies of a scene packed once; only the eye-relative centre and the far flag change with the camera. */
export function packTerms(bodies: readonly DarkBody[]) {
  const first = new Map<readonly Term[], number>(), out: number[] = [];
  for (const { terms } of bodies) {
    if (first.has(terms)) continue;
    first.set(terms, out.length/2);
    for (const t of terms) out.push(t.w, t.s);
  }
  return { first, data: new Float32Array(out.length ? out : [0, 1]) };
}

const WEB_DEPTH = 20000; // kpc, stated in the legend
type Pipes = Record<'column' | 'dim' | 'tone' | 'legend', GPURenderPipeline>;

/** The view's two passes: columns into a linear target, then colour over (or instead of) the finished frame. */
export class DarkMatterPass {
  private readonly module: GPUShaderModule;
  private readonly column: GPURenderPipeline;
  private readonly over = new Map<GPUTextureFormat, Omit<Pipes, 'column'>>();
  private readonly uniform: GPUBuffer;
  private readonly ramp: GPUTexture;
  private readonly sampler: GPUSampler;
  private bodies?: GPUBuffer;
  private terms?: GPUBuffer;
  private target?: GPUTexture;
  private legend?: GPUTexture;
  private legendKey = '';
  private readonly webPipe: GPURenderPipeline;
  private web?: GPUBuffer;
  private webTarget?: GPUTexture;
  private readonly blank: GPUTexture;
  private termData = new Float32Array(0);
  private outer: { at: number; count: number }[] = [];
  private band = new Int16Array(0);
  private group = new Int32Array(0);
  private scene?: DarkScene;
  private packed = new Float32Array(0);
  private reach = new Float32Array(0);
  /** Drawn bodies of the last frame, for telemetry and tests. */
  drawn = 0;

  constructor(private readonly device: GPUDevice) {
    this.module = device.createShaderModule({ code: wgsl, label: 'dark matter' });
    const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
    this.column = device.createRenderPipeline({ label: 'dark matter column', layout: 'auto', primitive: { topology: 'triangle-strip' },
      vertex: { module: this.module, entryPoint: 'vs_body' },
      fragment: { module: this.module, entryPoint: 'fs_column', targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] } });
    this.webPipe = device.createRenderPipeline({ label: 'dark matter web', layout: 'auto', primitive: { topology: 'triangle-strip' },
      vertex: { module: this.module, entryPoint: 'vs_web' },
      fragment: { module: this.module, entryPoint: 'fs_web', targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] } });
    this.blank = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
    this.uniform = device.createBuffer({ label: 'dark matter view', size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.ramp = device.createTexture({ label: 'dark matter ramp', size: [RAMP_SIZE, 3], format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const texels = new Uint16Array(12*RAMP_SIZE);
    [darkRamp, gasRamp, contrastRamp].forEach((f, row) => {
      for (let i = 0; i < RAMP_SIZE; i++)
        [...f(i/(RAMP_SIZE-1)), 1].forEach((v, c) => { texels[4*(row*RAMP_SIZE+i)+c] = f32ToF16Bits(v); });
    });
    device.queue.writeTexture({ texture: this.ramp }, texels, { bytesPerRow: 8*RAMP_SIZE }, [RAMP_SIZE, 3]);
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  }

  private pipelines(format: GPUTextureFormat) {
    let set = this.over.get(format);
    if (set) return set;
    const make = (entryPoint: string, srcFactor: GPUBlendFactor, dstFactor: GPUBlendFactor) => this.device.createRenderPipeline({
      label: `dark matter ${entryPoint}`, layout: 'auto', vertex: { module: this.module, entryPoint: 'vs_full' },
      fragment: { module: this.module, entryPoint, targets: [{ format, blend: {
        color: { srcFactor, dstFactor, operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] } });
    // Light laid over dark matter by screen: each lightens the other and neither can clip.
    set = { dim: make('fs_tone', 'zero', 'constant'), tone: make('fs_tone', 'one-minus-dst', 'one'), legend: make('fs_legend', 'src-alpha', 'one-minus-src-alpha') };
    this.over.set(format, set);
    return set;
  }

  private setScene(scene: DarkScene) {
    if (scene === this.scene) return;
    this.scene = scene;
    const clumps = new Set(scene.groups.flatMap(g => g.band.flatMap((b, i) => b >= 0 ? [g.first+i] : [])));
    const { bodies } = scene, squared = scene.squared;
    const { first, data } = packTerms([...bodies, ...squared]);
    this.packed = new Float32Array(Math.max(1, bodies.length)*BODY_FLOATS);
    this.reach = Float32Array.from(bodies, (b, i) => bodyReach(b, clumps.has(i) ? CLUMP_COLUMN : REACH_COLUMN));
    bodies.forEach((b, i) => {
      const sq = squared[i]!;
      this.packed.set([0, 0, 0, this.reach[i]!, ...b.map.slice(0, 3), first.get(b.terms)!, ...b.map.slice(3, 6), b.terms.length,
        ...b.map.slice(6, 9), b.scale, first.get(sq.terms)!, sq.terms.length, scene.gas.has(i) ? 1 : 0, 0], i*BODY_FLOATS);
    });
    this.band = new Int16Array(bodies.length).fill(-1);
    this.group = new Int32Array(bodies.length);
    scene.groups.forEach((g, k) => {
      for (const i of [g.outer, g.outer+1]) this.packed[i*BODY_FLOATS+18] = 2;
      g.band.forEach((b, j) => { this.band[g.first+j] = b; this.group[g.first+j] = k; });
    });
    this.termData = data;
    this.outer = scene.groups.map(g => ({ at: first.get(g.terms)!, count: g.terms.length }));
    this.web?.destroy();
    this.web = undefined;
    if (scene.web) {
      this.web = this.device.createBuffer({ label: 'dark matter web', size: scene.web.cells.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.device.queue.writeBuffer(this.web, 0, scene.web.cells);
    }
    this.bodies?.destroy();
    this.terms?.destroy();
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    this.bodies = this.device.createBuffer({ label: 'dark matter bodies', size: this.packed.byteLength, usage });
    this.terms = this.device.createBuffer({ label: 'dark matter terms', size: data.byteLength, usage });
    this.device.queue.writeBuffer(this.terms, 0, data);
  }

  /** Eye-relative records in double precision, smallest bodies first so that faint columns add before bright ones. */
  private place(scene: DarkScene, camera: CameraState, squared: boolean, wakeOnly: boolean) {
    const eye = cameraEye(camera).map(x => x*scene.kpcPerUnit), r = cameraRotationMatrix(camera), focal = cameraFocalPx(camera)*(camera.digitalZoom ?? 1);
    const out = this.packed, half = .5*Math.hypot(camera.width, camera.height)/focal;
    const sent = new Float32Array(out.length);
    let n = 0;
    const depthOf = (c: readonly number[]) => -(c[0]!*r[6]!+c[1]!*r[7]!+c[2]!*r[8]!), middle = depthOf(eye.map(x => -x));
    // Mass of clumps too small to show returns to the smooth halo.
    const shares = scene.groups.map((g, k) => {
      const s = shareOut(g, eye as [number, number, number], focal), { at, count } = this.outer[k]!;
      let moved = false;
      g.terms.forEach((t, i) => { const w = Math.fround(t.w); if (this.termData[2*(at+i)] !== w) { this.termData[2*(at+i)] = w; moved = true; } });
      if (moved) this.device.queue.writeBuffer(this.terms!, 8*at, this.termData, 2*at, 2*count);
      return s;
    });
    scene.bodies.forEach((b, i) => {
      const o = i*BODY_FLOATS, c = b.centre.map((x, k) => x-eye[k]!), d = Math.hypot(...c);
      if (wakeOnly && this.band[i]! !== -1) return;
      let fade = this.band[i]! < 0 ? 1 : shares[this.group[i]!]![this.band[i]!]!;
      if (scene.web && this.band[i]! < 0 && Math.hypot(...b.centre) > 2300) {
        const u = Math.min(1, Math.max(0, (Math.abs(depthOf(c)-middle)/(WEB_DEPTH/2)-.85)/.3));
        fade *= 1-u*u*(3-2*u);
      }
      if (fade <= 0) return;
      // Cone test with the sphere of the longest axis.
      const size = this.reach[i]!/Math.min(...[0, 3, 6].map(k => Math.hypot(out[o+4+4*k/3]!, out[o+5+4*k/3]!, out[o+6+4*k/3]!)));
      if (d > size) {
        const depth = -(c[0]!*r[6]!+c[1]!*r[7]!+c[2]!*r[8]!), side = Math.sqrt(Math.max(0, d*d-depth*depth));
        const cone = Math.sqrt(1+half*half);
        if ((side-half*depth)/cone > size) return;
      }
      const at = n*BODY_FLOATS;
      sent.set(out.subarray(o, o+BODY_FLOATS), at);
      sent.set(c, at);
      sent[at+15]! *= squared ? fade*b.scale : fade;
      // Whole chords once the part behind the eye is a thousandth of the faintest end everywhere.
      const cut = b.terms.reduce((a, t) => a+Math.abs(t.w), 0)*b.scale/(3*Math.PI*(d*Math.cbrt(Math.abs(det3(b.map))))**3);
      sent[at+19] = cut < REACH_COLUMN && d > size*.2 ? 1 : 0;
      n++;
    });
    this.drawn = n;
    if (n) this.device.queue.writeBuffer(this.bodies!, 0, sent, 0, n*BODY_FLOATS);
    return { r, focal, eye, middle };
  }

  encode(enc: GPUCommandEncoder, view: GPUTextureView, format: GPUTextureFormat, scene: DarkScene, camera: CameraState, obs: DarkObs,
    only: boolean, timestampWrites?: GPURenderPassTimestampWrites) {
    const dev = this.device, w = Math.max(64, Math.floor(camera.width)), h = Math.max(64, Math.floor(camera.height));
    const s = darkSettings(obs);
    this.setScene(scene);
    const { r, focal, eye, middle } = this.place(scene, camera, s.squared, s.quantity === 'contrast');
    if (this.target?.width !== w || this.target.height !== h) {
      this.target?.destroy();
      this.target = dev.createTexture({ label: 'dark matter columns', size: [w, h], format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
    }
    const zoom = Math.max(1, h/900), size = LEGEND_SIZE.map(x => Math.round(x*zoom)) as [number, number];
    // A length bar holds at the distance of the scene's galaxy.
    const depth = Math.max(1e-3, Math.hypot(...eye));
    const kpcPerPx = depth/focal;
    const key = JSON.stringify([size, s, kpcPerPx.toPrecision(3), scene.label, scene.gas.size > 0]);
    if (key !== this.legendKey) {
      this.legendKey = key;
      const canvas = drawLegend(size, zoom, s, kpcPerPx, scene);
      if (this.legend?.width !== size[0] || this.legend.height !== size[1]) {
        this.legend?.destroy();
        this.legend = dev.createTexture({ label: 'dark matter legend', size, format: 'rgba8unorm',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      }
      dev.queue.copyExternalImageToTexture({ source: canvas }, { texture: this.legend }, size);
    }
    // The web's finest threads are 0.25 Mpc: give them at least three pixels and no more.
    const hasWeb = !!scene.web && s.web, down = Math.min(8, Math.max(1, Math.floor(focal*250/Math.max(Math.abs(middle), 1)/3)));
    if (hasWeb) {
      const ww = Math.ceil(w/down), wh = Math.ceil(h/down);
      if (this.webTarget?.width !== ww || this.webTarget.height !== wh) {
        this.webTarget?.destroy();
        this.webTarget = dev.createTexture({ label: 'dark matter web', size: [ww, wh], format: 'rgba16float',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      }
    }
    const pad = Math.round(20*zoom);
    dev.queue.writeBuffer(this.uniform, 0, new Float32Array([r[0]!, r[1]!, r[2]!, focal, r[3]!, r[4]!, r[5]!, w/2, r[6]!, r[7]!, r[8]!, h/2,
      w, h, s.squared ? 1e-14 : 1e-6, s.squared ? 1 : s.quantity === 'contrast' ? 2 : 0, s.low, 1/Math.log1p(s.high/s.low), s.dark, s.squared ? 0 : s.gas,
      pad, h-pad-size[1], ...size, ...eye, down, middle, WEB_DEPTH/2, 1e-6, hasWeb ? 1 : 0]));

    const p = enc.beginRenderPass({ label: 'dark matter columns', timestampWrites: timestampWrites && {
      querySet: timestampWrites.querySet, beginningOfPassWriteIndex: timestampWrites.beginningOfPassWriteIndex },
    colorAttachments: [{ view: this.target.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    if (this.drawn) {
      p.setPipeline(this.column);
      p.setBindGroup(0, dev.createBindGroup({ layout: this.column.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.uniform } }, { binding: 1, resource: { buffer: this.bodies! } }, { binding: 2, resource: { buffer: this.terms! } }] }));
      p.draw(4, this.drawn);
    }
    p.end();

    if (hasWeb) {
      const t = this.webTarget!, k = enc.beginRenderPass({ label: 'dark matter web', colorAttachments: [{ view: t.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
      k.setViewport(0, 0, w/down, h/down, 0, 1);
      k.setPipeline(this.webPipe);
      k.setBindGroup(0, dev.createBindGroup({ layout: this.webPipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.uniform } }, { binding: 7, resource: { buffer: this.web! } }] }));
      k.draw(4, scene.web!.count);
      k.end();
    }

    const pipes = this.pipelines(format);
    const tones = [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 3, resource: this.target.createView() },
      { binding: 4, resource: this.ramp.createView() }, { binding: 5, resource: this.sampler },
      { binding: 8, resource: (hasWeb ? this.webTarget! : this.blank).createView() }];
    const q = enc.beginRenderPass({ label: 'dark matter colour', timestampWrites: timestampWrites && {
      querySet: timestampWrites.querySet, endOfPassWriteIndex: timestampWrites.endOfPassWriteIndex },
    colorAttachments: [{ view, loadOp: only ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    const draw = (pipe: GPURenderPipeline, entries: GPUBindGroupEntry[]) => {
      q.setPipeline(pipe);
      q.setBindGroup(0, dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries }));
      q.draw(3);
    };
    if (!only && s.light < 1) {
      q.setBlendConstant([s.light, s.light, s.light, 1]);
      draw(pipes.dim, tones);
    }
    draw(pipes.tone, tones);
    if (s.legend) draw(pipes.legend, [tones[0]!, { binding: 6, resource: this.legend!.createView() }]);
    q.end();
  }

  /** Read back columns (solar masses per pc^2) of the last frame, for checks against bodyColumn. */
  async readColumns(): Promise<{ width: number; height: number; at: (x: number, y: number) => number }> {
    const t = this.target!, row = Math.ceil(8*t.width/256)*256;
    const buffer = this.device.createBuffer({ size: row*t.height, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: t }, { buffer, bytesPerRow: row }, [t.width, t.height]);
    this.device.queue.submit([enc.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const half = new Uint16Array(buffer.getMappedRange().slice(0)), { width, height } = t;
    buffer.destroy();
    const value = (h: number) => (h>>15 ? -1 : 1)*(h>>10 & 31 ? (1+(h&1023)/1024)*2**((h>>10&31)-15) : (h&1023)/1024*2**-14);
    return { width, height, at: (x, y) => value(half[(y*row/2)+4*x]!) };
  }

  destroy() {
    for (const x of [this.uniform, this.ramp, this.bodies, this.terms, this.target, this.legend, this.web, this.webTarget, this.blank]) x?.destroy();
  }
}

import wgsl from '../../shaders/photometric/dark-matter.wgsl?raw';
import { det3, type DarkBody, type Term } from '../physics/dark-matter';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, type CameraState } from '../../rosse-core/camera';
import { darkRamp, gasRamp, RAMP_SIZE } from '../observe/dark-matter-look';
import type { DarkScene } from '../scene/dark-matter-scene';
import { f32ToF16Bits } from '../types';
import { darkSettings, drawLegend, LEGEND_SIZE, type DarkObs } from '../observe/dark-matter-look';

const BODY_FLOATS = 20;
/** Column (solar masses per kpc^2) below which a quad ends: a thousandth of the galaxy range's low end or less. */
export const REACH_COLUMN = 300;

/** Closest approach, in body units, where the whole chord falls to `limit`. */
export function bodyReach(b: DarkBody, limit = REACH_COLUMN): number {
  const { map } = b, longest = 1/Math.min(...[0, 3, 6].map(i => Math.hypot(map[i]!, map[i+1]!, map[i+2]!)));
  const chord = (r: number) => b.scale*longest*b.terms.reduce((a, t) => a+t.w/(2*(t.s*t.s+r*r)**1.5), 0);
  let lo = 0, hi = Math.max(...b.terms.map(t => t.s));
  while (chord(hi) > limit && hi < 1e7) hi *= 2;
  for (let i = 0; i < 24; i++) { const r = (lo+hi)/2; if (chord(r) > limit) lo = r; else hi = r; }
  return hi;
}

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
    this.uniform = device.createBuffer({ label: 'dark matter view', size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.ramp = device.createTexture({ label: 'dark matter ramp', size: [RAMP_SIZE, 2], format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const texels = new Uint16Array(8*RAMP_SIZE);
    [darkRamp, gasRamp].forEach((f, row) => {
      for (let i = 0; i < RAMP_SIZE; i++)
        [...f(i/(RAMP_SIZE-1)), 1].forEach((v, c) => { texels[4*(row*RAMP_SIZE+i)+c] = f32ToF16Bits(v); });
    });
    device.queue.writeTexture({ texture: this.ramp }, texels, { bytesPerRow: 8*RAMP_SIZE }, [RAMP_SIZE, 2]);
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
    const { bodies } = scene, squared = scene.squared;
    const { first, data } = packTerms([...bodies, ...squared]);
    this.packed = new Float32Array(Math.max(1, bodies.length)*BODY_FLOATS);
    this.reach = Float32Array.from(bodies, b => bodyReach(b));
    bodies.forEach((b, i) => {
      const sq = squared[i]!;
      this.packed.set([0, 0, 0, this.reach[i]!, ...b.map.slice(0, 3), first.get(b.terms)!, ...b.map.slice(3, 6), b.terms.length,
        ...b.map.slice(6, 9), b.scale, first.get(sq.terms)!, sq.terms.length, scene.gas.has(i) ? 1 : 0, 0], i*BODY_FLOATS);
    });
    this.bodies?.destroy();
    this.terms?.destroy();
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    this.bodies = this.device.createBuffer({ label: 'dark matter bodies', size: this.packed.byteLength, usage });
    this.terms = this.device.createBuffer({ label: 'dark matter terms', size: data.byteLength, usage });
    this.device.queue.writeBuffer(this.terms, 0, data);
  }

  /** Eye-relative records in double precision, smallest bodies first so that faint columns add before bright ones. */
  private place(scene: DarkScene, camera: CameraState, squared: boolean) {
    const eye = cameraEye(camera).map(x => x*scene.kpcPerUnit), r = cameraRotationMatrix(camera), focal = cameraFocalPx(camera)*(camera.digitalZoom ?? 1);
    const out = this.packed, half = .5*Math.hypot(camera.width, camera.height)/focal;
    const sent = new Float32Array(out.length);
    let n = 0;
    scene.bodies.forEach((b, i) => {
      const o = i*BODY_FLOATS, c = b.centre.map((x, k) => x-eye[k]!), d = Math.hypot(...c);
      const fade = scene.fade?.(i, d, focal) ?? 1;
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
    return { r, focal };
  }

  encode(enc: GPUCommandEncoder, view: GPUTextureView, format: GPUTextureFormat, scene: DarkScene, camera: CameraState, obs: DarkObs,
    only: boolean, timestampWrites?: GPURenderPassTimestampWrites) {
    const dev = this.device, w = Math.max(64, Math.floor(camera.width)), h = Math.max(64, Math.floor(camera.height));
    const s = darkSettings(obs);
    this.setScene(scene);
    const { r, focal } = this.place(scene, camera, s.squared);
    if (this.target?.width !== w || this.target.height !== h) {
      this.target?.destroy();
      this.target = dev.createTexture({ label: 'dark matter columns', size: [w, h], format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    }
    const zoom = Math.max(1, h/900), size = LEGEND_SIZE.map(x => Math.round(x*zoom)) as [number, number];
    // A length bar holds at the distance of the scene's galaxy.
    const eye = cameraEye(camera), depth = Math.max(1e-3, Math.hypot(...eye)*scene.kpcPerUnit);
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
    const pad = Math.round(20*zoom);
    dev.queue.writeBuffer(this.uniform, 0, new Float32Array([r[0]!, r[1]!, r[2]!, focal, r[3]!, r[4]!, r[5]!, w/2, r[6]!, r[7]!, r[8]!, h/2,
      w, h, s.squared ? 1e-14 : 1e-6, s.squared ? 1 : 0, s.low, 1/Math.log1p(s.high/s.low), s.dark, s.squared ? 0 : s.gas,
      pad, h-pad-size[1], ...size]));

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

    const pipes = this.pipelines(format);
    const tones = [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 3, resource: this.target.createView() },
      { binding: 4, resource: this.ramp.createView() }, { binding: 5, resource: this.sampler }];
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

  destroy() {
    for (const x of [this.uniform, this.ramp, this.bodies, this.terms, this.target, this.legend]) x?.destroy();
  }
}

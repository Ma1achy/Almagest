/**
 * The first light on the graphics card: what it is made of, and its two uses. The plane: light in the picture's three bands behind everything, which the sky's shader adds under
 * the dust (sky-layers.wgsl first_light). The sheet: the map in false colours over the finished picture. Laws: first-light.wgsl; numbers: kinds/early/background/sky.ts; work: kinds/early/jobs.ts.
 *
 * Holds, and only while a band shows it (`held` says how much there is now): map of the sky 9.4 MB, bending 1.2 MB, polarisation 18.9 MB when asked for, patch 4.1 MB when asked for,
 * cluster 2.1 MB when asked for, slab 28 (near), 50 (middle) or 58 MB (far), tables 0.1 MB, plane 16 bytes for each four points of the picture (23 MB at 3024 x 1890).
 */
import { EARLY, PART, PIECE, BAKED, slabSize, type BakeAsk, type PatchAsk, type PieceAsk } from '../ask';
import type { Slab, Triple } from '../core';
import { AXIS, LAYER, LUT, MOTION, PATCH, PATCH_STEP, QUALITY, SLABS, T0, frameFor, ghzOf, lightTable, mapShare, motionWay, patchWay, polarise, slabFor, stepAt, szShape, unit, type V3 } from './sky';
import { opacity, zAt } from './far';
import type { FirstLightSettings } from './settings';
import type { Jobs } from '../../../engine/jobs';
import { f32ToF16Bits } from '../../../makers/galaxy/types';
import wgsl from './first-light.wgsl?raw';
import { logMessage } from '../../../core/messages';
import { computePipeline } from '../../../engine/gpu/pipelines';
import { retire } from '../../../engine/gpu/memory/retired';

/** Numbers of `View` in the shader, and bytes from one copy of it to the next. */
const RINGS = 1536, BEND = 384, FLOATS = 68, PACE = 512, HOME: Triple = [0, 0, 0];
/** The eye among the universe's axes: rows right, down, back; focal length in the picture's pixels; cMpc from home. */
export interface Eye { rows: readonly [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>]; focal: number; width: number; height: number; at: V3 }
interface Pool { size: number; sky?: GPUTexture; bend?: GPUTexture; spin?: GPUTexture; fine?: GPUTexture; hot?: GPUTexture; baked?: GPUTexture }
/** Rows of the plane made in one submit: about a million steps of the march. */
const STRIP = 32, STRIPS = 6;
const half = (v: ArrayLike<number>, scale: (i: number) => number): Uint16Array<ArrayBuffer> => { const o = new Uint16Array(v.length); for (let i = 0; i < v.length; i++) o[i] = f32ToF16Bits(v[i]! * scale(i)); return o; };

export class FirstLight {
  private readonly uniform: GPUBuffer; private readonly tables: GPUBuffer; private readonly none2: GPUTexture; private readonly none3: GPUTexture; private readonly none: GPUTexture;
  private pool: Pool = { size: 0 };
  private plane: GPUTexture | undefined; private draft: GPUTexture | undefined; private whole: GPUTexture | undefined;
  private made?: GPUShaderModule;
  /** Read by the compiler at first use: most pictures never need it. */
  private get module(): GPUShaderModule { return this.made ??= this.device.createShaderModule({ label: 'first light', code: wgsl }); }
  private pipe?: GPUComputePipeline; private asked = false;
  private readonly sheets = new Map<GPUTextureFormat, GPURenderPipeline>();
  private grain?: { texture: GPUTexture; mean: number; spread: number };
  private readonly there = new Set<string>(); private slabName = ''; private variance = 0; private readonly ripples: number[] = [];
  private seed = -1; private waves = ''; private key = ''; private row = 0; private version = 0;
  /** Pieces that the picture shows and that are not made yet. */
  missing = 0;
  /** Something is still to come: another frame is wanted. */
  pending = false;

  constructor(private readonly device: GPUDevice, private readonly renew: () => void) {
    const u = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    this.uniform = device.createBuffer({ label: 'first light view', size: PACE * (STRIPS + 1), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.tables = device.createBuffer({ label: 'first light tables', size: 16 * (LUT.size + 600), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.none2 = device.createTexture({ label: 'first light: none', size: [2, 1], format: 'rgba16float', usage: u });
    this.none3 = device.createTexture({ label: 'first light: no slab', size: [3, 3, 3], dimension: '3d', format: 'rgba16float', usage: u });
    this.none = device.createTexture({ label: 'first light: no plane', size: [1, 1], format: 'rgba32float', usage: u });
    device.queue.writeBuffer(this.tables, 16 * LUT.size, opacity.table);
  }
  /** What the sky's shader reads: one black point when no band shows it. */
  get view(): GPUTextureView { return (this.plane ?? this.none).createView(); }
  get held(): number { return this.pool.size + [this.draft, this.whole].reduce((a, t) => a + (t ? 16 * t.width * t.height : 0), 0); }

  /** Gives everything back: no band shows it. True when the plane went with it. */
  drop(): boolean {
    this.pending = false; this.missing = 0;
    if (!this.held) return false;
    retire(this.device, this.pool.sky, this.pool.bend, this.pool.spin, this.pool.fine, this.pool.hot, this.pool.baked, this.draft, this.whole);
    this.pool = { size: 0 }; this.plane = this.draft = this.whole = undefined; this.there.clear(); this.slabName = ''; this.key = ''; this.ripples.length = 0;
    return true;
  }
  private make(name: Exclude<keyof Pool, 'size'>, size: [number, number] | [number, number, number], format: GPUTextureFormat, bytes: number): GPUTexture {
    const old = this.pool[name]; if (old) return old;
    const t = this.device.createTexture({ label: `first light: ${name}`, size, dimension: size.length === 3 ? '3d' : '2d', format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.pool.size += size.reduce((a, b) => a * b, bytes); this.pool[name] = t; this.version++;
    return t;
  }
  private write(t: GPUTexture, data: Uint16Array<ArrayBuffer>, at: [number, number, number], size: [number, number, number], bytes: number) {
    this.device.queue.writeTexture({ texture: t, origin: at }, data, { bytesPerRow: bytes * size[0], rowsPerImage: size[1] }, size); this.version++;
  }

  /** Asks for what the picture lacks, and takes what has come. */
  private follow(jobs: Jobs, s: FirstLightSettings, eye: Eye, toGo: number, share: number) {
    if (s.seed !== this.seed) { this.drop(); this.seed = s.seed; }
    this.missing = 0;
    const seed = s.seed, wants = new Map<string, (made: Record<string, Float32Array>) => void>();
    const want = (name: string, job: string, data: object, priority: number, put: (made: Record<string, Float32Array>) => void) => {
      if (this.there.has(name)) return;
      const key = jobs.ask(EARLY, job, data, priority);
      if (jobs.hopeless(key)) return;
      if (priority >= 1) this.missing++;
      wants.set(key, made => { this.there.add(name); put(made); });
    };
    if (share > 0 || s.sheet) {
      const map = this.make('sky', [2 * RINGS, RINGS], 'r16float', 2);
      for (const p of piecesInView(eye, s.sheet === 'oval')) {
        const ask: PieceAsk = { seed, from: HOME, row: p.row, col: p.col };
        want(`sky ${p.row} ${p.col}`, 'sky', ask, 100 + p.near, m => this.write(map, half(m.v!, () => 1024), [p.col, p.row, 0], [PIECE.cols, PIECE.rows, 1], 2));
        if (s.polarised) {
          const spin = this.make('spin', [2 * RINGS, RINGS], 'rg16float', 4);
          want(`spin ${p.row} ${p.col}`, 'spin', ask, 50 + p.near, m => this.write(spin, half(m.v!, () => 65536), [p.col, p.row, 0], [PIECE.cols, PIECE.rows, 1], 4));
        }
      }
      // The bending moves points by three minutes of arc: it comes after them.
      want('bend', 'bend', { seed, from: HOME }, 2, m => this.write(this.make('bend', [2 * BEND, BEND], 'rg16float', 4), half(m.v!, () => 1), [0, 0, 0], [2 * BEND, BEND, 1], 4));
      if (s.patch) this.followPatch(want, seed);
      if (s.cluster) for (let row = 0; row < 540; row += 54) want(`cluster ${row}`, 'cluster', { row, rows: 54 }, 60, m => {
        const v = m.v!, two = new Float32Array(v.length / 2); for (let i = 0; i < two.length / 2; i++) { two[2 * i] = v[4 * i]!; two[2 * i + 1] = v[4 * i + 1]!; }
        this.write(this.make('hot', [960, 540], 'rg16float', 4), half(two, () => 1024), [0, row, 0], [960, 54, 1], 4);
      });
    }
    if (share < 1 && !s.sheet) {
      const name = slabFor(toGo), slab: Slab = { ...SLABS[name], axis: s.axis };
      const whole = JSON.stringify(slab);
      if (whole !== this.slabName) {
        retire(this.device, this.pool.baked);
        if (this.pool.baked) this.pool.size -= 8 * this.pool.baked.width * this.pool.baked.height * this.pool.baked.depthOrArrayLayers;
        delete this.pool.baked; this.slabName = whole; this.ripples.length = 0; this.variance = 0;
        for (const n of [...this.there]) if (n.startsWith('bake')) this.there.delete(n);
      }
      const [w, h] = slabSize(slab), depth = Math.ceil((LAYER.far + slab.dr - LAYER.near) / slab.dr), t = this.make('baked', [w, h, depth], 'rgba16float', 8);
      for (let j = 0; j < h; j += BAKED) for (let i = 0; i < w; i += BAKED) {
        const near = 40 * (1 - Math.hypot((i + BAKED / 2) / w - .5, (j + BAKED / 2) / h - .5)), ask: BakeAsk = { seed, slab, i, j };
        want(`bake ${i} ${j}`, 'bake', ask, 100 + near, m => {
          const a = Math.min(BAKED, w - i), b = Math.min(BAKED, h - j), v = m.v!, out = new Uint16Array(4 * a * b * depth), mid = Math.floor((LAYER.middle - LAYER.near) / slab.dr);
          for (let y = 0, q = 0; y < b; y++) for (let x = 0; x < a; x++) for (let z = 0; z < depth; z++, q += 3) {
            const o = 4 * ((z * b + y) * a + x); out[o] = f32ToF16Bits(v[q]! * 1024); out[o + 1] = f32ToF16Bits(v[q + 1]! * 64); out[o + 2] = f32ToF16Bits(v[q + 2]! * 16);
            if (z === mid) this.ripples.push(v[q + 1]!);
          }
          this.write(t, out, [i, j, 0], [a, b, depth], 8);
          const n = this.ripples.length, mean = this.ripples.reduce((p, r) => p + r, 0) / n; this.variance = this.ripples.reduce((p, r) => p + (r - mean) ** 2, 0) / n;
        });
      }
    }
    jobs.begin(EARLY);
    for (const d of jobs.take<Record<string, Float32Array>>(EARLY, 8e6)) wants.get(d.key)?.(d.made);
    this.pending = !jobs.idle(EARLY) || this.missing > 0 && wants.size > 0 && !jobs.idle(EARLY);
  }
  /** The patch comes in parts; Q and U need their neighbours, so they are worked out when all are there. */
  private potential?: Float32Array; private parts = 0;
  private followPatch(want: (name: string, job: string, data: object, priority: number, put: (made: Record<string, Float32Array>) => void) => void, seed: number) {
    const { w, h } = PATCH;
    if (!this.there.has('patch 0 0') && !this.potential) { this.potential = new Float32Array(2 * w * h); this.parts = 0; }
    for (let y = 0; y < h; y += PART.h) for (let x = 0; x < w; x += PART.w) want(`patch ${x} ${y}`, 'patch', { seed, from: HOME, axis: AXIS, x, y } satisfies PatchAsk, 55, m => {
      const p = this.potential ??= new Float32Array(2 * w * h);
      for (let r = 0; r < PART.h; r++) { p.set(m.t!.subarray(r * PART.w, (r + 1) * PART.w), (y + r) * w + x); p.set(m.e!.subarray(r * PART.w, (r + 1) * PART.w), w * h + (y + r) * w + x); }
      if (++this.parts < w * h / PART.w / PART.h) return;
      const e = p.subarray(w * h), q = polarise(e, w, h, PATCH_STEP), out = new Float32Array(4 * w * h);
      for (let i = 0; i < w * h; i++) { out[4 * i] = 1024 * p[i]!; out[4 * i + 1] = 65536 * q[2 * i]!; out[4 * i + 2] = 65536 * q[2 * i + 1]!; }
      this.write(this.make('fine', [w, h], 'rgba16float', 8), half(out, () => 1), [0, 0, 0], [w, h, 1], 8); this.potential = undefined;
    });
  }

  private floats(s: FirstLightSettings, eye: Eye, toGo: number, share: number, scale: number, waves: readonly number[]): Float32Array {
    const f = new Float32Array(FLOATS), [r, d, b] = eye.rows, F = frameFor(s.axis), slab = SLABS[slabFor(toGo)], put = (row: number, v: ArrayLike<number>, w: number) => { f.set([v[0]!, v[1]!, v[2]!, w], 4 * row); };
    const cam = F.map(a => a[0] * eye.at[0] + a[1] * eye.at[1] + a[2] * eye.at[2]), far = Math.hypot(...eye.at), zc = zAt(far), [tau, least, wide] = QUALITY[s.quality];
    put(0, r, eye.focal * scale); put(1, d, eye.width * scale / 2); put(2, b, eye.height * scale / 2);
    for (let i = 0; i < 3; i++) put(3 + i, F[i]!, cam[i]!);
    put(6, eye.at, LAYER.middle);
    f.set([slab.half[0], slab.half[1], slab.du, slab.dr], 28);
    f.set([LAYER.near, opacity.from, opacity.step, this.variance], 32);
    const rough = Math.min(1, 1 / (s.gain * Math.sqrt(this.variance) || 1));
    f.set([s.gain, rough, s.matched ? Math.max(s.matched, T0 * (1 + zc)) : T0 * (1 + zc), share], 36);
    f.set([stepAt(toGo) * wide, tau, least, this.pool.baked ? 1 : 0], 40);
    f.set([LUT.from, (LUT.to - LUT.from) / (LUT.size - 1), Number(this.there.has('bend')), Number(!!this.pool.fine && s.patch)], 44);
    put(12, motionWay(), s.motion && far < 1 ? MOTION.beta : 0);
    put(13, patchWay(AXIS, 479.5, 269.5), Number(!!this.pool.hot && s.cluster));
    f.set([...waves.map(um => szShape(ghzOf(um))), 16 / 60 * Math.PI / 180], 56);
    return f;
  }

  /**
   * Once a frame, before the picture. `waves`: um, as the eye there has them. `whole`: nothing may be left for a later frame. True: the plane is another texture now.
   */
  update(jobs: Jobs, s: FirstLightSettings, eye: Eye, waves: readonly number[], whole: boolean): boolean {
    const far = Math.hypot(...eye.at), ahead = unit(eye.at).reduce((a, x, i) => a + x * unit(s.axis)[i]!, 0), toGo = LAYER.middle - far * (far < 1 ? 1 : Math.max(0, ahead)), share = s.sheet ? 1 : mapShare(toGo);
    this.follow(jobs, s, eye, toGo, share);
    if (s.sheet) return this.unplane();
    if (!this.asked) {
      this.asked = true;
      computePipeline(this.device, 'first light', { label: 'first light', layout: 'auto', compute: { module: this.module, entryPoint: 'cs_plane' } }).then(p => { this.pipe = p; this.renew(); }, (e: unknown) => { console.error('The first light cannot be drawn.', e); logMessage('The first light cannot be drawn.', 'error'); });
    }
    if (!this.pipe) { this.pending = true; return false; }
    const names = [...waves, s.matched].join();
    if (names !== this.waves) { this.waves = names; this.device.queue.writeBuffer(this.tables, 0, lightTable(waves, s.matched)); }
    const key = [this.version, names, JSON.stringify(s), eye.width, eye.height, eye.focal, ...eye.at, ...eye.rows.flatMap(r => Array.from(r))].join();
    if (key !== this.key) { this.key = key; this.row = whole ? 0 : -1; }
    const before = this.plane;
    if (this.row < 0) {
      this.draft = this.sized(this.draft, Math.ceil(eye.width / 8), Math.ceil(eye.height / 8));
      this.run(this.draft, [0], this.draft.height, this.floats(s, eye, toGo, share, this.draft.width / eye.width, waves));
      this.plane = this.draft; this.row = 0; this.pending = true;
    } else {
      const w = Math.ceil(eye.width / 2), h = Math.ceil(eye.height / 2);
      if (this.row < h) {
        this.whole = this.sized(this.whole, w, h);
        const f = this.floats(s, eye, toGo, share, w / eye.width, waves);
        do { const rows = Array.from({ length: STRIPS }, (_, i) => this.row + i * STRIP).filter(r => r < h); this.run(this.whole, rows, STRIP, f); this.row += STRIPS * STRIP; } while (whole && this.row < h);
        if (this.row >= h) this.plane = this.whole; else this.pending = true;
      }
    }
    return this.plane !== before;
  }
  private unplane(): boolean { const had = !!this.plane; retire(this.device, this.draft, this.whole); this.plane = this.draft = this.whole = undefined; this.key = ''; return had; }
  private sized(t: GPUTexture | undefined, w: number, h: number): GPUTexture {
    if (t && t.width === w && t.height === h) return t;
    retire(this.device, t);
    return this.device.createTexture({ label: 'first light: plane', size: [w, h], format: 'rgba32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
  }
  private views() {
    const p = this.pool, flat = (t?: GPUTexture) => (t ?? this.none2).createView();
    return { uniform: this.uniform, tables: this.tables, sky: flat(p.sky), bend: flat(p.bend), spin: flat(p.spin), fine: flat(p.fine), hot: flat(p.hot), baked: (p.baked ?? this.none3).createView() };
  }
  private run(to: GPUTexture, rows: readonly number[], high: number, f: Float32Array) {
    const v = this.views(), pipe = this.pipe!, out = to.createView();
    rows.forEach((row, i) => {
      f[63] = row; // sheet.w
      const at = i * PACE;
      this.device.queue.writeBuffer(this.uniform, at, f as Float32Array<ArrayBuffer>);
      const enc = this.device.createCommandEncoder({ label: 'first light' }), pass = enc.beginComputePass({ label: 'first light' });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform, offset: at, size: 4 * FLOATS } }, { binding: 1, resource: { buffer: v.tables } }, { binding: 2, resource: v.sky }, { binding: 3, resource: v.bend },
        { binding: 5, resource: v.fine }, { binding: 6, resource: v.hot }, { binding: 7, resource: v.baked }, { binding: 8, resource: out }] }));
      pass.dispatchWorkgroups(Math.ceil(to.width / 8), Math.ceil(Math.min(high, to.height - row) / 8)); pass.end();
      // Each strip goes alone, so that no single piece of work holds the card; a map alone is short.
      this.device.queue.submit([enc.finish()]);
    });
  }

  /** The map in false colours, over the finished picture. */
  encodeSheet(enc: GPUCommandEncoder, target: GPUTextureView, format: GPUTextureFormat, s: FirstLightSettings, eye: Eye, waves: readonly number[]): void {
    let pipe = this.sheets.get(format);
    if (!pipe) this.sheets.set(format, pipe = this.device.createRenderPipeline({ label: 'first light sheet', layout: 'auto', vertex: { module: this.module, entryPoint: 'vs_full' }, fragment: { module: this.module, entryPoint: 'fs_sheet', targets: [{ format }] } }));
    const g = this.grain ??= this.makeGrain(), f = this.floats(s, eye, LAYER.middle, 1, 1, waves), v = this.views(), wide = Math.min(eye.width, 2 * eye.height);
    f.set([s.limit, Number(s.polarised && !!(this.pool.spin ?? this.pool.fine)), Number(s.sheet === 'oval'), 0], 60);
    f.set([g.mean, g.spread, 26 * Math.max(1, eye.width / 1920), wide], 64);
    const at = STRIPS * PACE;
    this.device.queue.writeBuffer(this.uniform, at, f as Float32Array<ArrayBuffer>);
    const pass = enc.beginRenderPass({ label: 'first light sheet', colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uniform, offset: at, size: 4 * FLOATS } }, { binding: 2, resource: v.sky }, { binding: 3, resource: v.bend }, { binding: 4, resource: v.spin },
      { binding: 5, resource: v.fine }, { binding: 6, resource: v.hot }, { binding: 9, resource: g.texture.createView() }] }));
    pass.draw(3); pass.end();
  }
  /** White noise blurred by .8 of a point, as the old sheet smears it; its mean and its spread once smeared over 26 points each way. */
  private makeGrain() {
    const n = 512, white = new Float32Array(n * n); let x = 2;
    for (let i = 0; i < white.length; i++) { x = Math.imul(x ^ x >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; let y = Math.imul(x ^ x >>> 12, 0x297a2d39); y ^= y >>> 15; white[i] = (y >>> 0) / 4294967296; }
    const w = [-3, -2, -1, 0, 1, 2, 3].map(a => Math.exp(-a * a / 1.28)), sum = w.reduce((a, b) => a + b, 0), blur = (from: Float32Array, dx: number, dy: number) => from.map((_, i) => { let t = 0; for (let a = -3; a <= 3; a++) t += w[a + 3]! * from[((i / n | 0) + a * dy + n) % n * n + (i % n + a * dx + n) % n]!; return t / sum; });
    const soft = blur(blur(white, 1, 0), 0, 1), smeared: number[] = [];
    for (let i = 0; i < 4096; i++) { let t = 0, k = 0; for (let a = -25; a <= 25; a++) { const g = (1 - Math.abs(a) / 26) * (a ? 1 : 2); t += g * soft[(i * 61 % n) * n + (i * 7 + a + n) % n]!; k += g; } smeared.push(t / k); }
    const mean = smeared.reduce((a, b) => a + b, 0) / smeared.length, spread = Math.sqrt(smeared.reduce((a, b) => a + (b - mean) ** 2, 0) / smeared.length);
    const texture = this.device.createTexture({ label: 'first light: grain', size: [n, n], format: 'r16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.device.queue.writeTexture({ texture }, half(soft, () => 1), { bytesPerRow: 2 * n }, [n, n]);
    return { texture, mean, spread };
  }
}

/** Pieces of the map that the picture touches, the middle first. */
export function piecesInView(eye: Eye, all: boolean): { row: number; col: number; near: number }[] {
  const out: { row: number; col: number; near: number }[] = [], ahead = eye.rows[2], corner = Math.atan(Math.hypot(eye.width, eye.height) / 2 / eye.focal), far = Math.hypot(...eye.at);
  for (let row = 0; row < RINGS; row += PIECE.rows) for (let col = 0; col < 2 * RINGS; col += PIECE.cols) {
    let least = Infinity;
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) {
      const th = Math.PI * (1 - (row + a * PIECE.rows / 4) / RINGS), p = Math.PI * (col + b * PIECE.cols / 4) / RINGS, d: V3 = [Math.sin(th) * Math.cos(p), Math.sin(th) * Math.sin(p), Math.cos(th)];
      // the way from the eye to where that direction from home meets the layer
      const q = far > 0 ? unit(d.map((x, i) => x * LAYER.middle - eye.at[i]!)) : d;
      least = Math.min(least, Math.acos(Math.min(1, Math.max(-1, -(q[0] * ahead[0]! + q[1] * ahead[1]! + q[2] * ahead[2]!)))));
    }
    // points of the edges stand four degrees apart at most
    if (all || least < corner + .07) out.push({ row, col, near: 40 * (1 - least / Math.PI) });
  }
  return out.sort((a, b) => b.near - a.near);
}

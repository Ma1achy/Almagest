/**
 * Closure pages inside a galaxy (closure.ts has the distant camera's). Dust
 * nearer than `near` is marched every frame. Everything beyond it is read
 * from depth shells, each marched with nothing in front of it and stored by
 * direction for a camera of its own. A shell's next copy is marched a band of
 * rows a frame, for the camera predicted at the middle of its use; the farther
 * a shell, the longer a copy lasts. Shaders: dust-shells.wgsl; the marching is
 * the split kernels' own, limited to a shell (u_acc.range, u_acc.until).
 *
 * Two shells of different age are cut by spheres about different points. The
 * join belongs to the farther one: the nearer is marched up to it, and is
 * replaced whenever it is. Every shell has its own life beside that: as long as
 * the copy shown can serve, cut so that one ends where the farther one's ends.
 *
 * The radii are fixed. In fast flight the shells too near to last are left out
 * and the live march runs on to the first one kept.
 */
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../rosse-core/camera';
import { extrapolateCamera, PLANE_FORMATS, writeObsCamera, type ClosureOptions, type Disc } from './closure';

const SHELLS_MAX = 8;
const HISTORY = 8;
/** What a texel of a shell is stored in, and its bytes: light, column, distances. The words of the shader's pack_main follow this order. */
const STORES: readonly (readonly [GPUTextureFormat, number])[] = [['rgb9e5ufloat', 4], ['r16float', 2], ['rgba8unorm', 4]];
const TEXEL = STORES.reduce((n, [, size]) => n + size, 0);
const QUICK = 0.5;      // image size of the copies made in one frame when there are none to use, marched at today's step
const QUICK_SCALE = 0.8; // wider than others: the motion after a start is not known yet
const QUICK_FRAMES = 12; // and how soon full ones have taken their place
const STILL = 32;       // frames a held camera takes to prepare its own
const CUT = 0.6;        // radians in one frame that are a new view, not a turn
const LEAST = 5;         // frames: no copy is made faster than this unless it is used up sooner at this speed, or a frame's work has no bound
const EASED = 24;        // the same for one that only drifted farther than the speed now allows
const LOST = 8;          // the same for a copy a turn has left behind: only the rays it lacks are marched meanwhile
const WORN = 1.4;       // most use of a copy (age) planned for
const SLACK = 1.08;     // a frame or so more than planned is no reason to begin anew
const LATE = 0.3;       // and what may be added to it while the next is waited for
const CATCH = 4;         // frames a copy that missed its day is spread over
const EDGE = 4;          // rows past its own a slice needs: the tent takes one, the search for nebulae four
const FINE_REACH = 4.7;  // times `near`: how far the live march goes in steps of nearStep
const TURN = 16;        // frames a copy should last in a turn: it is made wider for that
const CAM = 12, SHELL = CAM + 4, HEAD = CAM + 4 + 4 + 4 + 4;
const U_FLOATS = HEAD + SHELL * SHELLS_MAX;

export interface ShellHost {
  code: string;
  marchBg: (obs: GPUBuffer, acc: GPUBuffer, froxel: GPUTexture, out: GPUTexture[], prev: GPUTexture[]) => GPUBindGroup;
  froxelBg: (obs: GPUBuffer, acc: GPUBuffer, froxel: GPUTexture) => GPUBindGroup;
  froxelPipe: GPUComputePipeline;
  /** The split kernels over rows [y0, y0 + rows) of a plane `width` wide. */
  march: (pass: GPUComputePassEncoder, bg: GPUBindGroup, y0: number, rows: number, width: number, walk: boolean) => void;
  mean: GPUTexture[]; half: GPUTexture[]; depth: GPUTexture;
  frameFroxel: GPUTexture; frameFroxelBg: GPUBindGroup; frameObs: GPUBuffer;
  froxelTile: number;
  /** This frame's point of the sample sequence. */
  jitter: (i: number) => [number, number, number];
}

/** Inner radii of n shells from `near` outwards, the last nearer than `far` and running to infinity, in equal ratios: motion inside a shell then spreads less the farther it is. */
export const shellRadii = (near: number, n: number, far = 6): number[] => Array.from({ length: n }, (_, j) => near * (far / near) ** (j / n));
/** The first of equal parts of `left` frames, each of about `span`: up to a third longer, so that none is much shorter. */
const cut = (left: number, span: number) => Math.ceil(left / Math.max(1, Math.min(Math.ceil(left / span - 0.35), Math.floor(left / Math.max(2, 0.6 * span)))));

/** On its way out of the galaxy the camera's rays no longer start at one eye: no shells then. */
const away = (c: CameraState) => cameraFrame(c).shift !== 0;

// What a ray of the dust walk costs: a constant, and more the longer it runs through the dust layer, as its steps grow with distance: counted in lengths of
// `layer` and of the way there. Fitted to GPU times of 160 frames' slices at the Sun (tools/closure-cache/split.js): off by a quarter on average.
export const ROW_COST = { dust: 20, power: 0.7, layer: 0.02, near: 0.1 }; // the last two in a disc's own units
/** What the rows of a copy cost, summed from the top in 64 parts, in pictures without dust: seen from inside a disc a few rows hold most of the dust. The shell is what lies between r0 and r1 from the camera. */
export function rowCosts(camera: CameraState, scale: number, r0: number, r1: number, discs: readonly Disc[], cost = ROW_COST): number[] {
  const m = cameraRotationMatrix(camera), eye = cameraFrame(camera).eye, focal = cameraFocalPx(camera) * scale, Y = 64, X = 8, T = 10, sum = [0], q = (r1 / r0) ** (1 / T);
  const layers = discs.map(g => { const n = g.rotation.slice(6, 9), dot = (a: readonly number[]) => a.reduce((t, x, i) => t + x * n[i]!, 0); return { dot, z: dot(eye.map((x, i) => x - g.centre[i]!)), h: cost.layer * g.scale, t: cost.near * g.scale }; });
  for (let y = 0; y < Y; y++) {
    let c = 0;
    for (let x = 0; x < X; x++) {
      const u = ((x + 0.5) / X - 0.5) * camera.width / focal, v = ((y + 0.5) / Y - 0.5) * camera.height / focal, l = 1 / Math.hypot(u, v, 1);
      const d = [0, 1, 2].map(i => (m[i]! * u + m[3 + i]! * v - m[6 + i]!) * l);
      let w = 0;
      for (const g of layers) { const k = g.dot(d); for (let i = 0, a = r0; i < T; i++, a *= q) { const t = a * Math.sqrt(q); w += Math.exp(-Math.abs(g.z + k * t) / g.h) * a * (q - 1) / (t + g.t); } }
      c += 1 + cost.dust * w ** cost.power;
    }
    sum.push(sum[y]! + c / X / Y);
  }
  return sum;
}
/** The rows of `high`, an even number, that cost `want` together. */
export function rowsTo(sum: readonly number[], want: number, high: number): number {
  const Y = sum.length - 1; let at = 0;
  if (want >= sum[Y]! * (1 - 1e-9)) return high;
  while (at < Y - 1 && sum[at + 1]! < want) at++;
  return Math.min(high, 2 * Math.round(high * (at + (want - sum[at]!) / Math.max(sum[at + 1]! - sum[at]!, 1e-30)) / Y / 2));
}

const costTo = (sum: readonly number[], y: number, high: number): number => { const Y = sum.length - 1, q = Math.min(Y, y / high * Y), i = Math.min(Y - 1, Math.floor(q)); return sum[i]! + (q - i) * (sum[i + 1]! - sum[i]!); };

/** Travel against its distance a copy may be used up to when the eye moves `step` a frame: the farther it moves, the less a shift of the
 * dust is seen in the change between frames, and the more is lost by marching a longer live part in its place. */
export const travelLimit = (o: ClosureOptions, step: number): number => Math.max(o.fastTravel, Math.min(o.mostTravel, o.fastTravel * (step / (o.near * o.easeStep)) ** o.easePower));

const stepOf = (o: ClosureOptions, j: number) => o.shellSteps[Math.min(j, o.shellSteps.length - 1)] ?? 1;

/** One stored copy of a shell. */
interface Copy { camera: CameraState | null; layer: number; /** Image scale: below 1 it is wider than the frame. */ scale: number;
  /** Travel against the shell's distance it was made for. */
  travel: number;
  /** Use (age) up to which its next is planned: past its own reach, but within the limit at that speed. */
  worn: number;
  /** Part of the store it fills, each way. */
  part: number;
  /** Made at a cold start, to be replaced as soon as can be. */
  quick?: boolean }
interface Shell { radius: number; front: Copy; back: Copy; /** The frame from which `back` is shown. */ due: number; /** Frames it is then shown for. */ use: number; /** It is marched up to the next shell's copy under way, and so shown only with that one. */ paired: boolean;
  /** Rows marched, of how many, and what they cost, summed (rowCosts), with what is spent of it. */ at: number; high: number; sum: number[]; spent: number;
  /** Frames worked on, of those planned. */ done: number; slices: number;  pitch: number;
  obs: GPUBuffer; acc: GPUBuffer; accFroxel: GPUBuffer; froxel: GPUTexture; packU: GPUBuffer; tileU: GPUBuffer; tileBg: GPUBindGroup;
  /** The last rows of the slice before, as marched: the next needs them too. */ kept: GPUTexture[];
  march: GPUBindGroup; light: GPUBindGroup; pack: GPUBindGroup }

export class ClosureShells {
  readonly shown: GPUTexture[];
  /** The scene's discs: rotation (rows, the last its normal), scale and centre. */
  discs: Disc[] = [];
  readonly stats = { frames: 0, whole: 0, pages: 0, fills: 0, points: 1, slices: 0, first: 0 };
  readonly shells: Shell[];
  private history: CameraState[] = [];
  private key = '';
  /** Frames counted, and whether the copies under way belong to one plan. */
  private clock = 0; private planned = false;
  private scale = 1;
  /** The last frame that began with a copy due and not whole. */
  private missed = -1;
  /** What the last frame marched of the copies, in units of rowCosts. */
  load = 0;
  /** The nearest shell kept at this speed, and the travel against its distance a copy may have. */
  private travel: number; private limit = 0;
  private readonly n: number;
  private readonly tex: GPUTexture[];
  private readonly tiles: GPUTexture; // what each 8 x 8 texels of them hold (tile_main)
  private readonly words: GPUBuffer; // the rows just packed, on their way to a store: every shell's in turn
  private readonly accNear: GPUBuffer; private readonly accFill: GPUBuffer; private readonly readU: GPUBuffer;
  private readonly nearBg: GPUBindGroup; private readonly fillBg: GPUBindGroup;
  private readonly packPipe: GPUComputePipeline; private readonly coverPipe: GPUComputePipeline; private readonly readPipe: GPUComputePipeline; private readonly tentPipe: GPUComputePipeline; private readonly tilePipe: GPUComputePipeline;
  private readonly readBg0: GPUBindGroup; private readonly readBg1: GPUBindGroup; private readonly coverBg: GPUBindGroup[]; private readonly tentBg: GPUBindGroup[]; private readonly tileBg: GPUBindGroup;

  constructor(private readonly dev: GPUDevice, private readonly w: number, private readonly h: number, private readonly host: ShellHost, readonly options: ClosureOptions) {
    this.travel = options.maxTravel; this.limit = options.fastTravel;
    const n = this.n = Math.min(SHELLS_MAX, Math.max(1, options.shells));
    const uniform = (size: number) => dev.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const use = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
    this.shown = PLANE_FORMATS.map((format, i) => dev.createTexture({ label: `dust planes ${i}`, size: [w, h], format, usage: use | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC }));
    this.tex = STORES.map(([format]) => dev.createTexture({ label: `shell ${format}`, format, size: [w, h, 2 * n], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }));
    this.tiles = dev.createTexture({ label: 'shell tiles', format: 'r32uint', size: [Math.ceil(w / 8), Math.ceil(h / 8), 2 * n], usage: use });
    const [a, b, c] = host.jitter(0), T = host.froxelTile;
    const acc = (tile: number, step: number, walk: number[], part = 0) => { const x = uniform(80); dev.queue.writeBuffer(x, 0, Float32Array.of(a, b, c, 1, 0.12, step, tile, part, ...new Array<number>(8).fill(0), ...walk)); return x; };
    this.accNear = acc(T, options.nearStep, options.walkNear); this.accFill = acc(T, options.walkFill.length ? 1 : options.nearStep, options.walkFill, -1); this.readU = uniform(U_FLOATS * 4);
    const module = dev.createShaderModule({ code: host.code, label: 'dust shells' });
    const pipe = (entryPoint: string) => dev.createComputePipeline({ layout: 'auto', compute: { module, entryPoint } });
    this.packPipe = pipe('pack_main'); this.coverPipe = pipe('cover'); this.readPipe = pipe('draw_frame'); this.tentPipe = pipe('near_main'); this.tilePipe = pipe('tile_main');
    const bg = (layout: GPUBindGroupLayout, e: [number, GPUBindingResource][]) => dev.createBindGroup({ layout, entries: e.map(([binding, resource]) => ({ binding, resource })) });
    const views = (first: number, t: GPUTexture[]) => t.map((x, i): [number, GPUBindingResource] => [first + i, x.createView()]);
    const F = host.frameFroxel;
    this.words = dev.createBuffer({ label: 'shell texels', size: TEXEL * Math.ceil(w / 128) * 128 * this.bandRows(h, options.minFrames), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    this.shells = Array.from({ length: n }, (_, j) => {
      const pitch = Math.ceil(w / 128) * 128, copy = (i: number): Copy => ({ camera: null, layer: 2 * j + i, scale: 1, travel: options.maxTravel, worn: 1, part: 1 });
      const obs = uniform(304), x = acc(T, 1, options.walkFill), accFroxel = acc(T, 1, []), packU = uniform(U_FLOATS * 4), tileU = uniform(U_FLOATS * 4);
      const froxel = dev.createTexture({ label: 'shell froxel', dimension: '3d', format: 'rgba16float', size: [F.width, F.height, F.depthOrArrayLayers], usage: use });
      return { radius: 0, front: copy(0), back: copy(1), due: 0, use: 1, paired: false, at: 0, high: 1, sum: [0, 1], spent: 0, done: 0, slices: 1, pitch, obs, acc: x, accFroxel, froxel, packU, tileU, kept: [...host.mean, host.depth].map(t => dev.createTexture({ label: 'shell slice edge', format: t.format, size: [w, 2 * EDGE], usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST })), tileBg: bg(this.tilePipe.getBindGroupLayout(0), [[0, { buffer: tileU }]]),
        march: host.marchBg(obs, x, froxel, host.mean, host.half), light: host.froxelBg(obs, accFroxel, froxel),
        pack: bg(this.packPipe.getBindGroupLayout(0), [[0, { buffer: packU }], ...views(1, [...host.mean, host.depth]), [5, { buffer: this.words }]]) };
    });
    this.nearBg = host.marchBg(host.frameObs, this.accNear, F, host.mean, host.half);
    this.fillBg = host.marchBg(host.frameObs, this.accFill, F, host.mean, this.shown);
    this.readBg0 = bg(this.readPipe.getBindGroupLayout(0), [[0, { buffer: this.readU }], ...views(1, host.half)]);
    this.tentBg = [bg(this.tentPipe.getBindGroupLayout(0), [[0, { buffer: this.readU }], ...views(1, host.mean)]), bg(this.tentPipe.getBindGroupLayout(1), views(7, host.half))];
    const linear = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.readBg1 = bg(this.readPipe.getBindGroupLayout(1), [...this.tex.map((t, i): [number, GPUBindingResource] => [i, t.createView({ dimension: '2d-array' })]), [3, this.tiles.createView({ dimension: '2d-array' })], [6, linear], ...views(7, this.shown), ...views(10, host.mean)]);
    this.tileBg = bg(this.tilePipe.getBindGroupLayout(1), [...this.tex.map((t, i): [number, GPUBindingResource] => [i, t.createView({ dimension: '2d-array' })]), [4, this.tiles.createView({ dimension: '2d-array' })]]);
    this.coverBg = [bg(this.coverPipe.getBindGroupLayout(0), [[0, { buffer: this.readU }]]), bg(this.coverPipe.getBindGroupLayout(1), [[9, this.shown[2]!.createView()]])];
  }

  /** Rows a slice marches. */
  private bandRows(h: number, slices: number): number { return 2 * Math.ceil(h / slices / 2); }
  /** Bytes of the stores, the planes and the buffers between them. */
  get bytes(): number {
    return 32 * this.w * this.h + this.tex.reduce((s, t, i) => s + STORES[i % STORES.length]![1] * t.width * t.height * t.depthOrArrayLayers, 0)
      + this.words.size + 4 * this.tiles.width * this.tiles.height * 2 * this.n + this.shells.reduce((s, x) => s + 8 * x.froxel.width * x.froxel.height * x.froxel.depthOrArrayLayers + 96 * this.w * EDGE, 0);
  }
  destroy(): void {
    for (const t of [...this.shown, ...this.tex, this.tiles, ...this.shells.flatMap(s => [s.froxel, ...s.kept])]) t.destroy();
    for (const b of [this.accNear, this.accFill, this.readU, this.words, ...this.shells.flatMap(s => [s.obs, s.acc, s.accFroxel, s.packU, s.tileU])]) b.destroy();
  }
  reset(): void { for (const s of this.shells) s.front.camera = s.back.camera = null; this.history = []; this.planned = false; }
  note(camera: CameraState): void {
    this.history.push(structuredClone(camera));
    if (this.history.length > HISTORY + 1) this.history.shift();
  }

  /** After a sudden change of speed only the last frame tells where the camera goes; after a jump or a cut, nothing does. */
  private forget(camera: CameraState): void {
    const last = this.history.at(-1), first = this.history[0], n = this.history.length - 1;
    if (!last || !first) return;
    const step = (a: CameraState, b: CameraState) => { const x = cameraFrame(a).eye, y = cameraFrame(b).eye; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
    const now = step(last, camera), mean = step(first, last) / Math.max(n, 1), rim = shellRadii(this.options.near, this.n, this.options.farthest)[this.n - 1]!;
    if (now > 2 * this.options.fastTravel * rim / this.options.shellFrames || this.turn(last, camera) > CUT) { this.history = []; return; }
    if (n < 1) return;
    // The copies under way are for places the camera will not reach.
    if (now > 2 * mean + 1e-9 || mean > 2 * now + 1e-9) { this.history = [last]; this.planned = false; return; }
    // Nor those a turn, begun or ended since, takes it past.
    const from = Math.min(n, 3), lately = this.history[n + 1 - from]!;
    if (this.planned && this.shells.some(s => s.back.camera && s.at < s.high && this.turned(s.back, extrapolateCamera(lately, camera, Math.max(1, s.due - this.clock) / from)) > 2)) { this.history = [last]; this.planned = false; }
  }
  /** Frames at the mean speed of the history (`ahead` goes on at that) that take the eye as far as the next k will, when it goes on slowing as it has: a copy aimed ahead at full speed would lie where the eye never comes. */
  private braked(k: number): number {
    const h = this.history, n = h.length - 2; if (n < 1) return k;
    const now = this.pace(h[n]!, h[n + 1]!), q = Math.pow(now / Math.max(this.pace(h[0]!, h[1]!), 1e-12), 1 / n), mean = this.pace(h[0]!, h[n + 1]!) / (n + 1);
    return q < 0.99 ? Math.min(k, now / Math.max(mean, 1e-12) * q * (1 - Math.pow(q, k)) / (1 - q)) : k;
  }
  /**
   * Way between two eyes as the picture at `b` sees it: what lies in the direction of the way stays in its place, so only the part across the view
   * counts, at the corner or side where it is largest. No less than half of the way: what is flown at grows, and a copy only has the texels it was made with.
   */
  private pace(a: CameraState, b: CameraState): number {
    const x = cameraFrame(a).eye, y = cameraFrame(b).eye, m = cameraRotationMatrix(b), f = cameraFocalPx(b), w = [0, 1, 2].map(i => y[i]! - x[i]!), l = Math.hypot(...w);
    if (!l) return 0;
    let most = 0.5;
    for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
      const d = [0, 1, 2].map(i => m[i]! * u * b.width / 2 / f + m[3 + i]! * v * b.height / 2 / f - m[6 + i]!), along = (d[0]! * w[0]! + d[1]! * w[1]! + d[2]! * w[2]!) / l / Math.hypot(...d);
      most = Math.max(most, Math.sqrt(Math.max(0, 1 - along * along)));
    }
    return l * most;
  }
  /** The copy shown will still do at `b`. */
  private calm(s: Shell, b: CameraState): boolean { const f = s.front; return !!f.camera && !f.quick && this.holds(s, b) && this.age(f, b, s.radius, 0.3) <= f.worn; }
  /** How far a copy is used up at `b`: 1 is the end of its life. Travel against its distance (in fast flight more is allowed), turn against what its rim holds. */
  private age(copy: Pick<Copy, 'camera' | 'scale' | 'travel'>, b: CameraState, radius: number, turn = 1): number {
    const a = copy.camera!;
    const rim = (1 / copy.scale - 1) * b.width / 2 / cameraFocalPx(b);
    return Math.max(this.pace(a, b) / (Math.max(copy.travel, this.travel) * radius), turn * this.turn(a, b) / Math.max(rim, 1e-6),
      Math.abs(Math.log(cameraFocalPx(a) / cameraFocalPx(b))) / this.options.maxZoom);
  }
  /** Turn from a copy's camera against what its rim holds. */
  private turned(copy: Copy, b: CameraState): number { return this.turn(copy.camera!, b) / Math.max((1 / copy.scale - 1) * b.width / 2 / cameraFocalPx(b), 1e-6); }
  /** Turn between two cameras as the picture sees it, in radians at its edge. */
  private turn(a: CameraState, b: CameraState): number {
    const p = cameraRotationMatrix(a), q = cameraRotationMatrix(b), d = (i: number) => Math.hypot(p[i]! - q[i]!, p[i + 1]! - q[i + 1]!, p[i + 2]! - q[i + 2]!);
    return d(6) + 0.5 * d(0);
  }

  private uniforms(to: GPUBuffer, now: CameraState, obs: Float32Array, first: number, copy: (s: Shell) => Copy, rows = [0, 0, 0, 0], whole = false): void {
    const f = new Float32Array(U_FLOATS), u = new Uint32Array(f.buffer), eye = cameraFrame(now).eye;
    const row = (c: CameraState, s: number, part = 1) => { const r = cameraRotationMatrix(c); return [r[0]!, r[1]!, r[2]!, c.width / 2 * part, r[3]!, r[4]!, r[5]!, c.height / 2 * part, r[6]!, r[7]!, r[8]!, cameraFocalPx(c) * s * part]; };
    f.set(row(now, 1));
    f.set([obs[36]!, obs[37]!, obs[38]!, obs[29]!], CAM);
    u.set([this.w, this.h, this.n, 0, first, 0, whole ? 1 : 0, 0], CAM + 4);
    u.set(rows, CAM + 12);
    this.shells.forEach((s, j) => {
      const c = copy(s), at = HEAD + SHELL * j;
      if (!c.camera) return;
      const e = cameraFrame(c.camera).eye;
      f.set(row(c.camera, c.scale, c.part), at); f.set([eye[0] - e[0], eye[1] - e[1], eye[2] - e[2], s.radius], at + CAM);
      u[CAM + 9]! |= (c.layer & 1) << j;
    });
    this.dev.queue.writeBuffer(to, 0, f);
  }
  /** The sphere at which the last shell ends: the host galaxy's edge. All zeros: it runs to infinity. */
  private edge(): number[] { const host = this.discs[0], r = this.options.edge; return r > 0 && host ? [...host.centre, r * host.scale] : [0, 0, 0, 0]; }
  /** Begin the next copy of shell j for `camera`; `behind` is the copy of the next shell that will be shown with it. */
  private start(j: number, camera: CameraState, slices: number, behind: Copy | null, obs: Float32Array, k = this.options.shellScale, part = 1, quick = false): void {
    const s = this.shells[j]!, q = this.dev.queue, o = obs.slice(), eye = cameraFrame(camera).eye;
    s.back.camera = structuredClone(camera); s.back.scale = k; s.back.travel = this.travel; s.back.worn = this.worn(); s.back.part = part; s.back.quick = quick; s.slices = slices; s.done = 0;
    s.at = s.spent = 0; s.high = Math.min(this.h, 2 * Math.ceil(this.h * part / 2)); s.paired = !!behind?.camera && behind === this.shells[j + 1]?.back;
    s.sum = rowCosts(camera, k, s.radius, this.shells[j + 1]?.radius ?? 2 * this.options.farthest, this.discs).map(x => x * part * part);
    writeObsCamera(o, camera);
    o[11]! *= k; o[49]! *= k;
    if (part < 1) for (const i of [3, 7, 11, 49]) o[i]! *= part;
    q.writeBuffer(s.obs, 0, o.buffer as ArrayBuffer, o.byteOffset, o.byteLength);
    q.writeBuffer(s.acc, 20, Float32Array.of(quick ? 1 : Math.min(1, Math.max(stepOf(this.options, j), 1 / (this.options.shellWork * slices)))));
    q.writeBuffer(s.acc, 32, Float32Array.of(...eye, -s.radius, ...(behind?.camera ? [...cameraFrame(behind.camera).eye, this.shells[j + 1]!.radius] : this.edge())));
  }
  private made(s: Shell): boolean { return !!s.back.camera && s.at >= s.high; }
  /**
   * March the next rows of the copies under way. A frame's work goes to the copy due soonest, then to the next: a few rows of every copy each frame
   * would pay each time for setting a march up. The pace is the least at which every copy, and those of the same shells after it, are done when due.
   */
  private build(enc: GPUCommandEncoder, vt: GPUBindGroup, camera: CameraState, obs: Float32Array): void {
    const cap = Math.floor(this.words.size / TEXEL), under = this.shells.filter(s => s.back.camera), rest = (s: Shell) => s.at < s.high ? s.sum.at(-1)! - s.spent : 0;
    const busy = this.shells.map((s, j) => [s, j] as const).filter(([s]) => s.back.camera && s.at < s.high);
    if (this.planned) busy.sort(([a, i], [b, j]) => a.due - b.due || j - i);
    // A copy that is done counts too, for the one after it: left out, the pace would fall and have to catch up.
    // Never more than each evenly up to its own day would take: what a copy after the next will cost is a guess, and high just after a sudden change.
    // One that is late is spread over a few frames more: until it is there the old one is read on (waits).
    const left = (s: Shell) => s.due > this.clock ? s.due - this.clock : Math.max(1, s.due + CATCH - this.clock);
    const pace = Math.min(under.reduce((n, s) => n + rest(s) / left(s), 0), Math.max(0, ...under.map(last => under.reduce((n, s) => s.due > last.due ? n : n + rest(s) + (last.due - s.due) * s.sum.at(-1)! / Math.max(1, s.use), 0) / left(last))));
    this.load = 0;
    for (const [s, j] of busy) {
      const give = this.planned ? Math.min(rest(s), pace - this.load) : rest(s) / Math.max(1, s.slices - s.done);
      if (!(give > 0)) continue;
      const y0 = s.at, y1 = Math.min(rowsTo(s.sum, s.spent + give, s.high), y0 + 2 * Math.floor(cap / s.pitch / 2)), rows = y1 - y0;
      s.done++; s.spent += give;
      if (rows <= 0) continue;
      this.load += give; s.at = y1; s.spent = Math.min(s.spent, costTo(s.sum, y1 + 2, s.high)); // the buffer may have held fewer
      const wide = Math.ceil(this.w * s.back.part), planes = [...this.host.mean, this.host.depth];
      // The rows at its edges are marched once: those the slice before needed too are kept from it.
      const strip = (y: number, back: boolean) => { const from = Math.max(0, y - EDGE), rows = Math.min(s.high, y + EDGE) - from;
        planes.forEach((texture, i) => { const kept = { texture: s.kept[i]! }, plane = { texture, origin: [0, from] }; enc.copyTextureToTexture(back ? kept : plane, back ? plane : kept, [wide, rows]); }); };
      let pass = enc.beginComputePass();
      if (y0 === 0) {
        pass.setPipeline(this.host.froxelPipe); pass.setBindGroup(0, s.light); pass.setBindGroup(1, vt);
        pass.dispatchWorkgroups(Math.ceil(s.froxel.width / 8), Math.ceil(s.froxel.height / 8), s.froxel.depthOrArrayLayers);
      }
      const a = y0 ? Math.min(s.high, y0 + EDGE) : 0, b = Math.min(s.high, y1 + EDGE);
      if (b > a) this.host.march(pass, s.march, a, b - a, wide, this.options.walkFill.length > 0);
      pass.end();
      if (y0) strip(y0, true);
      if (y1 < s.high) strip(y1, false);
      this.uniforms(s.packU, camera, obs, 0, x => x.back, [y0, rows, j, s.pitch]);
      pass = enc.beginComputePass(); pass.setPipeline(this.packPipe); pass.setBindGroup(0, s.pack);
      pass.dispatchWorkgroups(Math.ceil(wide / 8), Math.ceil(rows / 8));
      pass.end();
      let at = 0;
      STORES.forEach(([, size], i) => {
        enc.copyBufferToTexture({ buffer: this.words, offset: at * rows * s.pitch, bytesPerRow: s.pitch * size, rowsPerImage: rows }, { texture: this.tex[i]!, origin: [0, y0, s.back.layer] }, [wide, rows, 1]);
        at += size;
      });
      // The tiles whose texels, and the two beyond them, are all there.
      const whole = (y: number) => y >= s.high ? Math.ceil(s.high / 8) : Math.max(0, Math.floor((y - 2) / 8)), t0 = y0 ? whole(y0) : 0, t1 = whole(y1);
      if (t1 > t0) {
        this.uniforms(s.tileU, camera, obs, 0, x => x.back, [t0, t1 - t0, s.back.layer, s.high]);
        const sum = enc.beginComputePass(); sum.setPipeline(this.tilePipe); sum.setBindGroup(0, s.tileBg); sum.setBindGroup(1, this.tileBg);
        sum.dispatchWorkgroups(Math.ceil(wide / 8), t1 - t0); sum.end();
      }
    }
  }
  private swap(s: Shell): void { const free = s.front; s.front = s.back; s.back = free; free.camera = null; this.stats.pages++; }
  /** Use up to which the next copies are planned at this speed. */
  private worn(): number { return Math.min(WORN, Math.max(SLACK, this.limit / this.travel)); }
  /** Use at which a copy is no longer read: what was planned for it when it was made, and LATE more. Slowing down tightens the limit for the copies to come, not for those shown. */
  private late(copy: Copy): number { return copy.worn + LATE; }
  /** Its next copy should be there and is not. The one shown is read on, whatever the way since: marched live, the shell would cost a frame many times what the copy still lacks. Not past a turn: that leaves nothing to read. */
  private waits(s: Shell, camera: CameraState): boolean { return !!s.back.camera && s.due <= this.clock && this.missed >= this.clock && 0.3 * this.turned(s.front, camera) <= this.late(s.front); }
  /** The nearest shell from which on every one can still be read; n when none can. A turn costs only the rays that enter, until most do. */
  private usable(camera: CameraState): number {
    let j = this.n;
    while (j > 0) { const s = this.shells[j - 1]!; if (!s.front.camera || this.age(s.front, camera, s.radius, 0.3) > this.late(s.front) && !this.waits(s, camera)) break; j--; }
    return j;
  }

  /** The nearest shell that lasts shellFrames within the travel allowed at `step` a frame; its copies last as long as maxTravel allows, but no less. */
  private nearest(step: number, radii: readonly number[]): number {
    this.limit = travelLimit(this.options, step);
    const found = radii.findIndex(r => 2 * this.limit * r / step >= this.options.shellFrames);
    return found < 0 ? this.n - 1 : found;
  }

  frame(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup): boolean {
    if (away(camera)) { this.reset(); return false; }
    this.forget(camera);
    const known = this.history.length > 0;
    if (!known) this.note(camera);
    const o = this.options, last = this.history.at(-1), first = this.history[0], before = this.history.length;
    if (known) this.note(camera);
    if (this.key !== key) { for (const s of this.shells) s.front.camera = s.back.camera = null; this.planned = false; this.key = key; }
    if (!last || !first || last.width !== camera.width || last.height !== camera.height) return false;
    const ahead = (k: number) => extrapolateCamera(first, camera, k / before);
    const t = ++this.clock; if (this.planned && this.shells.some(s => s.back.camera && s.due <= t && !this.made(s))) this.missed = t;
    const radii = shellRadii(o.near, this.n, o.farthest), least = LEAST;
    // A copy is shown when it is due and whole, one marched up to another's only with that, and a farther one only when the nearer under way ends on it and can go with it.
    // Nor one the eye has not come near enough to yet, while the one shown serves.
    const reads = (s: Shell, c: Copy) => !!c.camera && this.age(c, camera, s.radius, 0.3) <= this.late(c);
    // Nor one aimed for faster flight than came of it: it would lie farther off than the one shown, both now and where the eye comes to rest.
    const stop = this.braked(1e4), rest = stop < 1e4 ? ahead(stop) : null;
    const worse = (s: Shell) => !!rest && !!s.back.camera && !!s.front.camera && !s.front.quick && this.age(s.front, rest, s.radius, 0.3) <= this.late(s.front) && [ahead(Math.max(0, s.due - t)), rest].every(e => {
      const off = this.pace(s.back.camera!, e); return off > 0.5 * o.fastTravel * s.radius && off > this.pace(s.front.camera!, e); });
    const go = this.shells.map(s => this.planned && s.due <= t && this.made(s) && (reads(s, s.back) || !reads(s, s.front)) && !worse(s));
    for (let k = 0; k < this.n; k++) go.forEach((x, j) => { if (x && (this.shells[j]!.paired && !go[j + 1] || j > 0 && this.shells[j - 1]!.back.camera && !(go[j - 1] && this.shells[j - 1]!.paired))) go[j] = false; });
    const ready = this.shells.filter((_, j) => go[j]), event = ready.length > 0;
    if (event) {
      for (const s of ready) this.swap(s);
      // One left out ended at the copy that has gone.
      this.shells.forEach((s, j) => { if (!ready.includes(s) && ready.includes(this.shells[j + 1]!)) s.front.camera = null; });
    }
    const held = this.usable(camera), cold = held === this.n;
    // A copy that would be used up well before the next is ready: all are planned anew.
    if (cold || event && this.shells.some(s => s.back.camera && s.front.camera && s.due - t > least && this.age(s.front, ahead(s.due - t), s.radius, 0.3) > this.late(s.front))) this.planned = false;
    // The eye has slowed or turned from its way since a copy was begun, and would find it out of reach when it comes and soon after: that one is begun anew,
    // with those marched up to it. So is one that lies far from where a slowing eye will come to rest, if the one shown can be read until another is made.
    // The others go on, or a long slowing down would never finish any.
    let missed = false;
    if (this.planned) for (let j = this.n - 1; j >= 0; j--) {
      const s = this.shells[j]!; if (!s.back.camera) continue;
      if (s.paired && !this.shells[j + 1]!.back.camera || worse(s) || [0, LEAST].every(k => this.age(s.back, ahead(Math.max(k, s.due - t)), s.radius, 0.3) > this.late(s.back))
        || rest && s.front.camera && this.age(s.front, ahead(Math.max(LEAST, s.due - t) + LEAST), s.radius, 0.3) <= this.late(s.front) && this.pace(s.back.camera, rest) > 2 * o.fastTravel * s.radius) { s.back.camera = null; missed = true; }
    }
    if (event || missed || !this.planned) {
      if (!this.planned) for (const s of this.shells) s.back.camera = null;
      this.planned = true;
      if (this.shells.some((s, j) => s.radius !== radii[j])) this.shells.forEach((s, j) => { s.radius = radii[j]!; s.front.camera = null; });
      // A copy lives from one end of its reach to the other.
      // In a fast turn the copies are made wider, and so coarser, to last: the picture is smeared by then.
      const turn = Math.max(this.turn(camera, ahead(1)), 1e-9), half = camera.width / 2 / cameraFocalPx(camera);
      const scale = this.scale = Math.min(o.shellScale, Math.max(o.minScale, half / (half + turn * TURN / 2)));
      const rim = 2 * (1 / scale - 1) * half / turn, step = Math.max(this.pace(camera, ahead(1)), 1e-12);
      const target = this.nearest(step, radii);
      // Slowing down, the nearer shells come one after another, the farthest first: each shortens the part marched every frame.
      const base = cold ? target : Math.max(target, held - 1);
      const flight = Math.max(o.shellFrames, 2 * o.maxTravel * radii[base]! / step);
      // A copy shown keeps the reach it had: slowing down, the shorter one is for the copies to come.
      for (const s of this.shells) s.front.travel = Math.max(s.front.travel, this.travel);
      this.travel = Math.max(o.maxTravel, flight * step / (2 * radii[base]!));
      // Each life is a whole number of the next nearer one's: they end together without any being cut short.
      const want: number[] = [];
      radii.forEach((r, j) => { const own = Math.max(o.minFrames, Math.min(o.shellLife, rim, flight * r / radii[base]!)), near = j > base ? want[j - 1]! : 1; want.push(near * Math.max(1, Math.floor(own / near + 1e-6))); });
      // Wide enough for the parallax of its nearest content over the frames it is used, half before its middle and half after; the picture's corners see it larger.
      const wide = (j: number, use: number) => Math.min(this.scale, cold ? QUICK_SCALE : 1, Math.max(o.minScale, half / (1.03 * half + step * use / 2 / radii[j]! * (1 + 1.4 * half * half))));
      for (let j = 0; j < target; j++) this.shells[j]!.back.camera = null;
      for (let j = this.n - 1; j >= base; j--) {
        const s = this.shells[j]!, next = this.shells[j + 1], f = s.front;
        if (s.back.camera) continue;
        // Made while the copy shown still serves, but never so fast that the work of a frame has no bound: that one may run past its reach for a few frames instead.
        let span = cold ? 0 : Math.min(want[j]!, f.quick ? QUICK_FRAMES : o.shellLife);
        // One made in faster flight may lie farther off than is allowed now, and is replaced soon, but without haste: it can still be read.
        const now = { ...f, travel: this.travel }, calm = this.calm(s, ahead(EASED));
        const floor = Math.min(span, calm ? EASED : f.camera && !this.holds(s, ahead(least)) && this.age(f, ahead(LOST), s.radius, 0.3) < this.late(f) ? LOST : least), left = next ? next.due - t : span;
        if (!f.camera || calm && rest && this.pace(f.camera, rest) > WORN * o.fastTravel * s.radius) span = floor;
        else while (span > floor && (!this.holds(s, ahead(span)) || this.age(now, ahead(span), s.radius, 0.3) > this.worn())) span = Math.max(floor, Math.floor(span * 0.8));
        // The farther copy is late, or due too soon for this one to be made by then while what is shown can wait: this one ends on it, so they change together.
        const beyond = next ? this.shells.slice(j + 1).filter(x => x.due === next.due) : [];
        const wait = left > 0 && left < Math.min(span, least) ? [span, least].find(k => k <= span && beyond.every(x => !x.front.camera || this.holds(x, ahead(k)) && this.age(x.front, ahead(k), x.radius, 0.3) <= x.front.worn)) : 0;
        if (wait) span = wait;
        if (left > 0 && !wait) span = cut(left, span);
        else for (const x of beyond) x.due = t + span;
        s.due = t + span;
        const shown = next ? next.due > s.due ? next.due - s.due : next.use : 0;
        const use = s.use = cold ? Math.min(want[j]!, QUICK_FRAMES) : shown ? cut(shown, want[j]!) : want[j]!;
        this.start(j, ahead(this.braked(span + (use - 1) / 2)), Math.max(span, 1), next ? next.due === s.due ? next.back : next.front : null, obs, wide(j, use), cold ? QUICK : 1, cold);
      }
      this.stats.slices = this.shells[base]!.slices;
    }
    this.build(enc, vt, camera, obs);
    if (cold) { this.planned = false; for (const s of this.shells) if (s.back.camera) this.swap(s); else s.front.camera = null; }
    const from = this.usable(camera);
    this.stats.first = from;
    if (from === this.n) { this.stats.whole++; return false; }
    this.stats.frames++;
    this.draw(enc, camera, obs, vt, from);
    return true;
  }
  /** The live part just marched, from `mean` to `half`. */
  private tent(pass: GPUComputePassEncoder): void {
    pass.setPipeline(this.tentPipe); this.tentBg.forEach((g, i) => pass.setBindGroup(i, g));
    pass.dispatchWorkgroups(Math.ceil(this.w / 8), Math.ceil(this.h / 8));
  }
  private draw(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, vt: GPUBindGroup, from = 0): void {
    const host = this.host, s = this.shells[from]!;
    const ball = cameraFrame(s.front.camera!).eye, whole = this.covers(camera, from);
    // In the fastest flight the live part is most of the ray: its steps then grow to today's.
    this.dev.queue.writeBuffer(this.accNear, 20, Float32Array.of(Math.min(1, this.options.nearStep * Math.max(1, s.radius / (FINE_REACH * this.options.near)))));
    this.dev.queue.writeBuffer(this.accNear, 32, Float32Array.of(...ball, s.radius));
    this.dev.queue.writeBuffer(this.accFill, 32, Float32Array.of(...ball, -s.radius, ...this.edge()));
    this.uniforms(this.readU, camera, obs, from, x => x.front, [this.options.cubic ? 1 : 0, this.options.lightDepths, 0, 0], whole);
    const pass = enc.beginComputePass(), gx = Math.ceil(this.w / 8), gy = Math.ceil(this.h / 8), F = host.frameFroxel;
    pass.setPipeline(host.froxelPipe); pass.setBindGroup(0, host.frameFroxelBg); pass.setBindGroup(1, vt);
    pass.dispatchWorkgroups(Math.ceil(F.width / 8), Math.ceil(F.height / 8), F.depthOrArrayLayers);
    host.march(pass, this.nearBg, 0, this.h, this.w, this.options.walkNear.length > 0);
    this.tent(pass);
    if (!whole) {
      this.stats.fills++;
      pass.setPipeline(this.coverPipe); this.coverBg.forEach((g, i) => pass.setBindGroup(i, g));
      pass.dispatchWorkgroups(gx, gy);
      host.march(pass, this.fillBg, 0, this.h, this.w, this.options.walkFill.length > 0);
    }
    pass.setPipeline(this.readPipe); pass.setBindGroup(0, this.readBg0); pass.setBindGroup(1, this.readBg1);
    pass.dispatchWorkgroups(gx, gy);
    pass.end();
  }
  /** The shells hold every ray of this camera: its corners decide. */
  private covers(camera: CameraState, from: number): boolean { return this.shells.slice(from).every(s => this.holds(s, camera)); }
  private holds(s: Shell, camera: CameraState): boolean {
    const r = cameraRotationMatrix(camera), f = cameraFocalPx(camera), e = cameraFrame(camera).eye;
    const p = s.front.camera!, m = cameraRotationMatrix(p), F = cameraFocalPx(p) * s.front.scale, g = cameraFrame(p).eye, off = e.map((x, i) => x - g[i]!);
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const R of [s.radius, 1e6]) {
      const ax = x * camera.width / 2 / f, ay = y * camera.height / 2 / f, d = [0, 1, 2].map(i => (r[i]! * ax + r[3 + i]! * ay - r[6 + i]!) * R / Math.hypot(ax, ay, 1) + off[i]!);
      const dot = (k: number) => d[0]! * m[k]! + d[1]! * m[k + 1]! + d[2]! * m[k + 2]!, z = -dot(6);
      if (z <= 0 || Math.abs(F * dot(0) / z) > camera.width / 2 - 8 || Math.abs(F * dot(3) / z) > camera.height / 2 - 8) return false;
    }
    return true;
  }

  /** A held camera has shells of its own, so the next move starts without a whole march. */
  ready(camera: CameraState, key: string): boolean {
    return away(camera) || this.key === key && this.shells.every(s => s.front.camera && !s.front.quick && this.age(s.front, camera, s.radius) < 0.05);
  }
  still(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup): void {
    if (away(camera) || this.ready(camera, key)) return;
    this.whole(enc, camera, obs, key, vt, STILL);
  }
  /** A frame of a held camera: the picture stays as it is until copies of its own are whole, and is then drawn from them. */
  hold(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup): boolean {
    if (away(camera)) return false;
    if (this.ready(camera, key)) return true;
    this.whole(enc, camera, obs, key, vt, STILL);
    if (this.ready(camera, key)) this.draw(enc, camera, obs, vt);
    return true;
  }
  /**
   * A frame in which something else is still drawn and the shells will be read `left` frames from now: a share of copies for the place the eye will
   * have reached, so that the first frame drawn from them marches none whole. True once they are there.
   */
  warm(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup, left: number): boolean {
    if (away(camera)) { this.reset(); return false; }
    this.forget(camera); this.note(camera);
    if (this.key !== key) { for (const s of this.shells) s.front.camera = s.back.camera = null; this.key = key; }
    const first = this.history[0]!, before = this.history.length - 1;
    if (!before) return false; // where the eye goes is not known yet
    const o = this.options, ahead = (k: number) => extrapolateCamera(first, camera, k / before), meet = ahead(left);
    const radii = shellRadii(o.near, this.n, o.farthest), step = Math.max(this.pace(camera, ahead(1)), 1e-12), base = this.nearest(step, radii), kept = this.shells.slice(base);
    this.travel = Math.max(o.maxTravel, o.shellFrames * step / (2 * radii[base]!));
    const serve = (copy: (s: Shell) => Copy) => kept.every(s => copy(s).camera && this.age(copy(s), meet, s.radius, 0.3) <= this.late(copy(s)));
    if (serve(s => s.front)) return true;
    if (this.planned || !serve(s => s.back)) { // none under way, or for a place the eye will not come to
      this.planned = false;
      this.shells.forEach((s, j) => { s.back.camera = null; if (s.radius !== radii[j]) { s.radius = radii[j]!; s.front.camera = null; } });
      for (let j = this.n - 1; j >= base; j--) this.start(j, ahead(left + o.shellFrames / 2), Math.max(1, Math.round(left)), this.shells[j + 1]?.back ?? null, obs);
    }
    this.build(enc, vt, camera, obs);
    if (!kept.every(s => this.made(s))) return false;
    for (const s of this.shells) if (s.back.camera) this.swap(s); else s.front.camera = null;
    return true;
  }
  /** One of `slices` steps of copies of every shell for one camera. */
  whole(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, vt: GPUBindGroup, slices: number): void {
    const begun = !this.planned && this.key === key && this.shells.every(s => s.back.camera && s.slices === slices && this.age(s.back, camera, s.radius) < 0.01);
    if (!begun) {
      this.key = key; this.planned = false;
      const radii = shellRadii(this.options.near, this.n, this.options.farthest);
      this.shells.forEach((s, j) => { if (s.radius !== radii[j]) { s.radius = radii[j]!; s.front.camera = null; } });
      for (let j = this.n - 1; j >= 0; j--) this.start(j, camera, slices, this.shells[j + 1]?.back ?? null, obs);
    }
    this.build(enc, vt, camera, obs);
    if (this.shells.every(s => this.made(s))) for (const s of this.shells) this.swap(s);
  }
}

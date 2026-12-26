/**
 * Views from the suns: the one answer to "what stands between this place and that sun" for everything that is not a sphere
 * (docs/modules.md 2.4). Each of the two strongest sources has three square sheets of 256 x 256 round the eye, square to its light, each six
 * times as wide as the one before. A texel holds how far towards the sun the ground reaches on its line: every place on that line that lies
 * less far is in shadow, so one number answers for all heights, and the haze shows the shadows of mountains as bands that run from the sun.
 * Beside it stands the depth of a veil (cloud, smoke, rain), and where it begins and ends.
 *
 * The sheets lie still on the turning ground and step by whole texels, so shadows do not crawl. They are drawn again where the eye has moved on,
 * where the sun has, or where finer ground has come; at most BUDGET a frame, all in one frame after a cut. No single piece of work on the card
 * is longer than PIECE_LINES lines of a sheet: each is a pass of its own, and may be sent alone. A sun's disc has no width here: the
 * edge of a shadow is as soft as a texel, or as the step of haze it is averaged over. For the ground itself `land_edge` asks the exact way.
 *
 * An optional part of the trace (parts.ts): made when a scene wants it and the setting `hazeShadows` is on, given back when the scene is left.
 * COUNTS (no timings): 6 sheets of 256 x 256, rgba32float, 6.3 MB. A sheet is 65,536 lines of at most 288 steps, a step reads the height at two
 * levels; a piece is 32 lines of the sheet's 256, so 8,192 lines of the walk. After a cut 48 pieces, in flight at most 16 a frame, at rest none. In the haze: 4 loads a step and sun, so 96 more a pixel and sun with the trace's 24 steps; on the ground 4 where there is a veil.
 */
import sunviewMakeWgsl from './shaders/sunview-make.wgsl?raw';
import sunviewWgsl from './shaders/sunview.wgsl?raw';
import { noteFault } from '../../core/spawn';
import { computePipeline } from '../gpu/pipelines';
import type { PartLayer, TracePart } from './parts';
import type { BodyScene } from './scene';
import type { LandStore } from '../../kinds/planet/land/store';
import { viewAxes, type Bands, type BodyFrame } from './frame';
import type { CameraState, FlightFrames } from '../../core/camera';
import { BALL_FLOATS, BallRows, PAIR_FLOATS } from './frame';
import type { V3 } from '../../core/sunlight';

export const SUN_VIEWS = 2, SUN_SHEETS = 3, SUN_CELLS = 256, SHEET_FLOATS = 16, WIDER = 6;
/** Half the width of the nearest sheet, km: at least NEAR, and this many times the eye's height. */
export const NEAR = 6, BY_HEIGHT = 1.5;
/** Sheets drawn again a frame in steady flight. */
export const BUDGET = 2;
/** Lines of a sheet in one piece of work. */
export const PIECE_LINES = 32, PIECES = SUN_CELLS / PIECE_LINES;
/** Bytes between two jobs in their buffer: what every card takes as an offset. */
const JOB_BYTES = 256;
/** A shadow is drawn again when the sun has moved by this share of a texel, seen from what throws it as far off as the sheet is wide / 4. */
const MOVED = 0.5;

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: V3, b: V3, t = 1): V3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

/** A sheet on the axes of the turning ground, km from the ball's centre. */
export interface Sheet { way: V3; right: V3; down: V3; at: V3; half: number }
/** The sheets of one sun: `eye` and `look` on the ground's axes. */
export function laySheets(way: V3, pole: V3, eye: V3, look: V3, radiusKm: number): Sheet[] {
  const across = cross(pole, way), right = unit(Math.hypot(...across) > 1e-3 ? across : cross([way[1], way[2], way[0]], way)), down = cross(way, right);
  const r = Math.hypot(...eye), up = unit(eye), foot = up.map(x => x * Math.min(r, radiusKm)) as V3, flat = add(look, up, -dot(look, up)), l = Math.hypot(...flat);
  return Array.from({ length: SUN_SHEETS }, (_, i) => {
    const half = Math.max(NEAR, BY_HEIGHT * (r - radiusKm)) * WIDER ** i, quantum = 2 ** Math.ceil(Math.log2(half)), cell = 2 * quantum / SUN_CELLS;
    // Most of it lies ahead. Its width goes by powers of two, so that it does not change with every breath of the eye.
    const at = l > 1e-6 ? add(foot, flat, 0.5 * quantum * Math.min(l, 1) / l) : foot, snap = (x: number) => Math.round(x / cell) * cell;
    return { way, right, down, half: quantum, at: add(add(way.map(x => x * dot(at, way)) as V3, right, snap(dot(at, right))), down, snap(dot(at, down))) };
  });
}
/** Must this sheet be drawn again, now that it should lie so? */
export function stale(drawn: Sheet | undefined, now: Sheet): boolean {
  if (!drawn || drawn.half !== now.half) return true;
  const cell = 2 * now.half / SUN_CELLS;
  return Math.abs(dot(add(now.at, drawn.at, -1), drawn.right)) > 0.12 * now.half || Math.abs(dot(add(now.at, drawn.at, -1), drawn.down)) > 0.12 * now.half ||
    Math.hypot(...add(now.way, drawn.way, -1)) * now.half / 4 > MOVED * cell;
}
/** Share of a source's light at p that the ground lets by, asked directly: a walk towards the sun over `height` (km over the sphere by the way from the centre). What the sheets are tested against. */
export function groundOpen(p: V3, way: V3, radiusKm: number, topKm: number, height: (d: V3) => number, step = 0.05): number {
  for (let t = 0; t < 4 * radiusKm;) {
    const q = add(p, way, t), r = Math.hypot(...q), up = r - radiusKm; if (up > topKm && dot(q, way) > 0) return 1;
    const gap = up - height(unit(q)); if (gap < 0) return 0; t += Math.max(gap * 0.5, step);
  }
  return 1;
}

/** Puts a world's own veil into the sheets: `text` defines veil_on (sunview-make.wgsl). */
export function withVeil(make: string, text: string): string {
  const own = make.match(/^fn veil_on\(.*$/m); if (!own) throw new Error('The sun view has no line for a veil'); return make.replace(own[0], () => text);
}

export class SunViews {
  readonly sheets: GPUBuffer; readonly texture: GPUTexture;
  private drawn: (Sheet | undefined)[] = []; private body = ''; private late: number[] = [];
  /** How many pages of ground had come when a sheet was drawn. */
  private readonly had: number[] = [];
  /** Sheets that wait for a later frame. */
  private owed = 0;
  private readonly jobs: GPUBuffer; private pipe?: GPUComputePipeline; private asked = false; private groups: GPUBindGroup[] = []; private common: GPUBindGroup | null = null;
  /** `veil`: the text that says where a veil lies, for worlds with weather (withVeil). `ready`: the shader has been made. */
  constructor(private readonly device: GPUDevice, private readonly trace: () => string, private readonly ready: () => void = () => {}, private readonly veil?: string) {
    const n = SUN_VIEWS * SUN_SHEETS;
    this.sheets = device.createBuffer({ label: 'sun sheets', size: n * SHEET_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.texture = device.createTexture({ label: 'views from the suns', format: 'rgba32float', size: [SUN_CELLS, SUN_CELLS, n], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
    this.jobs = device.createBuffer({ label: 'sun sheet jobs', size: n * PIECES * JOB_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }
  get bytes() { return this.sheets.size + this.jobs.size + SUN_CELLS ** 2 * SUN_VIEWS * SUN_SHEETS * 16; }
  /** The number of sheets the next encode() draws. */
  get count() { return this.drawn.filter(Boolean).length; }
  get holding() { return !this.refused && !!this.bodyWanted && this.asked && !this.pipe; }
  get due() { return this.late.length; }
  /** The picture is not finished: the shader is being made, or sheets wait for their turn. */
  get waits() { return this.asked && !this.pipe || this.owed > 0; }

  /** The shader, in the background: until it is there nothing stands in the way of any sun. */
  private make(): boolean {
    if (this.pipe || this.asked) return !!this.pipe;
    this.asked = true;
    const code = this.trace() + '\n' + (this.veil ? withVeil(sunviewMakeWgsl, this.veil) : sunviewMakeWgsl);
    computePipeline(this.device, 'sun view', { label: 'sun view', layout: 'auto', compute: { module: this.device.createShaderModule({ code, label: 'sun view' }), entryPoint: 'sun_view_make' } })
      .then(p => { this.pipe = p; }, (e: unknown) => { this.asked = false; this.refused = true; noteFault('Shadows in the haze cannot be drawn.', e instanceof Error ? e.message : String(e)); }).finally(this.ready);
    return false;
  }
  private refused = false;
  private bodyWanted = '';

  /** Lays the sheets for the ball of row `row`, or takes them away (-1). `ground`: its row among the grounds, or -1; `pages`: changes whenever finer ground has come; `cut`: nothing of the last picture holds. */
  write(f: BodyFrame, row: number, ground: number, camera: CameraState, frames: FlightFrames, pages: number, cut: boolean): void {
    const out = new Float32Array(this.sheets.size / 4), s = f.order[row]; this.late = []; this.owed = 0;
    const solid = s && (frames.solid ?? []).find(x => x.frame.id.endsWith('/' + s.id));
    const worldId = solid?.frame.id ?? '';
    if (this.bodyWanted !== worldId) { this.bodyWanted = worldId; this.refused = false; }
    if (!s || !solid?.ground || this.refused || !this.make()) { this.drawn = []; this.body = ''; this.device.queue.writeBuffer(this.sheets, 0, out); return; }
    if (this.body !== worldId) { this.drawn = []; this.body = worldId; }
    // The picture's right, down and back on the ground's axes: from there to the view and the other way.
    const axes = viewAxes(camera, frames, solid.ground), view = (v: V3): V3 => [dot(axes[0]!, v), dot(axes[1]!, v), dot(axes[2]!, v)], back = (v: readonly number[]): V3 => add(add(axes[0]!.map(x => x * v[0]!) as V3, axes[1]!, v[1]!), axes[2]!, v[2]!);
    const n = f.order.length, R = s.radiusM / 1e3, eye = back(f.eyeKm[row]!.map(x => -x)), look = axes[2]!.map(x => -x) as V3, o = BALL_FLOATS * row + 4 * BallRows.at.pole, pole = unit(back([f.balls[o]!, f.balls[o + 1]!, f.balls[o + 2]!]));
    const wanted: { layer: number; sheet: Sheet }[] = [];
    for (let k = 0; k < Math.min(SUN_VIEWS, f.sourceRow.length); k++) {
      const p = (row * n + f.sourceRow[k]!) * PAIR_FLOATS;
      laySheets(unit(back([f.pairs[p]!, f.pairs[p + 1]!, f.pairs[p + 2]!])), pole, eye, look, R).forEach((sheet, i) => {
        const layer = k * SUN_SHEETS + i;
        if (cut || pages !== this.had[layer] || stale(this.drawn[layer], sheet)) wanted.push({ layer, sheet });
      });
    }
    // One that has never been drawn is not put off. Of the others those drawn longest ago come first, and of these the near ones.
    const due = cut ? wanted : turns(wanted, x => this.drawn[x.layer] ? this.had[x.layer]! : -1);
    this.owed = wanted.length - due.length;
    for (const { layer, sheet } of due) { this.drawn[layer] = sheet; this.had[layer] = pages; this.late.push(layer); }
    this.drawn.forEach((sheet, layer) => {
      if (!sheet || Math.floor(layer / SUN_SHEETS) >= f.sourceRow.length) return;
      out.set([...view(sheet.way), sheet.half, ...view(sheet.right), row, ...view(sheet.down), 0, ...view(sheet.at), 0], layer * SHEET_FLOATS);
    });
    for (const layer of this.late) {
      const words = new Uint32Array(PIECES * JOB_BYTES / 4);
      for (let i = 0; i < PIECES; i++) words.set([layer, Number(ground >= 0), Math.max(ground, 0), i * PIECE_LINES], i * JOB_BYTES / 4);
      this.device.queue.writeBuffer(this.jobs, layer * PIECES * JOB_BYTES, words);
    }
    this.device.queue.writeBuffer(this.sheets, 0, out);
  }

  /** The trace's own buffers and textures are others than before. */
  rebind(): void { this.common = null; }
  /** `entries`: the trace's own buffers and textures by binding. Between two pieces the work sent so far may go. */
  encode(enc: GPUCommandEncoder, entries: () => GPUBindGroupEntry[], between?: () => void): void {
    if (!this.late.length || !this.pipe) return;
    this.common ??= this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [...entries().filter(e => SUN_READS.includes(e.binding)), { binding: 26, resource: { buffer: this.sheets } }] });
    for (const layer of this.late) for (let i = 0; i < PIECES; i++) {
      const g = layer * PIECES + i;
      this.groups[g] ??= this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(1), entries: [{ binding: 1, resource: { buffer: this.jobs, offset: g * JOB_BYTES, size: 16 } }, { binding: 2, resource: this.texture.createView({ dimension: '2d-array' }) }] });
      const pass = enc.beginComputePass({ label: 'sun view' });
      pass.setPipeline(this.pipe); pass.setBindGroup(0, this.common); pass.setBindGroup(1, this.groups[g]); pass.dispatchWorkgroups(SUN_CELLS / 8, PIECE_LINES / 8);
      pass.end(); between?.();
    }
    this.late = [];
  }
  destroy(): void { this.sheets.destroy(); this.texture.destroy(); this.jobs.destroy(); }
}
/** Which of the sheets that should be drawn again are drawn now: all that never were (`had` -1), then those whose ground is oldest, up to BUDGET in all. */
export function turns<T>(wanted: readonly T[], had: (x: T) => number): T[] {
  const order = wanted.map((x, i) => ({ x, i, h: had(x) })).sort((a, b) => a.h - b.h || a.i - b.i), fresh = order.filter(o => o.h < 0).length;
  return order.slice(0, Math.max(fresh, BUDGET)).map(o => o.x);
}
/** Bindings of the trace that sun_view_make reads. */
export const SUN_READS = [3, 8, 9, 10, 11, 15];

/** Shadows of land and of veils in the trace's own air, and of veils on the ground under it. */
export const sunviewPart: TracePart = { id: 'sunview', module: sunviewWgsl, at: {
  // Shadows of mountains and clouds stand in the haze.
  haze_sun: 'if (sun_sheets[0].half > 0.0 && any(l.light > vec3f(0.0))) { l.light *= sun_over(b.id, k, p, d * dt); }',
  // Is the land that gives light on in the sun itself?
  about_sun: 'if (k < SUN_VIEWS && sun_sheets[k * SUN_SHEETS].half > 0.0) { return sun_open(body, k, to_view(lands.bodies[ground].under + off) * (lands.bodies[ground].radius + h), false).ground; }',
  // Clouds and smoke over the ground; hills are in `edge`, exactly.
  beam: 'beam *= sun_open(body, k, hit.at * (lands.bodies[ground].radius + hit.h), true).veil;',
  ball_sun: 'if (has_air(b.id)) { l.light *= sun_open(b.id, k, normal * b.radius, true).veil; }',
} };
/** Farther than this many radii from the middle nothing is asked for: no mountain's shadow is seen from there. */
const CLOSE = 1.3;
export class SunviewLayer implements PartLayer {
  readonly part = sunviewPart; readonly brief = true;
  readonly views: SunViews;
  /** Given before each `write`: the store of the ground's pages, and the trace's own bindings. */
  land: LandStore | null = null; shared: () => GPUBindGroupEntry[] = () => [];
  constructor(device: GPUDevice, trace: () => string, ready: () => void, veil?: string) { this.views = new SunViews(device, trace, ready, veil); }
  /** Only air shows them; a living planet's own march has them already. */
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.air && !s.planet); }
  wanted(scene: BodyScene) { return SunviewLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 26, resource: { buffer: this.views.sheets } }, { binding: 27, resource: this.views.texture.createView({ dimension: '2d-array' }) }]; }
  get count() { return this.views.count; }
  get holding() { return this.views.holding; }
  get waits() { return this.views.waits; }
  write(f: BodyFrame, _bands: Bands, _scene: BodyScene, from: { camera: CameraState; frames: FlightFrames; seconds?: number }): void {
    const row = f.order.findIndex(s => s.air), s = f.order[row], close = !!s && !s.planet && Math.hypot(...f.eyeKm[row]!) < CLOSE * s.radiusM / 1e3;
    this.views.write(f, close ? row : -1, close ? this.land?.row(s.id) ?? -1 : -1, from.camera, from.frames, this.land?.count ?? 0, from.seconds === Infinity);
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void { this.views.encode(enc, this.shared, between); }
  destroy(): void { this.views.destroy(); }
}

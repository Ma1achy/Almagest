/**
 * The dark growth from close by, in the body trace: a fine square of its field round where one looks, made on the card a slice a frame, and the march of the thin layer over it (body/mat-near.wgsl). It takes over from the far view (mat.ts) as
 * the eye comes down, and lies in the one texture the trace has left (binding 21), so never beside a corona, a hole or bent light: then the far view stands alone.
 */
import { Table } from '../../engine/table';
import { growthAt, keyAt, type StarLife } from '../../star-life/life';
import nearBakeWgsl from '../../shaders/photometric/body/mat-near-bake.wgsl?raw';
import nearWgsl from '../../shaders/photometric/body/mat-near.wgsl?raw';
import fieldWgsl from '../../shaders/photometric/body/mat-field.wgsl?raw';
import noiseWgsl from '../../shaders/photometric/body/star-noise.wgsl?raw';
import { computePipeline } from '../gpu/pipelines';
import { retire } from '../gpu/retired';
import type { BodyFrame } from './frame';
import type { V3 } from './light';
import { MatLayer, matStarNow, type MatStarNow } from './mat';
import type { PartLayer, TracePart } from './parts';
import type { BodyScene } from './scene';
import { SOURCE } from './sun-rows';

/** Places a side of the square, keys in a number. */
export const NEAR_SIDE = 1536, NEAR_SLOTS = 3;
/** Places made in one pass, passes a frame, and rows copied in one. */
const SLICE = 16384, SLICES = 2, COPIED = 384, PASSES = Math.ceil(NEAR_SIDE * NEAR_SIDE / SLICE);
/** Heights of the eye over the star, radii, between which the close view takes over. */
export const NEAR_FROM = [.9, .5] as const;
export const NearWorkRows = new Table('MATNEAR', { m: ['x', 'y', 'z', 'rss'], star: ['super', 'hours', 'seed', 'poles'], form: ['days', 'rot', 'own', 'foot'], c: ['x', 'y', 'z', 'half'], e: ['x', 'y', 'z', 'mm'], f: ['x', 'y', 'z', 'pad'], work: ['first:u32', 'side:u32', 'slot:u32', 'swirl'] } as const);
export const matNearCode = `${noiseWgsl}\n${fieldWgsl}\n${nearBakeWgsl}`;
export const matNearPart: TracePart = { id: 'matnear', module: nearWgsl, at: { surface: `if (b.star > 0.5 && mat_here(b)) {
  let near_away = b.dist / b.radius; let near_off = cross(b.dir, m) * (cos_t * near_away) - b.dir * (sin_t * sin_t * near_away); let near_seen = near_mat(near_off, d, sin_t * near_away < 1.0 && cos_t > 0.0, near_away, pixel);
  light += through * near_seen.y * b.glow; through *= near_seen.x; mat_left = 1.0 - near_seen.z;
}` } };
export interface Square { c: V3; e: V3; f: V3; half: number }
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** The square for an eye (radii, the star's own axes) that looks along `ahead`: about the place it looks at, on a grid so that small moves leave it, and as wide as three quarters of the eye's height, in powers of two. */
export function squareFor(eye: V3, ahead: V3): Square {
  const high = Math.max(Math.hypot(...eye) - 1, 1e-4), half = Math.min(.38, .19 * 2 ** Math.round(Math.log2(high / .26))), b = dot(eye, ahead), q = b * b - dot(eye, eye) + 1, under = unit(eye), hit = q > 0 && b < 0 ? unit([0, 1, 2].map(i => eye[i]! + ahead[i]! * (-b - Math.sqrt(q))) as V3) : under;
  // No farther from under the eye than the square is wide: toward the edge of the star it looks past all that is close.
  const off = Math.acos(Math.min(1, dot(hit, under))), t = Math.min(1, 1.2 * half / Math.max(off, 1e-9)), at = unit([0, 1, 2].map(i => under[i]! + (hit[i]! - under[i]!) * t) as V3), step = half / 3;
  const lat = Math.round(Math.asin(at[2]) / step) * step, wide = step / Math.max(Math.cos(lat), .05), lon = Math.round(Math.atan2(at[1], at[0]) / wide) * wide, c: V3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], e = unit(cross([0, 0, 1], c));
  return { c, e, f: cross(c, e), half };
}
interface Key { key: number; made: number; copied: number }

export class MatNearLayer implements PartLayer {
  readonly part = matNearPart; readonly brief = true as const;
  private readonly texture: GPUTexture; private readonly none: GPUTexture; private map?: GPUBuffer; private poles?: GPUBuffer; private work: GPUBuffer[] = []; private pipe?: GPUComputePipeline; private asked = false; private hopeless = false;
  /** What the texture shows, and what is being made for the next square. */ private shown: { square: Square; of: string } | null = null; private next: { square: Square; of: string } | null = null; private keys: (Key | null)[] = [null, null, null]; private need: number[] = []; private life?: StarLife; private star?: MatStarNow; private close = 0; private whole = false;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void) {
    const make = (label: string, size: [number, number]) => device.createTexture({ label, size, format: 'r32uint', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); this.texture = make('growth close by', [NEAR_SIDE, NEAR_SIDE + 1]); this.none = make('no growth close by', [1, 1]);
  }
  wanted(scene: BodyScene): boolean { return MatLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 21, resource: (this.shown ? this.texture : this.none).createView() }]; }
  get waits(): boolean { return !this.hopeless && this.close > 0 && !this.whole; }
  write(f: BodyFrame, _bands: unknown, scene: BodyScene): boolean {
    const s = MatLayer.star(scene); if (!s) return false; const star = matStarNow(scene, s), row = f.order.indexOf(s), R = s.radiusM / 1e3, a = s.star!.axes, axes = [0, 1, 2].map(i => f.view(a.slice(3 * i, 3 * i + 3))), own = (v: V3): V3 => axes.map(x => dot(x, v)) as V3;
    const eye = own(f.eyeKm[row]!.map(x => -x / R) as V3), high = Math.hypot(...eye) - 1, had = !!this.shown; this.life = scene.life!; this.close = Math.min(1, Math.max(0, (NEAR_FROM[0] - high) / (NEAR_FROM[0] - NEAR_FROM[1])));
    if (this.close <= 0) { if (had) this.rows(0, 0, 0, 0); this.need = []; return false; }
    const square = squareFor(eye, own([0, 0, -1])), of = JSON.stringify([star.of, square]); this.star = star;
    if ((this.next ?? this.shown)?.of !== of) this.start(square, of);
    const { key, share } = keyAt(scene); this.need = [key, ...share > 0 ? [key + 1, key + 2] : []]; const there = (k: number) => { const x = this.keys[((k % NEAR_SLOTS) + NEAR_SLOTS) % NEAR_SLOTS]; return x?.key === k && x.made >= PASSES ? x : null; };
    // The new square goes over whole, once its first pictures are made; until then the last one, or the far view.
    this.whole = !this.next && !!there(key) && (share === 0 || !!there(key + 1)) && this.need.slice(0, share > 0 ? 2 : 1).every(k => there(k)!.copied >= NEAR_SIDE);
    const near = this.keys.filter((k): k is Key => !!k && k.copied >= NEAR_SIDE).sort((x, y) => Math.abs(x.key - key) - Math.abs(y.key - key))[0], slot = (k: number) => ((k % NEAR_SLOTS) + NEAR_SLOTS) % NEAR_SLOTS;
    if (this.shown) { if (this.whole) this.rows(slot(key), slot(key + 1), share, this.close); else if (near && !this.next) this.rows(slot(near.key), slot(near.key), 0, this.close); else if (!this.next) this.rows(0, 0, 0, 0); }
    return !!this.shown !== had || this.bound !== !!this.shown && ((this.bound = !!this.shown), true);
  }
  private bound = false;
  private rows(a: number, b: number, share: number, close: number): void {
    const q = this.shown!.square, data = Float32Array.of(...q.c, q.half, ...q.e, NEAR_SIDE, ...q.f, this.star!.mm, a, b, share, close); this.last = [a, b, share, close];
    this.device.queue.writeTexture({ texture: this.texture, origin: [0, NEAR_SIDE] }, data, { bytesPerRow: 64 }, [16, 1]);
  }
  private last: number[] = [];
  private start(square: Square, of: string): void {
    const d = this.device; if (!this.asked) { this.asked = true; computePipeline(d, 'growth close by', { label: 'growth close by', layout: 'auto', compute: { module: d.createShaderModule({ label: 'growth close by', code: matNearCode }), entryPoint: 'bake_near' } }).then(p => { this.pipe = p; this.ready(); }, (e: unknown) => { this.hopeless = true; console.error('The growth cannot be drawn from close by', e); }); }
    retire(d, this.map, this.poles, ...this.work); this.next = { square, of }; this.keys = [null, null, null]; const poles = this.star!.poles;
    this.map = d.createBuffer({ label: 'growth close by', size: 4 * NEAR_SIDE * NEAR_SIDE, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); this.poles = d.createBuffer({ label: 'growth poles', size: Math.max(16, 16 * poles.length), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(this.poles, 0, Float32Array.from(poles.flatMap(p => [...p.at, p.q])));
    this.work = Array.from({ length: PASSES }, () => d.createBuffer({ label: 'growth slice', size: 16 * NearWorkRows.rows, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  }
  private begin(key: number): Key {
    const s = this.star!, { square: q } = (this.next ?? this.shown)!, slot = ((key % NEAR_SLOTS) + NEAR_SLOTS) % NEAR_SLOTS, { days, rot, seed } = growthAt(this.life!, key), xyz = (v: readonly number[]) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
    this.work.forEach((b, i) => this.device.queue.writeBuffer(b, 0, NearWorkRows.write({ m: { ...xyz(s.m), rss: SOURCE }, star: { super: s.super, hours: s.hours, seed: s.seed, poles: s.poles.length }, form: { days, rot, own: seed, foot: 2 * q.half / NEAR_SIDE }, c: { ...xyz(q.c), half: q.half }, e: { ...xyz(q.e), mm: s.mm }, f: { ...xyz(q.f), pad: 0 }, work: { first: i * SLICE, side: NEAR_SIDE, slot, swirl: SWIRL * days } })));
    return this.keys[slot] = { key, made: 0, copied: 0 };
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    if (!this.pipe || !this.map || !this.need.length) return; const d = this.device; let at: Key | null = null;
    for (const key of this.need) { const k = this.keys[((key % NEAR_SLOTS) + NEAR_SLOTS) % NEAR_SLOTS]; if (k?.key !== key) { at = this.begin(key); break; } if (k.made < PASSES || !this.next && k.copied < NEAR_SIDE) { at = k; break; } }
    const first = this.need.slice(0, this.need.length > 1 ? 2 : 1).map(key => this.keys[((key % NEAR_SLOTS) + NEAR_SLOTS) % NEAR_SLOTS]);
    if (this.next && first.every((k, i) => k?.key === this.need[i] && k!.made >= PASSES)) {
      // All of it in one picture, or two squares would be seen side by side: 9.4 MB.
      this.copy(enc, 0, NEAR_SIDE); for (const k of this.keys) if (k && k.made >= PASSES) k.copied = NEAR_SIDE; this.shown = this.next; this.next = null; const { need } = this, slot = (k: number) => ((k % NEAR_SLOTS) + NEAR_SLOTS) % NEAR_SLOTS; this.rows(slot(need[0]!), slot(need[1] ?? need[0]!), this.last[2] ?? 0, this.close); this.ready(); return;
    }
    if (!at) return;
    if (at.made < PASSES) for (let n = 0; n < SLICES && at.made < PASSES; n++, at.made++) { const p = enc.beginComputePass({ label: 'growth close by' }); p.setPipeline(this.pipe); p.setBindGroup(0, d.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [this.work[at.made]!, this.poles!, this.map].map((buffer, binding) => ({ binding, resource: { buffer } })) })); p.dispatchWorkgroups(SLICE / 16); p.end(); between?.(); }
    else { this.copy(enc, at.copied, COPIED); at.copied += COPIED; }
    this.ready();
  }
  private copy(enc: GPUCommandEncoder, row: number, rows: number): void { enc.copyBufferToTexture({ buffer: this.map!, offset: 4 * NEAR_SIDE * row, bytesPerRow: 4 * NEAR_SIDE }, { texture: this.texture, origin: [0, row] }, [NEAR_SIDE, rows]); }
  destroy(): void { retire(this.device, this.texture, this.none, this.map, this.poles, ...this.work); }
}
/** How fast the small eddies turn over, a day. Ours: they agree from key to key about as much as the large flow does. */
const SWIRL = .1;

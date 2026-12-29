/**
 * What a lens leaves out of focus, on the graphics card (shaders/photometric/focus.wgsl, observe/focus.ts): in place, on the light of the finished scene, before the telescope or the film takes it.
 * Two small passes find the sharp distance and the largest disc in the picture; the rest is dispatched by what they wrote, so a picture without a disc of half a pixel costs only them and keeps every bit.
 * COUNTS at 1512 x 945: 76 MB of textures while a lens is on, given back without one; film also has the light in a buffer and a texture of its own, 46 MB.
 */
import focusWgsl from '../../shaders/photometric/focus.wgsl?raw';
import openingWgsl from '../../shaders/photometric/opening.wgsl?raw';
import packedLight from '../../shaders/photometric/packed-light.wgsl?raw';
import { FOCUS_FLOATS, LEVELS, ROWS, SIDE, focusRow, openingOf, pupilStamps, type Lens } from '../observe/focus';
import { OPENING_FLOATS, PINHOLE, openingRow } from '../observe/opening';
import { computePipeline } from './pipelines';
import { retire } from './retired';
import { resolveWgslModule } from './wgsl-modules';

export const focusCode = () => resolveWgslModule('focus.wgsl', { 'focus.wgsl': focusWgsl, 'packed-light.wgsl': packedLight, 'opening.wgsl': openingWgsl });
const ENTRIES = ['focus_find', 'focus_set', 'focus_stamp', 'focus_apart', 'focus_coarser', 'focus_spread', 'focus_together'] as const;
type Entry = typeof ENTRIES[number];
const PAD = 1 << (LEVELS - 1), TALLY_BYTES = 4 * (5 + 128), FOUND_BYTES = 4 * (OPENING_FLOATS + 4);
/** The light of the scene: a buffer of whole words, `stride` pixels a row. */
export interface SceneLight { buffer: GPUBuffer; stride: number; packed: boolean }
export interface FocusFrame { lens: Lens; width: number; height: number; focalPx: number; /** Distances along each ray, km; 0 where nothing is. */ way: GPUTexture; /** The state of the light meter, which holds the f-number at `lens.reads`. */ metered: GPUBuffer; /** How far the focus goes on to what it finds, as the exposure does. */ share: number }

export class FocusPass {
  private readonly pipes = new Map<Entry, GPUComputePipeline>(); private asked = false; private failed = false;
  private readonly row: GPUBuffer; /** The opening of the picture being made (opening.wgsl `Opening`), always filled: its first 48 bytes are what points and rays that are drawn elsewhere bind, after `encode`. */ readonly opening: GPUBuffer; private readonly tally: GPUBuffer; private readonly works: GPUBuffer; private readonly stamp: GPUBuffer; private readonly levels: GPUBuffer[]; private readonly even: GPUSampler;
  private planes: { size: string; behind: GPUTexture; before: GPUTexture; radii: GPUTexture; behindSpread: GPUTexture; beforeSpread: GPUTexture } | null = null;
  private groups: { of: unknown[]; list: GPUBindGroup[] } | null = null;
  private own: { size: string; light: GPUBuffer; picture: GPUTexture } | null = null;
  private stampOf: Lens['pupil'] | null = null; private told = '';
  private view = { width: 1, height: 1, focalPx: 1 }; private reading: Promise<[number, number, number, number]> | null = null;
  /** The shaders are not there yet: another frame shows it. */
  pending = false;
  constructor(private readonly device: GPUDevice, private readonly onReady: () => void) {
    const buffer = (label: string, size: number, usage: number) => device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
    this.row = buffer('focus', 4 * FOCUS_FLOATS, GPUBufferUsage.UNIFORM); this.opening = buffer('opening of the lens', FOUND_BYTES, GPUBufferUsage.STORAGE | GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_SRC); this.tally = buffer('focus, counts', TALLY_BYTES, GPUBufferUsage.STORAGE);
    this.works = buffer('focus, work', 16 * (2 * LEVELS + 1), GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT); this.stamp = buffer('focus, stamp', 4 * ROWS * SIDE * SIDE, GPUBufferUsage.STORAGE);
    this.levels = Array.from({ length: LEVELS }, () => buffer('focus, level', 16, GPUBufferUsage.UNIFORM));
    this.even = device.createSampler({ label: 'focus', magFilter: 'linear', minFilter: 'linear' });
    this.tell(null, this.view);
  }
  get ready(): boolean {
    if (!this.asked) {
      this.asked = true; const module = this.device.createShaderModule({ code: focusCode(), label: 'focus' });
      void Promise.all(ENTRIES.map(async entryPoint => { this.pipes.set(entryPoint, await computePipeline(this.device, `focus, ${entryPoint}`, { label: entryPoint, layout: 'auto', compute: { module, entryPoint } })); }))
        .then(() => this.onReady(), (e: unknown) => { this.failed = true; this.onReady(); console.error('The lens did not compile: all is drawn sharp.', e); });
    }
    this.pending = !this.failed && this.pipes.size < ENTRIES.length;
    return !this.failed && !this.pending;
  }
  private sized(width: number, height: number) {
    const size = `${width}x${height}`; if (this.planes?.size === size) return this.planes;
    this.drop();
    // Whole texels of the coarsest level, so that every level's texel covers a square of pixels.
    const w = PAD * Math.ceil(width / PAD), h = PAD * Math.ceil(height / PAD), make = (label: string, format: GPUTextureFormat = 'rgba16float') => this.device.createTexture({ label: `focus, ${label}`, size: [w, h], mipLevelCount: LEVELS, format, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.levels.forEach((b, l) => this.device.queue.writeBuffer(b, 0, new Uint32Array([l, Math.ceil(width / 2 ** l), Math.ceil(height / 2 ** l), 0])));
    return this.planes = { size, behind: make('behind'), before: make('before'), radii: make('discs', 'rg32float'), behindSpread: make('behind, spread'), beforeSpread: make('before, spread') };
  }
  private bound(light: GPUBuffer, way: GPUTexture, metered: GPUBuffer, P: NonNullable<FocusPass['planes']>): GPUBindGroup[] {
    const of = [light, way, metered, P]; if (this.groups && of.every((x, i) => x === this.groups!.of[i])) return this.groups.list;
    const buffer = (binding: number, b: GPUBuffer) => ({ binding, resource: { buffer: b } }), mip = (binding: number, t: GPUTexture, baseMipLevel: number) => ({ binding, resource: t.createView({ baseMipLevel, mipLevelCount: 1 }) });
    const group = (entry: Entry, entries: GPUBindGroupEntry[]) => this.device.createBindGroup({ label: entry, layout: this.pipes.get(entry)!.getBindGroupLayout(0), entries });
    const row = buffer(0, this.row), lit = buffer(1, light), far = { binding: 2, resource: way.createView() }, found = buffer(3, this.opening), from = (l: number) => [mip(8, P.behind, l), mip(9, P.before, l), mip(10, P.radii, l)], to = (l: number) => [mip(11, P.behind, l), mip(12, P.before, l), mip(13, P.radii, l)];
    const list = [group('focus_find', [row, lit, far, buffer(4, this.tally)]), group('focus_set', [row, found, buffer(4, this.tally), buffer(5, this.works), buffer(6, metered)]), group('focus_stamp', [row, found, buffer(14, this.stamp)]),
      group('focus_apart', [row, lit, far, found, ...to(0)]),
      ...Array.from({ length: LEVELS - 1 }, (_, i) => group('focus_coarser', [row, buffer(7, this.levels[i + 1]!), ...from(i), ...to(i + 1)])),
      ...Array.from({ length: LEVELS }, (_, l) => group('focus_spread', [row, found, buffer(7, this.levels[l]!), ...from(l), mip(11, P.behindSpread, l), mip(12, P.beforeSpread, l), buffer(14, this.stamp)])),
      group('focus_together', [row, lit, far, found, { binding: 8, resource: P.behindSpread.createView() }, { binding: 9, resource: P.beforeSpread.createView() }, { binding: 15, resource: this.even }])];
    this.groups = { of, list }; return list;
  }
  /** The opening of a picture in which this pass does not run: as the lens says it by itself. Null: a pinhole. */
  tell(lens: Lens | null, view: { width: number; height: number; focalPx: number }): void {
    const row = openingRow(lens ? openingOf(lens, view) : PINHOLE), key = row.join(); this.view = { ...view }; if (key === this.told) return; this.told = key; this.device.queue.writeBuffer(this.opening, 0, new Float32Array([...row, 0, 1, 0, 0]));
  }
  encode(enc: GPUCommandEncoder, light: SceneLight, f: FocusFrame): void {
    if (!this.ready) return;
    const { device: dev, works } = this, { width, height, focalPx, lens } = f, P = this.sized(width, height), groups = this.bound(light.buffer, f.way, f.metered, P); this.view = { width, height, focalPx };
    dev.queue.writeBuffer(this.row, 0, focusRow(lens, { width, height, stride: light.stride, focalPx, packed: light.packed, share: f.share }));
    this.told = 'by the picture'; if (lens.pupil && this.stampOf !== lens.pupil) dev.queue.writeBuffer(this.stamp, 0, pupilStamps(lens.pupil)); this.stampOf = lens.pupil ?? null;
    const p = enc.beginComputePass({ label: 'focus' }), at = (entry: Entry, i: number) => { p.setPipeline(this.pipes.get(entry)!); p.setBindGroup(0, groups[i]!); };
    at('focus_find', 0); p.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8)); at('focus_set', 1); p.dispatchWorkgroups(1); at('focus_stamp', 2); p.dispatchWorkgroups(1); p.end();
    // Its own pass: a buffer is not written and dispatched from in one.
    const q = enc.beginComputePass({ label: 'focus, discs' }), go = (entry: Entry, i: number, work: number) => { q.setPipeline(this.pipes.get(entry)!); q.setBindGroup(0, groups[i]!); q.dispatchWorkgroupsIndirect(works, 16 * work); };
    go('focus_apart', 3, 0); for (let l = 1; l < LEVELS; l++) go('focus_coarser', 3 + l, l); for (let l = 0; l < LEVELS; l++) go('focus_spread', 3 + LEVELS + l, LEVELS + l); go('focus_together', 3 + 2 * LEVELS, 2 * LEVELS); q.end();
  }
  /** The same for a film, whose light comes in a texture that is kept from frame to frame: into another one, which the film then takes. */
  encodePicture(enc: GPUCommandEncoder, scene: GPUTexture, f: FocusFrame): GPUTexture {
    if (!this.ready) return scene;
    const { width, height } = f, size = `${width}x${height}`, stride = 16 * Math.ceil(width / 16), at = (buffer: GPUBuffer) => ({ buffer, bytesPerRow: 16 * stride });
    if (this.own?.size !== size) { this.dropOwn(); this.own = { size, light: this.device.createBuffer({ label: 'focus, light', size: 16 * stride * height, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }), picture: this.device.createTexture({ label: 'focus, picture', size: [width, height], format: 'rgba32float', usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC }) }; }
    const { light, picture } = this.own; enc.copyTextureToBuffer({ texture: scene }, at(light), [width, height]);
    this.encode(enc, { buffer: light, stride, packed: false }, f);
    enc.copyBufferToTexture(at(light), { texture: picture }, [width, height]); return picture;
  }
  /** What was found last: the sharp distance, m (Infinity: without end), the lens's width, m, its f-number (0: it has none), and the radius of the largest disc, pixels. With the size and the focal length of that picture. */
  async read(): Promise<{ focusM: number; widthM: number; ratio: number; mostPx: number; width: number; height: number; focalPx: number } | null> {
    const view = { ...this.view }; this.reading ??= (async () => {
      const to = this.device.createBuffer({ label: 'focus, read', size: FOUND_BYTES, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), enc = this.device.createCommandEncoder(); enc.copyBufferToBuffer(this.opening, 0, to, 0, FOUND_BYTES); this.device.queue.submit([enc.finish()]);
      try { await to.mapAsync(GPUMapMode.READ); const f = new Float32Array(to.getMappedRange()); return [f[1]!, f[0]!, f[11]!, f[12]!] as [number, number, number, number]; } finally { to.destroy(); this.reading = null; }
    })();
    const [near, widthM, ratio, mostPx] = await this.reading; return !(widthM > 0) ? null : { focusM: near > 0 ? 1 / near : Infinity, widthM, ratio, mostPx, ...view };
  }
  /** The picture that the film has taken last, where a lens was on. */
  get kept(): GPUTexture | undefined { return this.own?.picture; }
  private dropOwn() { if (this.own) retire(this.device, this.own.light, this.own.picture); this.own = null; }
  private drop() { const p = this.planes; if (p) retire(this.device, p.behind, p.before, p.radii, p.behindSpread, p.beforeSpread); this.planes = null; this.groups = null; }
  /** Where nothing is out of focus nothing of the picture's size is kept. */
  rest(): void { this.pending = false; if (!this.planes && !this.own) return; this.drop(); this.dropOwn(); }
  destroy(): void { this.drop(); this.dropOwn(); for (const b of [this.row, this.opening, this.tally, this.works, this.stamp, ...this.levels]) b.destroy(); }
}

import { AIRS, airKey, airWork, reach } from './air-for';
/** The star system's layer on the graphics card: what the galaxy's passes read of it (docs/planet-architecture.md 2.11, 3.3). */
import { Table } from '../table';
import type { Jobs } from '../jobs';
import type { Item } from '../kind';
import type { Part, Tree } from '../../kinds/tree/index';
import { noteFault } from '../../core/spawn';
import { computePipeline } from '../gpu/pipelines';
import { retire } from '../gpu/retired';
import traceWgsl from './shaders/trace.wgsl?raw';
import airWgsl from './shaders/air.wgsl?raw';
import mistWgsl from './shaders/mist.wgsl?raw';
import landWgsl from '../../kinds/planet/land/shaders/land.wgsl?raw';
import landAboutWgsl from '../../kinds/planet/land/shaders/land-about.wgsl?raw';
import lightWgsl from './shaders/light.wgsl?raw';
import packedLightWgsl from '../volume/shaders/packed-light.wgsl?raw';
import { cameraFocalPx, cameraRotationMatrix, type CameraState, type FlightFrames } from '../../core/camera';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import { airOver } from './air';
import { DARK_SKY, skyFrom } from './day-sky';
import { AirBuffer, type GasNow } from './air-buffer';
import { SiteCloud } from './cloud';
import { bodyFrame, lighting, pixelsOf, withoutDiscs, starsFrom, type Bands, type BodyFrame } from './frame';
import { heatSoon, LandStore, type LandOptions } from '../../kinds/planet/land/store';
import type { PageName } from '../../kinds/planet/land/table';
import type { V3 } from '../../core/sunlight';
import type { BodyScene, Sphere } from './scene';
import { greyGlow, greySoon } from './warm';
import { wet } from '../../kinds/planet/living/record';
import { waterOf, waterSteps } from '../../kinds/planet/living/water';
import { Kept } from './kept';
import { LivingPass } from '../../kinds/planet/living/pass';
import { BodyTables } from './tables';
import { partsKey, readyFor, withParts, type AirNow, type PartLayer, type TracePart } from './parts';
import { RingLayer } from '../../kinds/ring/ring';
import { giantLook } from '../../kinds/planet/giants/look';
import { StarLayer } from '../../kinds/star/star';
import { NeutronLayer } from '../../kinds/star/neutron';
import { NovaShellLayer } from '../../kinds/star/nova-shell';
import { FeedingLayer } from '../../kinds/star/feeding';
import { GasStarLayer } from '../../kinds/star/gas-star';
import { GiantLayer } from '../../kinds/star/giant';
import { SunLayer } from '../../kinds/star/sun';
import { CoronaLayer, sunLikeOrFast } from '../../kinds/star/corona';
import { HoleLayer, type SkyReader } from '../../kinds/black-hole/layer';
import { CloseGround } from '../../kinds/planet/land/close';
import { ZodiacLayer } from './zodiac';
import { SmallLayer } from './small';
import { ThrownLayer } from './thrown';
import { AuroraLayer } from './aurora';
import { MirageLayer } from './mirage';
import { SunviewLayer, sunviewPart } from './sunview';
import { TownLayer } from './lamps';
import { BentLayer, type SkyStars } from '../light/lens/view';
import { BirthLayer } from '../../kinds/young-disc/layer';
import { MistLayer, mistAt, mistNext, mistPart } from './mist-part';
import { CutLayer, cutTo, gasBallPart, hasGas, hasRingForms, hasTilted, ringFormsPart, tiltedPart } from './cut';
import { FumeLayer, fumePart, withFume, type FumeNow } from './fume';
import { ThingSunLayer } from './thingsun';
import type { SunView } from '../light/sun';

/** Struct View of engine/body/shaders/trace.wgsl. */
export const ViewRows = new Table('VIEW', { size: ['width', 'height', 'focal', 'omega'], count: ['balls:u32', 'sources:u32', 'sun:u32', 'giant:u32'], first: ['towns:u32', 'birth:u32', 'things:u32', 'aurora:u32'], more: ['remnants:u32', 'pad0:u32', 'pad1:u32', 'pad2:u32'] } as const);

export const bodyTraceCode = (parts: readonly TracePart[] = []) => (t => parts.includes(fumePart) ? withFume(t) : t)(cutTo(withParts(resolveWgslModule('engine/body/shaders/trace.wgsl', {
  'engine/body/shaders/trace.wgsl': traceWgsl, 'engine/body/shaders/light.wgsl': lightWgsl, 'engine/body/shaders/air.wgsl': airWgsl, 'engine/body/shaders/mist.wgsl': mistWgsl, 'kinds/planet/land/shaders/land.wgsl': landWgsl, 'kinds/planet/land/shaders/land-about.wgsl': landAboutWgsl, 'engine/volume/shaders/packed-light.wgsl': packedLightWgsl,
}), parts), parts.map(p => p.id)));
const M_PER_PC = 3.0856775814913673e16, SR_PER_ARCSEC2 = (Math.PI / 648000) ** 2;
/** Strips the picture is traced in, a pass each, so that no single one holds the graphics card for long. */
const STRIPS = 8;
/** How long pages of ground are kept when no star system is in the scene. */
const GROUND_KEPT_MS = 30_000;
/** Pixels kept round a covered disc where the march still runs: the raster and the tent read that far. */
const MARGIN_PX = 8;

/** A flattened planet hides no more than its pole does. */
const narrowest = (s: Sphere) => s.planet?.giant ? s.radiusM / giantLook(s).inv : s.radiusM;
const WATERS = new Kept<Float32Array<ArrayBuffer>>(4);
const PARTS: { id: string; wanted(scene: BodyScene): boolean; make(device: GPUDevice, ready: () => void, pass: BodyPass): PartLayer }[] = [
  { id: 'rings', wanted: s => s.spheres.some(x => x.ring || x.tilted), make: (d, ready) => new RingLayer(d, ready) },
  // Only in bands that show it: `ask`.
  { id: 'corona', wanted: s => s.spheres.some(sunLikeOrFast), make: (d, ready) => new CoronaLayer(d, ready) },
  { id: 'novashell', wanted: NovaShellLayer.wanted, make: (d, ready) => new NovaShellLayer(d, ready) },
  { id: 'sun', wanted: SunLayer.wanted, make: (_, ready) => new SunLayer(ready) },
  { id: 'giant', wanted: GiantLayer.wanted, make: () => new GiantLayer() },
  { id: 'star', wanted: StarLayer.wanted, make: d => new StarLayer(d) },
  { id: 'gassy', wanted: GasStarLayer.wanted, make: () => new GasStarLayer() },
  { id: 'feeding', wanted: FeedingLayer.wanted, make: (_, ready) => new FeedingLayer(ready) },
  { id: 'neutron', wanted: NeutronLayer.wanted, make: (_d, ready) => new NeutronLayer(ready) },
  // In a scene of bent light the sky's layer has the hole's slot (engine/light/lens/shaders/look.wgsl): a hole with a disc is then an even ball.
  { id: 'hole', wanted: s => HoleLayer.wanted(s) && !s.bent, make: (d, ready) => new HoleLayer(d, ready) },
  { id: 'birth', wanted: BirthLayer.wanted, make: (d, ready) => new BirthLayer(d, ready) },
  { id: 'gas', wanted: hasGas, make: () => new CutLayer(gasBallPart) }, { id: 'tilted', wanted: hasTilted, make: () => new CutLayer(tiltedPart) }, { id: 'ringforms', wanted: hasRingForms, make: () => new CutLayer(ringFormsPart) },
  { id: 'living', wanted: LivingPass.wanted, make: (d, ready) => new LivingPass(d, ready) },
  { id: 'close', wanted: CloseGround.wanted, make: d => new CloseGround(d) },
  { id: 'sunview', wanted: SunviewLayer.wanted, make: (d, ready, pass) => new SunviewLayer(d, () => bodyTraceCode([sunviewPart]), ready, pass.veil) },
  { id: 'towns', wanted: TownLayer.wanted, make: () => new TownLayer() },
  // By what stands in the world, not by the scene: `thingsIn`.
  { id: 'thingsun', wanted: s => s.spheres.some(x => x.albedo !== undefined), make: (_d, _r, pass) => new ThingSunLayer(() => pass.sun!) },
  { id: 'thrown', wanted: ThrownLayer.wanted, make: () => new ThrownLayer() },
  { id: 'mirage', wanted: MirageLayer.wanted, make: () => new MirageLayer() },
  { id: 'aurora', wanted: AuroraLayer.wanted, make: (_d, ready) => new AuroraLayer(ready) },
  { id: 'small', wanted: SmallLayer.wanted, make: (d, ready, pass) => new SmallLayer(d, ready, () => pass.jobs(), (ground, tree) => pass.plant?.(ground, tree)) },
  { id: 'zodiac', wanted: ZodiacLayer.wanted, make: d => new ZodiacLayer(d) },
  { id: 'bent', wanted: BentLayer.wanted, make: (d, ready) => new BentLayer(d, ready) },
  // And where the list of mist has had some in this system.
  { id: 'mist', wanted: MistLayer.wanted, make: () => new MistLayer() },
  // Asked for by the things of a scene (`fume`), not by the scene.
  { id: 'fume', wanted: () => false, make: () => new FumeLayer() },
];

/** The parts a scene asks for by itself; `mist` and `fume` may come with its things, `thingsun` stands only where there are any. */
export const partsWanted = (scene: BodyScene): string[] => PARTS.filter(P => P.wanted(scene)).map(P => P.id);

export class BodyPass {
  /** The system in the scene. Without one no pass runs, and every other pass draws as if this did not exist. */
  scene: BodyScene | null = null;
  frame: BodyFrame | null = null;
  /** The galaxy by direction (engine/volume/far-sky.ts), where it is kept: what bent rays read. */
  sky: SkyReader | null = null;
  /** Every star round the eye, for a sky through bent space (engine/light/lens/view.ts). */
  stars: SkyStars | null = null;
  light!: GPUTexture; through!: GPUTexture; dist!: GPUTexture;
  /** One texel: dust column and light in front of the system (front.wgsl). */
  readonly front: GPUTexture;
  /** For the observation uniform: on, scene units per km, where the star field starts (scene units). */
  readonly cfg = new Float32Array(4);
  /** Pixel of the nearest body and its depth from the eye, scene units. */
  readonly at = new Float32Array(3);
  /** Cones in which an opaque body near by hides the whole galaxy: direction on scene axes and cosine. */
  readonly hidden = new Float32Array(8);
  overhead = DARK_SKY;
  /** The grounds of all spheres that have any. */
  land: LandStore;
  private landOf: BodyScene | null = null; private landKey = ''; private landVersion = 0;
  /** Set by tests: pages of the ground kept besides those read. */
  keep: readonly PageName[] = [];
  /** Set by tests to make the pages here, without workers. */
  makePage?: LandOptions['make'];
  /** Layers of the store of ground pages: read when the first ground comes. */
  landLayers?: number;
  private made?: GPUComputePipeline;
  /** Optional parts (parts.ts), each made with the first scene that has it; the trace with a set of them is made in the background, and until then the largest set that is ready is drawn. */
  private readonly layers: (PartLayer | undefined)[] = []; private readonly sets = new Map<string, GPUComputePipeline | null>(); private drawn: PartLayer[] = [];
  /** Lent by the renderer: stands the tree of a small world's leaf on its ground. */
  plant?: (ground: string, tree: Item<Tree, Part>) => void;
  /** The engine's one queue of work, lent by the renderer. */
  jobs: () => Jobs = () => { throw new Error('No queue of work was lent to the body pass'); };
  /** Lent by the host of things (engine/surface/host.ts): the sun view, and whether anything stands in this scene or is wanted there. */
  sun?: SunView;
  thingsIn: (scene: BodyScene) => boolean = () => false;
  private get shadows(): ThingSunLayer | undefined { return this.drawn.find((l): l is ThingSunLayer => l instanceof ThingSunLayer); }
  /** Does the trace itself darken what lies in the shadow of things? Then nobody else may. */
  get shaded(): boolean { return !!this.shadows; }
  /** The things of this picture are chosen, and the sun view knows them. After `write`, before `encode`. */
  shade(): void { const l = this.shadows; if (this.scene && l?.shade(this.tables.room('thingsun'))) this.bg = null; }
  /** Parts that are left out (engine/gpu/losses.ts): the trace is then what it is while their shader is still being made. */
  without: (id: string) => boolean = () => false;
  /** Shadows of land and clouds in the haze (sunview.ts): the setting of that name. */
  hazeShadows = false;
  /** Text of `veil_on` (sunview-make.wgsl): where clouds, smoke or rain lie on a line towards a sun. Set before the first scene that has air. */
  veil?: string;
  /** The parts in the trace now, with how large the costly ones are in the picture, in doublings: what a trace was timed for says nothing of one much larger. */
  get parts(): string { return [partsKey(this.drawn.map(l => l.part)), ...(['living', 'hole'] as const).map(id => Math.ceil(Math.log2(1 + this.shows(id))))].join(' '); }
  /** Radius of the largest living planet or hole that the trace draws in the last picture, pixels; 0 without one. */
  shows(id: 'living' | 'hole'): number {
    const f = this.frame;
    return this.scene && f && this.drawn.some(l => l.part.id === id) ? Math.max(0, ...f.order.map((s, i) => (id === 'living' ? s.planet : s.hole) ? pixelsOf(f, i) : 0)) : 0;
  }
  /** What bends the light of single stars in the picture last written. */
  get starBend() { return this.scene ? this.drawn.map(l => l.starBend).find(b => b) ?? null : null; }
  private readonly view: GPUBuffer;
  /** Light sent out by heat, a layer for each lit sphere, and what each layer holds. */
  private readonly tables: BodyTables; private warmOf: string[] = [];
  private readonly air: AirBuffer; private airOf = '';
  /** The cloud over an old place, for the march of the air; things take it into theirs too. */
  readonly cloud: SiteCloud;
  /** Its grid, for others who keep a buffer of the air: `words` stand behind AIR_BYTES. Null: there is none, and they need nothing of it. */
  get gas(): GasNow | null { const { words, version } = this.cloud; return words ? { words, version } : null; }
  /** How many loose things may fly about the place, for the pass that draws them (engine/surface/loose.ts). */
  get loose(): number { return this.cloud.loose; }
  private buffers: GPUBuffer[] = [];
  private bg: GPUBindGroup | null = null;
  private readonly strips: { rows: GPUBuffer; bg?: GPUBindGroup }[];

  constructor(private readonly device: GPUDevice, private readonly onLand: () => void = () => {}) {
    this.land = new LandStore(device, [], onLand);
    this.tables = new BodyTables(device);
    this.view = device.createBuffer({ label: 'body view', size: 16 * ViewRows.rows, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.cloud = new SiteCloud(onLand);
    this.air = new AirBuffer(device, 'air');
    this.strips = Array.from({ length: STRIPS }, () => this.strip());
    this.front = device.createTexture({ label: 'layer front', size: [1, 1], format: 'rgba32float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.size(1, 1);
  }

  private get plan(): GPUComputePipelineDescriptor {
    return { label: 'body trace', layout: 'auto', compute: { module: this.device.createShaderModule({ code: bodyTraceCode(), label: 'body trace' }), entryPoint: 'body_trace' } };
  }
  /** Compiled at the first system, not before. compile() does it in the background; who draws without having waited pays for it there. */
  private get pipe(): GPUComputePipeline { return this.drawn.length ? this.sets.get(partsKey(this.drawn.map(l => l.part)))! : this.made ??= this.device.createComputePipeline(this.plan); }
  get compiled(): boolean { return !!this.made; }
  /** The plain trace and the tables of a first system, in the background: the frame that shows it finds them there. It is shown then, whatever its parts still need: they come in as their traces stand (`choose`). */
  async prepare(scene: BodyScene): Promise<void> {
    const bands = this.bands, tables = async () => {
      if (!bands) return;
      for (const s of scene.spheres) if (s.air) await AIRS.soon(airKey(s, bands), airWork(s, bands));
      const { suns, days } = lighting(scene, bands);
      // A ground is drawn as a plain sphere until its pages come.
      for (const { sphere, day } of days) { if (!scene.calm) await greySoon(sphere, day, suns); if (sphere.land) await heatSoon(day, suns, sphere.land); }
    };
    this.ask(scene);
    await Promise.all([this.compile(), tables()]);
  }
  /** Once every trace asked for so far stands or was refused: for a picture that is taken once. */
  async whole(): Promise<void> { while (this.makings.size) await Promise.all(this.makings.values()); }
  /** The bands of the last picture. */
  private bands?: Bands;
  private making?: Promise<void>;
  compile(): Promise<void> {
    if (this.made) return Promise.resolve();
    return this.making ??= computePipeline(this.device, 'body trace', this.plan, true).then(p => { this.made ??= p; }).finally(() => { this.making = undefined; });
  }

  /** The parts this scene has, and the trace with them, asked for in the background. A shader that is refused is said once, and its parts stay away. */
  private ask(scene: BodyScene): { wanted: PartLayer[] } {
    const wanted = PARTS.flatMap((P, i) => (P.wanted(scene) || P.id === 'fume' && !!this.fumeNow || P.id === 'mist' && this.mistIn === scene.frame.id) && !this.without(P.id) && (P.id !== 'corona' || !!this.bands && CoronaLayer.wanted(scene, this.bands, this.covered) && !scene.bent && !scene.spheres.some(s => s.hole || s.shell)) && (P.id !== 'sunview' || this.hazeShadows) && (P.id !== 'thingsun' || !!this.sun && this.thingsIn(scene)) ? [this.layers[i] ??= P.make(this.device, this.onLand, this)] : []), parts = wanted.map(l => l.part), living = parts.filter(p => p.id === 'living' || p.id === 'gas');
    // A living world with much on it takes the longest of all: its sea, clouds and air have a smaller trace first, and the picture goes over to the whole one when that stands.
    if (living.length && parts.length > living.length && !this.sets.has(partsKey(parts))) this.trace(living);
    this.trace(parts);
    if (MistLayer.likely(scene) && !parts.includes(mistPart) && !this.without('mist')) this.trace([...parts, mistPart]);
    return { wanted };
  }
  /** One trace, asked for once. A picture waits for it: it does not stand behind the shaders of things. */
  private trace(parts: readonly TracePart[]): void {
    const key = partsKey(parts), label = `body trace, ${key}`;
    if (key && !this.sets.has(key)) {
      this.sets.set(key, null); this.waiting++;
      this.makings.set(key, computePipeline(this.device, label, { ...this.plan, label, compute: { module: this.device.createShaderModule({ code: bodyTraceCode(parts), label }), entryPoint: 'body_trace' } }, true)
        .then(p => { this.sets.set(key, p); }, (e: unknown) => { console.error(`Cannot be drawn: ${key}.`, e); }).finally(() => { this.waiting--; this.makings.delete(key); this.onLand(); }));
    }
  }
  private readonly makings = new Map<string, Promise<void>>();
  /** As many of them as the traces made so far can draw. */
  /** A star's disc is covered: its corona shows from the next picture on. */
  private covered = false;
  private choose(scene: BodyScene): void {
    const { wanted } = this.ask(scene); this.giveBack(wanted);
    const parts = wanted.map(l => l.part);
    const now = readyFor(parts, k => !!this.sets.get(k)), drawn = wanted.filter(l => now.includes(l.part));
    if (partsKey(drawn.map(l => l.part)) === partsKey(this.drawn.map(l => l.part))) return;
    this.drawn = drawn; this.bg = null; for (const s of this.strips) s.bg = undefined;
    this.cut(Math.max(STRIPS, ...drawn.map(l => l.cutInto ?? 0)));
  }
  /** Layers that hold much for one scene alone go when it does. */
  private giveBack(wanted: readonly PartLayer[]): void {
    this.layers.forEach((l, i) => {
      if (!l?.brief || wanted.includes(l)) return;
      this.layers[i] = undefined; retire(this.device, l);
      if (!this.drawn.includes(l)) return;
      // The next choice sees another set, so the trace without it is taken or waited for.
      this.drawn = this.drawn.filter(d => d !== l); this.bg = null; for (const s of this.strips) s.bg = undefined;
    });
  }
  /** The living planet's part of this scene, drawn yet or not: its map is asked for at once, whatever is compiled. */
  private get world(): LivingPass | undefined { return this.scene && LivingPass.wanted(this.scene) ? this.layers.find((l): l is LivingPass => l instanceof LivingPass) : undefined; }
  /** The living planet's part, where it is drawn. */
  get life(): LivingPass | undefined { return this.drawn.find((l): l is LivingPass => l instanceof LivingPass); }
  /** The views from the suns, where they are drawn. */
  get suns(): SunviewLayer | undefined { return this.drawn.find((l): l is SunviewLayer => l instanceof SunviewLayer); }
  /** The picture in this many strips. */
  private cut(count: number): void {
    if (this.strips.length === count) return;
    for (const s of this.strips.splice(count)) retire(this.device, s.rows);
    while (this.strips.length < count) this.strips.push(this.strip());
    this.layStrips();
  }
  private strip() { return { rows: this.device.createBuffer({ label: 'body strip', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) }; }
  private layStrips(): void { this.strips.forEach((s, k) => this.device.queue.writeBuffer(s.rows, 0, new Uint32Array([0, 8 * k * this.stripGroups, 0, 0]))); }
  /** Shaders of parts still being made: a tool that waits for a finished picture waits for them. */
  private waiting = 0;
  get tracing(): boolean { return this.waiting > 0; }
  get partsWaited(): boolean { return this.waiting > 0 || this.fading || this.cloud.waits || this.drawn.some(l => l.waits); }

  /** True when the planes were made again: every pass that reads them must bind again. */
  size(width: number, height: number): boolean {
    if (!this.scene) width = height = 1;
    if (this.light?.width === width && this.light.height === height) return false;
    for (const t of [this.light, this.through, this.dist]) t?.destroy();
    const make = (label: string, format: GPUTextureFormat) => this.device.createTexture({ label, format, size: [width, height],
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.light = make('layer light', 'r32uint');
    this.through = make('layer through', 'rgba8unorm');
    this.dist = make('layer distance', 'r32float');
    this.layStrips();
    this.bg = null;
    return true;
  }

  /** One of the planes could not be made: the next size() makes them again. */
  remake(): void {
    for (const t of [this.light, this.through, this.dist]) t?.destroy();
    this.light = this.through = this.dist = undefined!;
    this.bg = null;
  }

  /** The store of ground pages again with one layer. False when it is that small already. */
  shed(): boolean {
    if (this.landKey.length < 3 || this.landLayers === 1) return false;
    this.landLayers = 1; this.landKey = '';
    return true;
  }

  /** Rows of 8 pixels in a strip. */
  private get stripGroups() { return Math.ceil(this.light.height / 8 / this.strips.length); }

  /** The store for the spheres that have ground. It is made with the first and stays. */
  private grounds(): void {
    const s = this.scene!, lands = s.spheres.filter(x => x.land), key = JSON.stringify(lands.map(x => [x.id, x.radiusM, x.land]));
    if (key !== this.landKey) {
      if (lands.length && this.landKey.length < 3) { this.land.destroy(); this.land = new LandStore(this.device, lands, this.onLand, { make: this.makePage, layers: this.landLayers }); this.bg = null; }
      else if (!lands.length) { if (this.landKey.length > 2) this.noGround(); }
      else this.land.scene(lands);
    } else if (s !== this.landOf) this.land.scene(lands);
    this.landKey = key; this.landOf = s;
    this.land.keep = this.keep;
    this.sameLand();
  }
  /** The store may have grown: its textures are others then. */
  private sameLand(): void { if (this.landVersion !== this.land.version) { this.landVersion = this.land.version; this.bg = null; } }
  /** No ground is drawn any more: its pages go, after a while where no system is in the scene at all. */
  private noGround(): void { this.land.destroy(); this.land = new LandStore(this.device, [], this.onLand); this.landKey = ''; this.landOf = null; this.landVersion = 0; this.bg = null; }
  private aloneSince = 0;

  /** `near`: the star field's usual start, scene units. `seconds` since the last frame, endless after a cut. */
  write(camera: CameraState, frames: FlightFrames, near: number, solidAngleArcsec2: number, bands: Bands, seconds = Infinity): void {
    this.cfg.fill(0); this.at.fill(0); this.hidden.fill(0);
    this.frame = null; this.bands = bands; this.since = seconds; this.overhead = DARK_SKY;
    if (!this.scene) {
      this.aloneSince ||= performance.now();
      if (this.landKey.length > 2 && performance.now() - this.aloneSince > GROUND_KEPT_MS) this.noGround();
      this.giveBack([]); return;
    }
    this.aloneSince = 0;
    this.choose(this.scene);
    this.grounds();
    this.land.update(this.scene, camera, frames, seconds);
    this.sameLand();
    const means = new Map(this.scene.spheres.flatMap(x => { const mean = this.land.mean(x.id, bands); return mean ? [[x.id, { mean: LivingPass.mean(x, mean), row: this.land.row(x.id)! }] as const] : []; }));
    const dev = this.device, f = this.frame = bodyFrame(this.scene, camera, frames, bands, means);
    const focal = cameraFocalPx(camera), unitM = frames.scene.unitPc * M_PER_PC, w = camera.width, h = camera.height;
    const data = [f.balls, f.sources, f.pairs, f.cover];
    if (data.some((d, i) => this.buffers[i]?.size !== d.byteLength)) {
      for (const b of this.buffers) b.destroy();
      this.buffers = data.map(d => dev.createBuffer({ label: 'spheres', size: d.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }));
      this.bg = null;
    }
    this.overhead = skyFrom(f, bands);
    this.covered = CoronaLayer.hidden(f);
    this.from = { camera, frames }; this.cloud.scene(this.scene); this.cloud.colour(bands);
    this.world?.store.choose(f);
    const air = this.writeAir(f, bands);
    this.land.write(this.scene, camera, frames, f, bands, 1 / focal);
    this.writeWarm(f, bands);
    const combed = this.drawn.find((l): l is CoronaLayer => l instanceof CoronaLayer);
    for (const l of this.drawn) { if (l instanceof SunLayer) l.combed = !!combed?.combed; if ('sky' in l) l.sky = this.sky; if ('stars' in l) l.stars = this.stars; if (l instanceof SunLayer || l instanceof AuroraLayer || l instanceof FeedingLayer || l instanceof CoronaLayer || l instanceof NeutronLayer || l instanceof NovaShellLayer) l.jobs = this.jobs; if (l instanceof CloseGround || l instanceof SunviewLayer) l.land = this.land; if (l.write(f, bands, this.scene, { camera, frames, seconds }, air, l.part.tables ? this.tables.room(l.part.id) : undefined)) this.bg = null; }
    // An aurora's maps may have come in this picture.
    this.again(); if (this.aurora) this.air.skyHead(this.aurora.head);
    const first = (id: 'sun' | 'giant' | 'birth' | 'thingsun' | 'neutron' | 'feeding' | 'gassy' | 'corona') => this.drawn.some(l => l.part.id === id) ? this.tables.room(id).first : 0;
    dev.queue.writeBuffer(this.view, 0, ViewRows.patch({ size: { width: w, height: h, focal, omega: solidAngleArcsec2 * SR_PER_ARCSEC2 },
      count: { balls: f.order.length, sources: f.sourceRow.length, sun: first('sun'), giant: first('giant') },
      first: { towns: this.drawn.find((l): l is TownLayer => l instanceof TownLayer && l.lit)?.layer ?? 0, birth: first('birth'), things: first('thingsun'), aurora: this.air.sky }, more: { remnants: first('neutron') + first('feeding') * 256 + first('gassy') * 65536 + first('corona') * 16777216, pad0: 0, pad1: 0, pad2: 0 } }).data);
    const suns = this.suns;
    if (suns) { suns.shared = () => this.shared(); if (!this.bg) suns.views.rebind(); }
    withoutDiscs(f, this.drawn.find((l): l is HoleLayer => l.part.id === 'hole')?.row ?? -1, !this.without('hole'));
    data.forEach((d, i) => dev.queue.writeBuffer(this.buffers[i]!, 0, d.buffer as ArrayBuffer));
    this.bg ??= this.bound();
    this.cfg.set([1, 1e3 / unitM, starsFrom(f, near * unitM) / unitM]);
    const depth = -f.eyeKm[0]![2] * 1e3 / unitM;
    if (depth > 0) this.at.set([w / 2 - f.eyeKm[0]![0] / f.eyeKm[0]![2] * focal, h / 2 - f.eyeKm[0]![1] / f.eyeKm[0]![2] * focal, depth]);
    // The march can leave out what the largest two hide. Suns too: nothing shines through them.
    // Not a hole: light comes round it.
    const r = cameraRotationMatrix(camera), wide = f.eyeKm.map((c, i) => {
      const d = Math.hypot(...c), margin = MARGIN_PX / focal;
      return { c, d, a: Math.asin(Math.min(narrowest(f.order[i]!) / 1e3 / d, 1)) - margin };
    })
      .filter((x, i) => !f.order[i]!.hole && !this.scene!.bent && x.a > 0 && x.d * 1e3 < near * unitM).sort((x, y) => y.a - x.a);
    wide.slice(0, 2).forEach(({ c, d, a }, i) =>
      this.hidden.set([0, 1, 2].map(k => (r[k]! * c[0] + r[3 + k]! * c[1] + r[6 + k]! * c[2]) / d).concat(Math.cos(a)), 4 * i));
  }

  /** Buffers and textures that the trace and the views from the suns both read. */
  private shared(): GPUBindGroupEntry[] {
    return [...this.buffers.map((buffer, i) => ({ binding: 1 + i, resource: { buffer } })),
      { binding: 8, resource: { buffer: this.land.data } }, { binding: 9, resource: { buffer: this.land.heads } }, { binding: 10, resource: this.land.sampler }, { binding: 15, resource: { buffer: this.air.buffer } },
      ...[this.land.tiles.height, this.land.tiles.share, this.land.tiles.state, this.land.tiles.cover].map((t, i) => ({ binding: 11 + i, resource: t.createView({ dimension: '2d-array' }) }))];
  }
  private bound(pipe = this.pipe, targets = [this.light, this.through, this.dist], mirror?: GPUTextureView): GPUBindGroup {
    return this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: this.view } },
      { binding: 16, resource: this.tables.texture.createView({ dimension: '2d-array' }) },
      ...this.shared(),
      ...targets.map((t, i) => ({ binding: 5 + i, resource: t.createView() })),
      ...this.drawn.flatMap(l => l.entries()).map(e => mirror && e.binding === 25 ? { ...e, resource: mirror } : e),
    ] });
  }
  private writeWarm(f: BodyFrame, bands: Bands): void {
    if (this.tables.lay([['heat', Math.max(f.days.length, 1)], ...[...this.drawn].sort((a, b) => Number(!!a.part.last) - Number(!!b.part.last)).flatMap(l => l.part.tables ? [[l.part.id, l.part.tables] as const] : [])])) { this.warmOf = []; this.bg = null; }
    const room = this.tables.room('heat');
    const suns = f.sourceRow.map(r => f.order[r]!).filter(s => s.albedo === undefined);
    f.days.forEach(({ sphere, day }, z) => {
      const own = sphere.land ? this.land.glow(sphere.id, bands) : null, key = JSON.stringify([sphere.id, bands, own?.name ?? [day.suns, day.spin, sphere.albedo, sphere.inertia]]);
      if (key === this.warmOf[z]) return;
      this.warmOf[z] = key;
      room.put(z, own?.map() ?? greyGlow(sphere, day, suns, bands, !!this.scene!.calm));
    });
  }

  /** The one ball whose air is drawn, a living planet where there is one, its row (-1: none) and the colour of its ground in the air's tables. Things on the ground ask here too. */
  airy(f: BodyFrame, bands: Bands): { row: number; s: Sphere | undefined; ground: V3 } {
    const ball = this.life?.store.ball, row = ball ? ball.air ? f.order.indexOf(ball) : -1 : f.order.findIndex(s => s.air), s = f.order[row], bare = s && this.land.mean(s.id, bands), mean = bare && LivingPass.mean(s, bare);
    return { row, s, ground: (mean ?? [0, 1, 2].map(() => s?.albedo ?? 0)).map(x => Math.round(x * 50) / 50) as V3 };
  }
  /** Its tables are made again only when the air or the bands change; the ground's colour is added to them. */
  private writeAir(f: BodyFrame, bands: Bands): AirNow {
    if (this.air.lay(this.gas, this.fumeNow, this.aurora?.now)) { this.airOf = this.waterOf = ''; this.bg = null; }
    const { row, s, ground } = this.airy(f, bands);
    const key = s ? JSON.stringify([s.air, s.radiusM, s.gravity, bands, ground, ...s.planet ? [reach(s)] : []]) : 'none';
    if (key !== this.airOf) { this.airOf = key; this.air.tables(this.airNow = s ? airOver(AIRS.get(airKey(s, bands), airWork(s, bands)), ground) : new Float32Array(4)); }
    this.air.row(this.airRow = Math.max(row, 0));
    this.writeWater(s, bands);
    return { tables: this.airNow, key, ground };
  }
  /** Falling water and cloud of things, for the march of the air in this picture; null: none. After `write`, before `encode`. */
  mist(things: Float32Array<ArrayBuffer> | null): Float32Array<ArrayBuffer> | null {
    let rows = this.scene && this.from ? this.cloud.among(things, this.scene, this.from.camera, this.from.frames) : things;
    if (this.aurora && this.scene) rows = this.aurora.lit(rows, this.scene, { tables: this.airNow });
    if (rows && rows[0]! > 0 && this.scene) {
      this.mistIn = this.scene.frame.id;
      // None before the trace has the part; then it comes in softly, however long the last picture stood. After a cut, and where the part was there from the start, it is whole.
      this.mistShare = mistNext(this.mistShare, this.misty, this.since);
      if (this.fading) this.onLand();
      rows = mistAt(rows, this.mistShare);
    } else this.mistShare = 1;
    this.air.mist(rows);
    return rows;
  }
  private from: { camera: CameraState; frames: FlightFrames } | null = null;
  /** The system whose things have had mist: the trace keeps it from then on. */
  private get misty(): boolean { return this.drawn.some(l => l instanceof MistLayer); }
  /** Mist is on its way in: each picture asks for the next. */
  private get fading(): boolean { return this.misty && this.mistShare < 1; }
  private mistIn = ''; private mistShare = 1; private since = Infinity;
  /** Fire and smoke of things, as `mist`; the trace has them in it from the picture on that its shader is there. */
  fume(now: FumeNow | null): void {
    if (!now && !this.fumeNow) return;
    this.fumeNow = now;
    // Into a larger buffer the tables of this picture go again; the light in a sea comes with the next.
    this.again();
  }
  private get aurora(): AuroraLayer | undefined { return this.drawn.find((l): l is AuroraLayer => l instanceof AuroraLayer); }
  private again(): void { if (this.air.lay(this.gas, this.fumeNow, this.aurora?.now)) { this.air.tables(this.airNow); this.air.row(this.airRow); this.waterOf = ''; this.bg = null; } }
  private fumeNow: FumeNow | null = null; private airRow = 0;
  /** Under the sea the light in it is solved once for its water and these bands, in slices; until then the water is as clear as air. */
  private writeWater(s: Sphere | undefined, bands: Bands): void {
    const p = s?.planet, need = !!p && wet(p) && (this.life?.store.eyeHighM ?? Infinity) < 12, key = need ? JSON.stringify([p, bands]) : '';
    if (!need || key === this.waterOf) return;
    const work = () => waterSteps(waterOf(p), (c, f) => { let a = 0, all = 0; for (const [um, w] of bands.channels[c]!) { a += w * f(um / (1 + bands.z)); all += w; } return all ? a / all : 0; }, [0.1, 0.1, 0.1]), there = WATERS.peek(key);
    if (!there) { WATERS.soon(key, work).then(() => this.onLand(), (e: unknown) => noteFault('The light under water could not be worked out.', e instanceof Error ? e.stack ?? e.message : String(e))); return; }
    this.waterOf = key; this.water = there; this.air.water(there);
  }
  private waterOf = '';
  /** The light in the sea, once an eye has been under it: things under water ask for the same. */
  water: Float32Array<ArrayBuffer> | null = null;
  private airNow = new Float32Array(4);

  /** The passes before a living planet's trace alone: for tools that let its clouds settle. */
  encodeLife(enc: GPUCommandEncoder): void { this.life?.encode(enc); }
  encode(enc: GPUCommandEncoder, timestampWrites?: GPUComputePassTimestampWrites, between?: () => void): void {
    if (this.life) this.life.ends = this.dist;
    // Fire may have moved the air into another buffer since `write`: the views from the suns read it too.
    if (!this.bg) this.suns?.views.rebind();
    for (const l of this.drawn) l.encode?.(enc, between);
    this.drawStrips(enc, this.pipe, this.bg ??= this.bound(), this.strips, timestampWrites, between);
  }

  async inspect(field: string) {
    const { inspectBody } = await import('./inspect');
    const frame = this.frame, key = this.parts;
    if (!frame || !this.light) throw new RangeError('Body trace is not in yet');
    return inspectBody(this.device, bodyTraceCode(this.drawn.map(l => l.part)), field, this.light.width, this.light.height,
      (enc, pipe, out, mirror) => {
        if (frame !== this.frame || key !== this.parts) throw new RangeError('The body view changed during the reading');
        this.drawStrips(enc, pipe, this.bound(pipe, out, mirror), this.strips.map(({ rows }) => ({ rows })));
      });
  }

  private drawStrips(enc: GPUCommandEncoder, pipe: GPUComputePipeline, bg: GPUBindGroup, strips: { rows: GPUBuffer; bg?: GPUBindGroup | null }[],
    timestampWrites?: GPUComputePassTimestampWrites, between?: () => void) {
    const groups = Math.ceil(this.light.height / 8), count = Math.ceil(groups / this.stripGroups);
    for (let k = 0; k < count; k++) {
      if (k) between?.();
      // The first strip's pass takes the time it starts, the last one's the time it ends.
      const from = k === 0 ? timestampWrites?.beginningOfPassWriteIndex : undefined, to = k === count - 1 ? timestampWrites?.endOfPassWriteIndex : undefined;
      const p = enc.beginComputePass({ label: 'body trace', timestampWrites: timestampWrites && (from !== undefined || to !== undefined)
        ? { querySet: timestampWrites.querySet, beginningOfPassWriteIndex: from, endOfPassWriteIndex: to } : undefined });
      p.setPipeline(pipe);
      p.setBindGroup(0, bg);
      const strip = strips[k]!;
      p.setBindGroup(1, strip.bg ??= this.device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: strip.rows } }] }));
      for (const l of this.drawn) l.groups?.(pipe).forEach((g, i) => p.setBindGroup(2 + i, g));
      p.dispatchWorkgroups(Math.ceil(this.light.width / 8), Math.min(this.stripGroups, groups - k * this.stripGroups));
      p.end();
    }
  }

  destroy(): void {
    this.land.destroy(); for (const l of this.layers) l?.destroy();
    for (const t of [this.light, this.through, this.dist, this.front]) t?.destroy();
    this.tables.destroy(); this.cloud.destroy();
    for (const b of [this.view, this.air, ...this.strips.map(x => x.rows), ...this.buffers]) b.destroy();
  }
}

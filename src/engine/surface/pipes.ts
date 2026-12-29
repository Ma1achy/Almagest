/** The host's shaders: two that serve everybody, and three for each kind, made in the background when the kind is first near. */
import airTablesWgsl from '../../shaders/photometric/body/air.wgsl?raw';
import seaWgsl from '../../shaders/photometric/body/sea.wgsl?raw';
import mistWgsl from '../../shaders/photometric/body/mist.wgsl?raw';
import bodyLightWgsl from '../../shaders/photometric/body/light.wgsl?raw';
import packedLightWgsl from '../../shaders/photometric/packed-light.wgsl?raw';
import { withFume } from '../../photometric/body/fume';
import { computePipeline, renderPipeline } from '../../photometric/gpu/pipelines';
import { kindCode, layoutsOf } from '../compose';
import kindWgsl from '../kind.wgsl?raw';
import { LOOSE_WORDS } from '../../ground/effects/index';
import { matterCode } from '../matter/compose';
import { wgslName, type AnyKind } from '../kind';
import shadeWgsl from '../light/shade.wgsl?raw';
import structWgsl from '../light/view-struct.wgsl?raw';
import carriedWgsl from '../light/carried.wgsl?raw';
import underWgsl from './under.wgsl?raw';
import viewWgsl from '../light/view.wgsl?raw';
import lampViewWgsl from '../light/lamp-view.wgsl?raw';
import { LAMP_SHADES } from '../../photometric/body/thingsun';
import { itemWith, lightWith, mirrorWith, seeWith, shadeWith } from './more';
import groundWgsl from './ground.wgsl?raw';
import { HEAD, headCode } from './head';
import itemLightWgsl from './item-light.wgsl?raw';
import joinWgsl from './join.wgsl?raw';
import lightWgsl from './light.wgsl?raw';
import { LOOSE_MOST, LOOSE_OPEN } from './loose';
import looseWgsl from './loose.wgsl?raw';
import looseDrawWgsl from './loose-draw.wgsl?raw';
import mirrorWgsl from './mirror.wgsl?raw';
import { rayRowCode } from './rays';
import raysWgsl from './rays.wgsl?raw';
import { DEPTH, FORM, SAMPLES, WHAT } from './planes';
import panesWgsl from './panes.wgsl?raw';
import touchWgsl from './touch.wgsl?raw';
import lampLandsWgsl from '../light/lamp-lands.wgsl?raw';
import tintWgsl from '../light/tint.wgsl?raw';
import { TINT_FORMAT } from '../light/lamp-tint';
import noPointsWgsl from './no-points.wgsl?raw';
import { LIGHTS, pointCode } from './points';
import drawWgsl from './points-draw.wgsl?raw';
import pointsJoinWgsl from './points-join.wgsl?raw';
import pointsWgsl from './points.wgsl?raw';
import seeFilmWgsl from './see-film.wgsl?raw';
import seeWgsl from './see.wgsl?raw';

/** The air with the mist in it, shaded from the lamps that have a view, and the light in a sea, which lies behind its tables. */
const airWgsl = `${airTablesWgsl}\n${mistWgsl}\n${seaWgsl}`.replace(/\/\/ #place (lamp_\w+)/g, (_, place: keyof typeof LAMP_SHADES) => LAMP_SHADES[place]);
const named = (k: AnyKind, text: string) => text.replace(/\bK_(pose|matter|veil)\b/g, `${wgslName(k.id)}_$1`);
/** Rows of the list that tells the light pass at which level a thing was drawn: as many as every device's uniform buffer holds. Two levels a row. */
export const LEVEL_ROWS = 4096;
const HEAD_WORDS = `const HEAD_WORDS = ${HEAD.words}u;`;
/** A kind's text for corners alone: matter's table is named, and may not be read. */
const pieceCode = (k: AnyKind): string => `${HEAD_WORDS}\nconst PIECE_WORDS = ${layoutsOf(k).piece.words}u;\n${kindCode(k)}
@group(0) @binding(2) var<storage, read> matter_table: array<vec4u>;`;
/** Has a kind things that are seen through, films as of soap? Its text says so. */
export const hasFilms = (k: AnyKind): boolean => /\bposed_film\b/.test(kindCode(k));
/** Its two stages stand round the usual ones, which are then plain functions. A pane keeps the samples that more.ts gives it. */
const throughFilms = (text: string, panes: boolean): string => `${text.replace('@vertex fn see_corner(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32)', 'fn see_corner(v: u32, i: u32)').replace('@fragment fn see_pixel(', 'fn see_pixel(')}\n${panes ? seeFilmWgsl.replace('select(15u,', 'select(s.mask,') : seeFilmWgsl}`;
export const seeCode = (k: AnyKind): string => { const text = named(k, seeWith(k.gpu, seeWgsl)); return `${pieceCode(k)}\n${hasFilms(k) ? throughFilms(text, !!k.gpu.panes) : text}`; };
/** For any shader that lights ground or things: `view_share` and what it reads, but for the three bindings (light/view.wgsl). */
export const sunViewCode = (): string => `${structWgsl}\n${viewWgsl}\n${lampViewWgsl}\n${carriedWgsl}`;
export const shadeCode = (k: AnyKind): string => `${pieceCode(k)}\n${structWgsl}\n${named(k, shadeWith(k.gpu, shadeWgsl)).replace(/  \/\/ #film\n/, hasFilms(k) ? '  // A film lets the light on.\n  if (posed_film) { return vec4f(0.0, 0.0, -1.0, 1.0); }\n' : '')}`;
/** The same corners with their matter's colour, for the small pictures of lamps. */
export const tintCode = (k: AnyKind): string => {
  const depth = shadeCode(k), pose = /  let c = \w+_pose\(it, piece, v\);\n/;
  if (!pose.test(depth)) throw new Error('The text that draws depth has no corner to colour');
  return `${depth.replace('\n@group(0) @binding(2) var<storage, read> matter_table: array<vec4u>;', '').replace('@vertex fn shade_corner(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> @builtin(position) vec4f', 'var<private> tint_it: Head;\nvar<private> tint_c: Vertex;\nfn shade_corner(v: u32, i: u32) -> vec4f')
    .replace(pose, s => `${s}  tint_it = it;\n  tint_c = c;\n`)}\n${named(k, tintWgsl)}`;
};
export const lightCode = (k: AnyKind): string => `${HEAD_WORDS}\nconst LEVEL_ROWS = ${LEVEL_ROWS};\nconst PIECE_WORDS = ${layoutsOf(k).piece.words}u;\n${packedLightWgsl}\n${bodyLightWgsl}\n${airWgsl}\n${sunViewCode()}\n${kindCode(k)}\n${itemWith(k.gpu, itemLightWgsl)}\n${underWgsl}\n${k.gpu.veil ?? ''}\n${named(k, lightWith(k.gpu, lightWgsl))}`;
export const joinCode = (points = false): string => `${packedLightWgsl}\n${bodyLightWgsl}\n${sunViewCode()}\n${points ? `${HEAD_WORDS}\n${headCode()}\n${pointsJoinWgsl}` : noPointsWgsl}\n${underWgsl}\n${joinWgsl}`;
/** Things so far that they are points of light (points.ts): lit, and drawn. */
export const pointsCode = (): string => `${bodyLightWgsl}\n${airWgsl}\n${sunViewCode()}\n${kindWgsl}\n${headCode()}\n${matterCode()}\n${pointCode()}\n${itemLightWgsl}\n${pointsWgsl}`;
export const spotsCode = (): string => `${headCode()}\n${pointCode()}\n${drawWgsl}`;
/** Loose things on the wind (loose.ts): made and lit, and drawn among the points. */
export const looseCode = (): string => `const LOOSE_WORDS = ${LOOSE_WORDS}u;\nconst LOOSE_MOST = ${LOOSE_MOST}u;\nconst LOOSE_OPEN = ${LOOSE_OPEN};\n${bodyLightWgsl}\n${airWgsl}\n${sunViewCode()}\n${matterCode()}\n${looseWgsl}`;
export const looseDrawCode = (): string => looseDrawWgsl;
/** What still water mirrors, after the join. */
/** Contact shadows, walked in the joined picture. */
/** Where the light of lamps lands, once a picture. */
export const lampLandsCode = (): string => `${bodyLightWgsl}\n${airWgsl}\n${sunViewCode()}\n${lampLandsWgsl}`;
export const touchCode = (): string => `${packedLightWgsl}\n${bodyLightWgsl}\n${airWgsl}\n${sunViewCode()}\n${touchWgsl}`;
/** What the panes of a strip mirror, set beside what the water does. */
export const panesCode = (): string => panesWgsl;
/** `panes`: for windows too. */
export const mirrorCode = (panes = false): string => `${packedLightWgsl}\n${bodyLightWgsl}\n${airWgsl}\n${sunViewCode()}\n${kindWgsl}\n${headCode()}\n${matterCode()}\n${itemLightWgsl}\n${rayRowCode()}\n${raysWgsl}\n${panes ? mirrorWith(mirrorWgsl) : mirrorWgsl}`;
export const groundCode = (): string => `${underWgsl}\n${groundWgsl}`;

const V = 1, F = 2, C = 4;   // GPUShaderStage, which tests do not have
type Entry = GPUBindGroupLayoutEntry;
const uniform = (binding: number, visibility: number): Entry => ({ binding, visibility, buffer: { type: 'uniform' } });
const storage = (binding: number, visibility: number): Entry => ({ binding, visibility, buffer: { type: 'read-only-storage' } });
const texture = (binding: number, visibility: number, sampleType: GPUTextureSampleType, multisampled = false): Entry => ({ binding, visibility, texture: { sampleType, multisampled } });
const sun = (view: number, depth: number, near: number): Entry[] => [uniform(view, C), { binding: depth, visibility: C, texture: { sampleType: 'depth', viewDimension: '2d-array' } }, { binding: near, visibility: C, sampler: { type: 'comparison' } }];
const store = (binding: number, format: GPUTextureFormat): Entry => ({ binding, visibility: C, storageTexture: { format, access: 'write-only' } });

const JOIN: Entry[] = [uniform(0, C), texture(1, C, 'uint'), texture(2, C, 'unfilterable-float'), texture(3, C, 'unfilterable-float'), texture(4, C, 'uint', true), texture(5, C, 'depth', true), store(6, 'r32uint'), store(7, 'rgba8unorm'), store(8, 'r32float'), storage(9, C), texture(13, C, 'uint'), store(14, 'r32float')];
/** Every binding of the host, written once. */
export const LAYOUTS = {
  see: [uniform(0, V | F), storage(1, V)],
  ground: [uniform(0, F), texture(1, F, 'unfilterable-float'), texture(2, F, 'unfilterable-float'), texture(3, F, 'uint')],
  join: JOIN,
  light: [uniform(0, C), ...[1, 2, 3, 4, 5, 6, 15].map(b => storage(b, C)), { binding: 7, visibility: C, buffer: { type: 'storage' } } satisfies Entry, texture(8, C, 'unfilterable-float'), texture(9, C, 'unfilterable-float'), texture(10, C, 'uint', true), texture(11, C, 'uint', true), texture(12, C, 'depth', true), texture(17, C, 'uint'), ...sun(13, 14, 16)],
  /** The join when there are points of light: what the join has, and theirs. */
  joinPoints: [...JOIN, storage(10, C), texture(11, C, 'unfilterable-float'), texture(12, C, 'unfilterable-float')],
  points: [uniform(0, C), ...[1, 2, 3, 4, 6, 15].map(b => storage(b, C)), { binding: 5, visibility: C, buffer: { type: 'storage' } } satisfies Entry, ...sun(13, 14, 16)],
  spots: [uniform(0, V | F), storage(1, V), texture(2, F, 'unfilterable-float'), texture(3, F, 'unfilterable-float'), texture(4, F, 'uint', true), texture(5, F, 'depth', true)],
  /** The join's other group: the suns, and the sun view. */
  suns: [...[1, 2, 3, 4].map(b => storage(b, C)), ...sun(0, 5, 6)],
  /** The mirror's two groups: what lights a thing, with the list of rays; and the picture. */
  mirrorLit: [uniform(0, C), ...[1, 2, 3, 4, 5, 6, 15].map(b => storage(b, C)), ...sun(13, 14, 16)],
  mirror: [uniform(0, C), texture(1, C, 'uint'), texture(2, C, 'unfilterable-float'), texture(3, C, 'uint'), store(4, 'r32uint'), texture(5, C, 'unfilterable-float'), texture(6, C, 'uint')],
  /** Contact shadows: the strip with what the sun's part of a pixel is worked out from; and the picture. */
  touchLit: [uniform(0, C), uniform(12, C), ...[1, 2, 3, 4, 15].map(b => storage(b, C)), ...sun(13, 14, 16)],
  touch: [texture(0, C, 'uint'), texture(1, C, 'unfilterable-float'), texture(2, C, 'unfilterable-float'), store(3, 'r32uint'), texture(4, C, 'unfilterable-float')],
  /** Where the light of lamps lands (light/lamp-lands.wgsl). */
  lands: [{ binding: 0, visibility: C, buffer: { type: 'storage' } } satisfies Entry, uniform(13, C), sun(13, 14, 16)[1]!, storage(15, C), { binding: 17, visibility: C, texture: { sampleType: 'unfilterable-float', viewDimension: '2d-array' } }],
  /** The small colour pictures of lamps (light/tint.wgsl). */
  tint: [uniform(0, V), storage(1, V | F), storage(2, F)],
  panes: [uniform(0, C), storage(1, C), texture(2, C, 'uint'), store(3, 'rg32uint'), store(4, 'r32uint')],
  shade: [uniform(0, V), storage(1, V)],
  square: [uniform(0, V)],
  drawn: [{ binding: 0, visibility: V, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 16 } } satisfies Entry],
  part: [{ binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 32 } } satisfies Entry, uniform(1, C)],
} as const;

/** Loose things: made, and drawn. */
export interface LoosePipes { made: GPUComputePipeline; draw: GPURenderPipeline }
export interface PointPipes { lit: GPUComputePipeline; draw: GPURenderPipeline; join: GPUComputePipeline }
export interface KindPipes { see: GPURenderPipeline; light: GPUComputePipeline; shade: GPURenderPipeline }
const TARGETS = (writeMask: number): GPUColorTargetState[] => [WHAT, FORM].map(format => ({ format, writeMask }));

export class Pipes {
  readonly layout: { [K in keyof typeof LAYOUTS]: GPUBindGroupLayout };
  shared: { ground: GPURenderPipeline; join: GPUComputePipeline } | null = null;
  private asked = false; private far: PointPipes | 'made' | null = null;
  private readonly kinds = new Map<string, KindPipes | 'made' | 'refused'>();
  private busy = 0;

  constructor(private readonly device: GPUDevice, private readonly onReady: () => void) {
    this.layout = Object.fromEntries(Object.entries(LAYOUTS).map(([k, entries]) => [k, device.createBindGroupLayout({ label: `items, ${k}`, entries: [...entries] })])) as typeof this.layout;
  }
  /** For the pictures from now on: with fire and smoke in the air before things, or without. */
  with(fume: boolean): this { this.fume = fume; return this; }
  private fume = false; private readonly fumed = new Map<string, GPUComputePipeline | 'made'>();
  /** The shaders of a kind, or null while they are being made or when they were refused. */
  of(k: AnyKind): KindPipes | null {
    this.ask();
    const had = this.kinds.get(k.id);
    if (had) return typeof had !== 'object' ? null : this.fume ? this.inFume(k, had) : had;
    this.kinds.set(k.id, 'made');
    this.wait(`'${k.id}'`, this.makeKind(k).then(p => { this.kinds.set(k.id, p); }, (e: unknown) => { this.kinds.set(k.id, 'refused'); throw e; }));
    return null;
  }
  /** The shader that draws a kind's colours as a lamp sees them; null while it is being made or when it was refused: then its things send light on in grey. */
  tint(k: AnyKind): GPURenderPipeline | null {
    const had = this.tints.get(k.id), d = this.device, label = `tint ${k.id}`; if (had) return had === 'made' ? null : had;
    this.tints.set(k.id, 'made'); const module = d.createShaderModule({ label, code: tintCode(k) });
    this.wait(`the colours of '${k.id}'`, renderPipeline(d, label, { label, layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout.tint, this.layout.drawn, this.layout.square] }), vertex: { module }, fragment: { module, targets: [{ format: TINT_FORMAT }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' } }).then(p => { this.tints.set(k.id, p); }));
    return null;
  }
  private readonly tints = new Map<string, GPURenderPipeline | 'made'>();
  /** The same with fire and smoke in the air; until that is made, or where it was refused, without. */
  private inFume(k: AnyKind, plain: KindPipes): KindPipes {
    const had = this.fumed.get(k.id), label = `light ${k.id}, fume`, d = this.device;
    if (!had) { this.fumed.set(k.id, 'made'); this.wait(`'${k.id}' in smoke`, computePipeline(d, label, { label, layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout.light, this.layout.part] }), compute: { module: d.createShaderModule({ label, code: withFume(lightCode(k)) }) } }).then(p => { this.fumed.set(k.id, p); this.both.set(k.id, { ...plain, light: p }); })); }
    return this.both.get(k.id) ?? plain;
  }
  private readonly both = new Map<string, KindPipes>();
  /** The shaders of the points of light; null while they are being made or when they were refused. */
  get points(): PointPipes | null {
    this.ask();
    if (!this.far) { this.far = 'made'; this.wait('the points of light', this.makePoints().then(p => { this.far = p; })); }
    return this.far === 'made' ? null : this.far;
  }
  /** The shaders of loose things on the wind; null while they are being made or when they were refused. */
  get loose(): LoosePipes | null {
    if (!this.blown) { this.blown = 'made'; this.wait('loose things on the wind', this.makeBlown('loose things', looseCode(), looseDrawCode(), this.layout.spots).then(p => { this.blown = p; })); }
    return this.blown === 'made' ? null : this.blown;
  }
  private blown: LoosePipes | 'made' | null = null;
  /** The mirror's shader, in water alone or in panes too, with what notes these; null while they are being made or when they were refused. */
  mirror(panes: boolean): { mirror: GPUComputePipeline; panes?: GPUComputePipeline } | null {
    const at = panes ? 1 : 0, had = this.still[at], d = this.device; if (had) return had === 'made' ? null : had;
    this.still[at] = 'made'; const label = panes ? 'mirror in water and panes' : 'water mirror', make = (l: string, groups: GPUBindGroupLayout[], code: string) => computePipeline(d, l, { label: l, layout: d.createPipelineLayout({ bindGroupLayouts: groups }), compute: { module: d.createShaderModule({ label: l, code }) } });
    this.wait(`the ${label}`, Promise.all([make(label, [this.layout.mirrorLit, this.layout.mirror], mirrorCode(panes)), panes ? make('panes noted', [this.layout.panes], panesCode()) : undefined]).then(([mirror, noted]) => { this.still[at] = { mirror, ...noted && { panes: noted } }; }));
    return null;
  }
  private readonly still: ({ mirror: GPUComputePipeline; panes?: GPUComputePipeline } | 'made' | null)[] = [null, null];
  /** The shader that finds where the light of lamps lands; null while it is being made or when it was refused: then nothing sends it on. */
  get lands(): GPUComputePipeline | null {
    if (!this.landed) { this.landed = 'made'; const d = this.device, label = 'light of lamps, landed'; this.wait(label, computePipeline(d, label, { label, layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout.lands] }), compute: { module: d.createShaderModule({ label, code: lampLandsCode() }) } }).then(p => { this.landed = p; })); }
    return this.landed === 'made' ? null : this.landed;
  }
  private landed: GPUComputePipeline | 'made' | null = null;
  /** The shader of contact shadows; null while it is being made or when it was refused. */
  get touch(): GPUComputePipeline | null {
    if (!this.near) { this.near = 'made'; const d = this.device, label = 'contact shadows'; this.wait(label, computePipeline(d, label, { label, layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout.touchLit, this.layout.touch] }), compute: { module: d.createShaderModule({ label, code: touchCode() }) } }).then(p => { this.near = p; })); }
    return this.near === 'made' ? null : this.near;
  }
  private near: GPUComputePipeline | 'made' | null = null;
  private ask(): void { if (!this.asked) { this.asked = true; this.wait('the things of every kind', this.makeShared().then(p => { this.shared = p; })); } }
  get idle(): boolean { return this.busy === 0; }

  private wait(what: string, p: Promise<void>): void {
    this.busy++;
    void p.catch((e: unknown) => console.error(`The shaders for ${what} cannot be used; they are left out.`, e)).finally(() => { this.busy--; this.onReady(); });
  }
  private async makeShared() {
    const d = this.device, ground = d.createShaderModule({ label: 'items, ground', code: groundCode() });
    const [g, join] = await Promise.all([
      renderPipeline(d, 'items, ground', { label: 'items, ground', layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout.ground] }), vertex: { module: ground }, fragment: { module: ground, targets: TARGETS(0) },
        depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'always' }, multisample: { count: SAMPLES } }),
      computePipeline(d, 'items, join', { label: 'items, join', layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout.suns, this.layout.join] }), compute: { module: d.createShaderModule({ label: 'items, join', code: joinCode() }) } })]);
    return { ground: g, join };
  }
  private async makePoints(): Promise<PointPipes> {
    const d = this.device, L = this.layout, spots = d.createShaderModule({ label: 'points, draw', code: spotsCode() }), add: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
    const compute = (label: string, layouts: GPUBindGroupLayout[], code: string) => computePipeline(d, label, { label, layout: d.createPipelineLayout({ bindGroupLayouts: layouts }), compute: { module: d.createShaderModule({ label, code }) } });
    const [lit, join, draw] = await Promise.all([compute('points, light', [L.points], pointsCode()), compute('points, join', [L.suns, L.joinPoints], joinCode(true)),
      renderPipeline(d, 'points, draw', { label: 'points, draw', layout: d.createPipelineLayout({ bindGroupLayouts: [L.spots] }), vertex: { module: spots }, fragment: { module: spots, targets: [0, 1].map(() => ({ format: LIGHTS, blend: add })) }, primitive: { topology: 'triangle-strip' } })]);
    return { lit, draw, join };
  }
  /** Something made by a compute shader and then added to the points of light. */
  private async makeBlown(what: string, make: string, show: string, seen: GPUBindGroupLayout): Promise<LoosePipes> {
    const d = this.device, L = this.layout, made = d.createShaderModule({ label: `${what}, made`, code: make }), drawn = d.createShaderModule({ label: `${what}, draw`, code: show }), add: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
    const [m, draw] = await Promise.all([computePipeline(d, `${what}, made`, { label: `${what}, made`, layout: d.createPipelineLayout({ bindGroupLayouts: [L.points] }), compute: { module: made } }),
      renderPipeline(d, `${what}, draw`, { label: `${what}, draw`, layout: d.createPipelineLayout({ bindGroupLayouts: [seen] }), vertex: { module: drawn }, fragment: { module: drawn, targets: [0, 1].map(() => ({ format: LIGHTS, blend: add })) }, primitive: { topology: 'triangle-strip' } })]);
    return { made: m, draw };
  }
  private async makeKind(k: AnyKind): Promise<KindPipes> {
    const d = this.device, module = d.createShaderModule({ label: `see ${k.id}`, code: seeCode(k) }), cast = d.createShaderModule({ label: `shade ${k.id}`, code: shadeCode(k) });
    const [see, light, shade] = await Promise.all([
      renderPipeline(d, `see ${k.id}`, { label: `see ${k.id}`, layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout.see, this.layout.drawn] }), vertex: { module }, fragment: { module, targets: TARGETS(15) },
        primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' }, multisample: { count: SAMPLES } }),
      computePipeline(d, `light ${k.id}`, { label: `light ${k.id}`, layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout.light, this.layout.part] }), compute: { module: d.createShaderModule({ label: `light ${k.id}`, code: lightCode(k) }) } }),
      renderPipeline(d, `shade ${k.id}`, { label: `shade ${k.id}`, layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout.shade, this.layout.drawn, this.layout.square] }), vertex: { module: cast },
        primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' } })]);
    return { see, light, shade };
  }
}

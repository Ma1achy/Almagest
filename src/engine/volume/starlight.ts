/**
 * Starlight on dust (physics/spectrum/DESIGN.md 13). For each galaxy one
 * smooth table in its own frame holds the light of all the scene's stars
 * after the mean dust: by age group and opacity, with its first and second
 * direction moments and with repeated scattering. It is filled once per scene
 * version, in short submits before the scene is shown. Two cheap passes read
 * it: one weights it into the frame's bands and into the power dust absorbs,
 * one evaluates it toward the eye. The march reads that last table.
 *
 * Several galaxies: each one's table takes the stars and dust of all of them,
 * so one galaxy lights and shadows another's dust. A table follows its
 * galaxy's placement (placement.ts), as the dust and the stars do: a galaxy
 * drawn out by a tide is its rigid core here, and a new placement is a new
 * scene version, filled again.
 */
import { computePipeline } from '../gpu/pipelines';
import fillSrc from './shaders/starlight-fill.wgsl?raw';
import passSrc from './shaders/starlight.wgsl?raw';
import tableSrc from './shaders/starlight-table.wgsl?raw';
import commonSrc from './shaders/dust-volume-common.wgsl?raw';
import stellarSrc from './shaders/stellar-field.wgsl?raw';
import fieldSrc from './shaders/dust-field.wgsl?raw';
import { VT_SAMPLER_WGSL } from './fill';
import { GasParams } from '../../makers/galaxy/physics/dust/gas-rows';
import { VtEyeRows } from './layout';
import type { VtGasMaps } from './gas';
import type { VtPlace } from '../../makers/galaxy/scene/placement';
import { smoothstep01 } from '../../core/smooth';
import { starLayers } from '../../makers/galaxy/physics/stellar-layers';
import { half, youngClass, youngPolar, youngSources } from '../../makers/galaxy/scene/young-map';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, SplatComponent, Word, metaArchetype, metaComponent } from '../../generated/abi';
import { VolumeKind } from '../../makers/galaxy/types';
import { grainOptics } from '../../makers/galaxy/physics/dust/grain';
import { RED_GLOW } from '../../makers/galaxy/spectra';
import { STELLAR_PATTERN_FLOATS, stellarPattern } from './stellar-volume';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';
import sed from '../../generated/default_sed_v2.json';

const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, '');
export const STARLIGHT_FILL_WGSL = [commonSrc, stellarSrc, tableSrc, fillSrc].map(strip).join('\n');
export const STARLIGHT_PASS_WGSL = [fieldSrc, VT_SAMPLER_WGSL, tableSrc, passSrc].map(strip).join('\n');

/** starlight-table.wgsl and starlight-view.wgsl. */
export const SF_DIM = [64, 64, 12] as const;
export const SF_WORDS = 72;
export const SF_LAYERS = 9;
export const SFE_DIM = [96, 64, 32] as const;
const SF_RADIUS = 8.4;
const BAKE = [256, 128, 64] as const, BAKE_R0 = .0106, BAKE_LN = 7.2154;
const CELLS = SF_DIM[0] * SF_DIM[1] * SF_DIM[2];
/**
 * GPU time one slice of the fill aims for (ms). A slice ends with the frame it
 * runs in, so the fill gets one a frame: short while a scene is on the screen,
 * or a third of its frames where those are slower, and most of a frame while
 * there is none to hold up.
 */
const SLICE_MS = 5, LOADING_SLICE_MS = 12;
/**
 * The most work in one slice, in points of dust and stars looked up, whatever
 * the clock says: a chip whose first slices looked quick never gets more.
 */
export const SLICE_POINTS = 2 ** 25;
// source: proof tour gather 30.2 ms, SLICE_MS 5 ms, next power-of-two subdivision
export const GATHER_POINTS = SLICE_POINTS / 8;
/** Points one cell of the table looks up in each galaxy: rays x steps (starlight-fill.wgsl gather), for the stars and for scattered light. */
export const CELL_POINTS = [16 * 12 * 65, 8 * 8 * 17] as const;
/** The bake runs in tiles of 8 x 8 columns; a column's cells each cost about this many points, and one more a cloud. */
const TILE = 8, BAKE_POINTS = 16;

/**
 * How much work the next slice takes: as much as fits the time aimed for at
 * the pace of the last few slices, never more than twice the last one or than
 * `most`. The quickest of those few stands for the work itself, since any one
 * can be held up; a chip that slows down is believed after four. A slice that
 * takes far too long halves the next one at once.
 */
export class SlicePace {
  private size = 1;
  private pace: number[] = [];
  constructor(private most: number, private aim: number) { this.most = Math.max(1, Math.floor(most)); }
  next(left: number): number { return Math.min(this.size, left); }
  /** `units` took `ms` of their own, after a wait of `waited` for the frames drawn before them. */
  took(units: number, ms: number, waited = 0): void {
    const goal = Math.max(this.aim, Math.min(waited, 60) / 3);
    this.pace = [...this.pace.slice(-3), ms / units];
    const fits = Math.min(goal / Math.min(...this.pace), 2 * this.size, this.most);
    this.size = Math.max(1, Math.floor(ms > 4 * goal ? Math.min(fits, units / 2) : fits));
    if (ms > 4 * goal) this.pace = [ms / units];
  }
}

/** Age groups: young clusters, thin disc over 100 Myr, thick disc, bulge with bar and halo. */
export const SF_GROUPS = 4;
export const SF_POP_GROUP = [3, 3, 3, 1, 2, 0, 1, 0] as const;
/** Opacities (over V's) the absorbed power is summed at. */
export const SF_HEAT_K = [.03, .1, .3, .6, 1, 1.7, 2.6, 4.2] as const;

/** Solar r-band AB luminosity density (erg/s/Hz; M = 4.65) over the solar luminosity: star_cont x this is L_sun/Hz per L_sun,r. */
const LNU = 4 * Math.PI * 3.0857e19 ** 2 * 3631e-23 * 10 ** (-.4 * 4.65) / 3.828e33;

export interface StarlightBudget {
  /** Bolometric light (1e6 L_sun) of each population of each galaxy, and of the stars in its compact H II regions. */
  bol: number[][]; compact: number[];
  /** Light of each age group absorbed per unit of dust depth, at SF_HEAT_K (1e6 L_sun); compact regions apart, by galaxy. */
  heat: number[][]; compactHeat: number[][];
  /** The part of `heat` the dust gives back as its red glow (RED_GLOW), and that of compact regions, by galaxy. */
  glow: number[][]; compactGlow: number[][];
  /** Each compact region by its catalogue row: light, and light absorbed per unit of dust depth (1e6 L_sun). */
  regions: Map<number, { bol: number; heat: number }>;
  /** All starlight, 0.1 to 10 um (1e6 L_sun). */
  total: number;
}

/**
 * The scene's own starlight from its catalogue, population by population as
 * stellar-spectra.wgsl sums it, with the dust's absorption over each spectrum.
 */
/** Stars that stand for themselves and are in no packet: those of the H II regions with a map (hii-clusters.ts). */
export interface MappedStars { logAge: number; logZ: number; light1e6LsunR: number }
export function mappedStars(ctx: GalaxyStructureContext): MappedStars[] {
  const hii = ctx.hii, all = ctx.gas?.ionised?.mappedStars ?? 0;
  return hii && all > 0 && hii.mass > 0 ? hii.clusters.map(c => ({ logAge: 6 + Math.log10(1 + c.ageMyr), logZ: c.logZ, light1e6LsunR: all * c.massMsun / hii.mass })) : [];
}
/** `mapped`: by galaxy. They light the dust like the stars of compact regions whose own surroundings take nothing: region_froxel moves that part. */
/** `accepted`: where each galaxy of the accepted look stands, whose disc is split by radius and not by age, and so are its young stars unless their groups are `placed`, as stellar-spectra.wgsl does. */
export function starlightBudget(splats: Float32Array, count: number, galaxies: number, mapped: readonly MappedStars[][] = [], accepted: readonly (VtPlace & { placed?: boolean } | null)[] = []): StarlightBudget {
  const ages = sed.grids.log10_age_yr, zs = sed.grids.log10_z_solar, lam = sed.scrubber.wavelength_um as number[];
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
  // Light by galaxy, population (8: compact regions) and node of the spectral table.
  const n = ages.length * zs.length;
  const light = Array.from({ length: galaxies }, () => Array.from({ length: 9 }, () => new Float64Array(n)));
  const compact: { i: number; ia: number; fa: number; iz: number; fz: number; lr: number }[] = [];
  const axis = (g: number[], x: number) => {
    const v = Math.min(Math.max(x, g[0]!), g[g.length - 1]!);
    let i = 1;
    while (i < g.length - 1 && g[i]! < v) i++;
    return [i - 1, (v - g[i - 1]!) / (g[i]! - g[i - 1]!)] as const;
  };
  for (let i = 0; i < count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS, amp = splats[o + Word.log_amp]!;
    if (amp < -16) continue;
    const meta = words[o + Word.meta]!, kind = metaArchetype(meta), part = metaComponent(meta), seed = words[o + Word.seed_id]!, id = seed & 0xffffff;
    let pop = -1;
    if (kind === SplatArchetype.HII_NEBULA) { if (half(words[o + Word.spec23]! >>> 16) >= 2) pop = 8; }
    else if (kind === VolumeKind.CLUSTER && part === SplatComponent.CLUMP) pop = 5;
    else if (kind === VolumeKind.STELLAR && id < 500000) {
      pop = part === SplatComponent.BULGE ? 0 : part === SplatComponent.HALO ? 1 : part === SplatComponent.BAR ? 2
        : part === SplatComponent.DISC ? (id % 5 === 0 ? 4 : 3) : -1;
    }
    if (pop < 0) continue;
    const spec = words[o + Word.spec01]!, [ia, fa] = axis(ages, half(spec & 0xffff)), [iz, fz] = axis(zs, half(spec >>> 16));
    const s = Math.min(seed >>> 24, galaxies - 1), at = accepted[s];
    if (!at || at.placed && pop === 5) pop = youngClass(pop, id, half(spec & 0xffff));
    const lr = amp > 20 ? amp : Math.log1p(Math.exp(amp));
    const g = light[s]!;
    if (pop === 8) compact.push({ i, ia, fa, iz, fz, lr });
    const add = (p: number, l: number) => {
      const t = g[p]!, a = iz * ages.length + ia, b = a + ages.length;
      t[a]! += l * (1 - fa) * (1 - fz); t[a + 1]! += l * fa * (1 - fz);
      t[b]! += l * (1 - fa) * fz; t[b + 1]! += l * fa * fz;
    };
    if (at && (pop === 3 || pop === 5 && !at.placed)) {
      const d = [0, 1, 2].map(k => splats[o + k]! - at.centre[k]!), along = (k: number) => at.rotation[3 * k]! * d[0]! + at.rotation[3 * k + 1]! * d[1]! + at.rotation[3 * k + 2]! * d[2]!;
      const inner = 1 - smoothstep01(.33, .73, Math.hypot(along(0), along(1)) / at.scale);
      add(pop, (1 - inner) * lr); add(pop === 3 ? 6 : 7, inner * lr);
    } else add(pop, lr);
  }
  mapped.slice(0, galaxies).forEach((stars, s) => {
    for (const c of stars) {
      const [ia, fa] = axis(ages, c.logAge), [iz, fz] = axis(zs, c.logZ), t = light[s]![8]!, a = iz * ages.length + ia, b = a + ages.length, l = c.light1e6LsunR;
      t[a]! += l * (1 - fa) * (1 - fz); t[a + 1]! += l * fa * (1 - fz);
      t[b]! += l * (1 - fa) * fz; t[b + 1]! += l * fa * fz;
    }
  });
  // Per spectral node: light, and light times the dust's absorption shared between the opacities.
  const bins = lam.map((l, i) => {
    if (l > 10) return null;
    const lo = lam[Math.max(i - 1, 0)]!, hi = lam[i + 1]!, op = grainOptics(l);
    const x = Math.min(Math.max(op.k, SF_HEAT_K[0]), SF_HEAT_K[7]);
    let j = 0;
    while (j < 6 && x > SF_HEAT_K[j + 1]!) j++;
    const at = (k: number) => Math.log(1 + 3 * k);
    return { hz: 2.99792458e14 * (1 / lo - 1 / hi) / 2, abs: op.k * (1 - op.albedo), red: l < RED_GLOW.below ? RED_GLOW.yield * l / RED_GLOW.um : 0, j, f: (at(x) - at(SF_HEAT_K[j]!)) / (at(SF_HEAT_K[j + 1]!) - at(SF_HEAT_K[j]!)) };
  });
  const node = Array.from({ length: n }, (_, i) => {
    const s = sed.scrubber.star_cont[Math.floor(i / ages.length)]![i % ages.length]!;
    let bol = 0;
    const heat = new Array<number>(8).fill(0), glow = new Array<number>(8).fill(0);
    bins.forEach((b, l) => {
      if (!b) return;
      const e = s[l]! * LNU * b.hz;
      bol += e;
      heat[b.j]! += e * b.abs * (1 - b.f);
      heat[b.j + 1]! += e * b.abs * b.f;
      glow[b.j]! += e * b.abs * b.red * (1 - b.f);
      glow[b.j + 1]! += e * b.abs * b.red * b.f;
    });
    return { bol, heat, glow };
  });
  const eights = (n: number) => Array.from({ length: n }, () => new Array<number>(8).fill(0));
  const heat = eights(SF_GROUPS), glow = eights(SF_GROUPS), compactHeat = eights(galaxies), compactGlow = eights(galaxies);
  const bol = light.map((g, s) => g.map((t, p) => {
    let sum = 0;
    const into = p === 8 ? compactHeat[s]! : heat[SF_POP_GROUP[p]!]!, red = p === 8 ? compactGlow[s]! : glow[SF_POP_GROUP[p]!]!;
    t.forEach((l, i) => {
      if (!l) return;
      sum += l * node[i]!.bol;
      node[i]!.heat.forEach((h, j) => { into[j]! += l * h; red[j]! += l * node[i]!.glow[j]!; });
    });
    return sum;
  }));
  const regions = new Map(compact.map(c => {
    const a = c.iz * ages.length + c.ia, b = a + ages.length;
    const w = [[a, (1 - c.fa) * (1 - c.fz)], [a + 1, c.fa * (1 - c.fz)], [b, (1 - c.fa) * c.fz], [b + 1, c.fa * c.fz]] as const;
    const sum = (f: (n: (typeof node)[number]) => number) => c.lr * w.reduce((t, [i, x]) => x ? t + x * f(node[i]!) : t, 0);
    return [c.i, { bol: sum(n => n.bol), heat: sum(n => n.heat.reduce((x, y) => x + y, 0)) }] as const;
  }));
  return { compactHeat, regions, bol: bol.map(b => b.slice(0, 8)), compact: bol.map(b => b[8]!), heat, glow, compactGlow, total: bol.flat().reduce((a, b) => a + b, 0) };
}

/** A compact H II region: the stars of catalogue row `row`, spread like a Gaussian of `sigma` at `centre` (its galaxy's frame). */
export interface StarlightRegion { row: number; system: number; centre: readonly number[]; sigma: number }
/** Farthest a region's surroundings reach, in its sigmas (vt_prims_march keeps q <= 30), and in heights of the molecular layer: even dust ends there. */
const REGION_REACH = Math.sqrt(30), REGION_HEIGHTS = 1.5;

export interface StarlightScene {
  /** Per region: the depth of its surroundings (tau_V per unit of its galaxy) that absorbs its light at the mean rate, the power absorbed per unit depth, and the square of its reach in sigmas. */
  glow: { kappa: number; heat: number; reach2: number }[];
  moments: GPUBuffer; bands: GPUTexture; eye: GPUTexture;
  uniform: GPUBuffer; budget: StarlightBudget; systems: number;
  /** Wall time of the fill, its slices and the longest one (ms). */
  stats: { ms: number; slices: number; longest: number };
  bandsBg?: GPUBindGroup; eyeBg?: GPUBindGroup;
  destroy(): void;
}

export class Starlight {
  private bake!: GPUComputePipeline;
  private gather!: GPUComputePipeline;
  private dustAt!: GPUComputePipeline;
  private toBands!: GPUComputePipeline;
  private towardEye!: GPUComputePipeline;
  private wrapU: GPUSampler;
  private wrapV: GPUSampler;
  readonly ready: Promise<void>;
  /** Why the device went, once it has. */
  private gone = '';
  private lost: Promise<void>;

  constructor(private device: GPUDevice, vtLayout: GPUBindGroupLayout) {
    this.lost = device.lost.then(i => { this.gone = i.message || i.reason || 'no reason given'; });
    const linear = { magFilter: 'linear', minFilter: 'linear' } as const;
    this.wrapU = device.createSampler({ ...linear, addressModeU: 'repeat' });
    this.wrapV = device.createSampler({ ...linear, mipmapFilter: 'linear', addressModeV: 'repeat' });
    const fill = device.createShaderModule({ code: STARLIGHT_FILL_WGSL, label: 'starlight fill' });
    const pass = device.createShaderModule({ code: STARLIGHT_PASS_WGSL, label: 'starlight' });
    const C = GPUShaderStage.COMPUTE;
    const own = device.createBindGroupLayout({ label: 'starlight', entries: [
      { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: C, buffer: { type: 'uniform' } },
      { binding: 4, visibility: C, texture: { viewDimension: '3d' } }, { binding: 5, visibility: C, sampler: {} },
      { binding: 6, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }] });
    const bands = device.createBindGroupLayout({ label: 'starlight bands', entries: [
      { binding: 0, visibility: C, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: C, buffer: { type: 'uniform' } },
      { binding: 3, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }] });
    const make = (module: GPUShaderModule, entryPoint: string, layout: GPUPipelineLayout | 'auto' = 'auto') =>
      computePipeline(device, `starlight ${entryPoint}`, { label: `starlight ${entryPoint}`, layout, compute: { module, entryPoint } });
    this.ready = Promise.all([make(fill, 'bake'), make(fill, 'gather'), make(fill, 'dust_at'),
      make(pass, 'to_bands', device.createPipelineLayout({ bindGroupLayouts: [bands, vtLayout] })),
      make(pass, 'toward_eye', device.createPipelineLayout({ bindGroupLayouts: [own, vtLayout] })),
    ]).then(([a, b, r, c, d]) => { this.bake = a; this.gather = b; this.dustAt = r; this.toBands = c; this.towardEye = d; });
  }

  /** Wait for the device, or for its loss, after which nothing more may be sent: some browsers never answer then. */
  private async answer(work: Promise<unknown>): Promise<void> {
    await Promise.race([work, this.lost]);
    if (this.gone) throw new Error(`the starlight fill stopped, the graphics device was lost: ${this.gone}`);
  }

  /** Fill the tables of a scene version. Null when `stale` turns true: a newer version is wanted. Throws when the device is lost. */
  async fill(galaxies: { ctx: GalaxyStructureContext; place: VtPlace }[], catalogue: { splats: Float32Array; count: number } | undefined, gas: VtGasMaps, budget: StarlightBudget,
    regions: StarlightRegion[], stale: () => boolean, loading = false, gasAt: readonly number[] = galaxies.map((_, i) => i)): Promise<StarlightScene | null> {
    const target = loading ? LOADING_SLICE_MS : SLICE_MS;
    await this.answer(this.ready);
    const dev = this.device, n = galaxies.length, U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    const uniform = (label: string, data: Float32Array | Uint32Array) => {
      const b = dev.createBuffer({ label, size: data.byteLength, usage: U });
      dev.queue.writeBuffer(b, 0, data as Float32Array<ArrayBuffer>);
      return b;
    };
    const T = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
    const volume = (label: string, size: readonly [number, number, number], layers = 1) => dev.createTexture({ label, dimension: '3d',
      format: 'rgba16float', size: [size[0], size[1], size[2] * layers], usage: T });
    const stride = 28 + STELLAR_PATTERN_FLOATS;
    const clip = new Float32Array(4 * stride);
    galaxies.forEach((g, i) => {
      clip.set(stellarPattern(g.ctx), i * stride + 28);
      clip.set([6, 1, 1, 8], i * stride + 24);
    });
    const groupLight = new Array<number>(SF_GROUPS).fill(0);
    budget.bol.forEach((b, s) => b.forEach((l, p) => { groupLight[SF_POP_GROUP[p]!]! += l + (SF_POP_GROUP[p] === 0 ? this.compactShare(budget, s, p) : 0); }));
    const share = new Float32Array(32), relative = new Float32Array(192), ratio = new Float32Array(16);
    for (let s = 0; s < n; s++) for (let p = 0; p < 8; p++) {
      const l = budget.bol[s]![p]! + (SF_POP_GROUP[p] === 0 ? this.compactShare(budget, s, p) : 0);
      share[8 * s + p] = l / Math.max(groupLight[SF_POP_GROUP[p]!]!, 1e-30);
    }
    for (let r = 0; r < n; r++) for (let s = 0; s < n; s++) {
      const a = galaxies[r]!.place, b = galaxies[s]!.place, f = a.scale / b.scale;
      ratio[4 * r + s] = f;
      for (let i = 0; i < 3; i++) {
        const row = [0, 1, 2].map(j => f * [0, 1, 2].reduce((t, k) => t + b.rotation[3 * i + k]! * a.rotation[3 * j + k]!, 0));
        const off = [0, 1, 2].reduce((t, k) => t + b.rotation[3 * i + k]! * (a.centre[k]! - b.centre[k]!), 0) / b.scale;
        relative.set([...row, off], 4 * (12 * r + 3 * s + i));
      }
    }
    const params = new Float32Array(32 + 192 + 16 + 4 + 4);
    params.set(share); params.set(relative, 32); params.set(ratio, 224);
    new Uint32Array(params.buffer)[240] = n;
    new Uint32Array(params.buffer).set(gasAt, 244);
    const clips = uniform('starlight clips', clip), sf = uniform('starlight fill', params);
    const dust = volume('starlight dust', BAKE, n), stars = volume('starlight stars', BAKE, n);
    const source = [0, 1].map(k => volume(`starlight source ${k}`, SF_DIM, 4 * n));
    const moments = dev.createBuffer({ label: 'starlight moments', size: n * CELLS * SF_WORDS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const jobs: GPUBuffer[] = [];
    const young = dev.createBuffer({ label: 'starlight associations', size: n * BAKE[0] * BAKE[1] * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    if (catalogue) galaxies.forEach((g, s) => dev.queue.writeBuffer(young, s * BAKE[0] * BAKE[1] * 8,
      youngPolar(g.ctx.young ?? youngSources(catalogue.splats, catalogue.count, s, n, g.place), BAKE[0], BAKE[1], BAKE_R0, BAKE_LN)));
    const layers = dev.createBuffer({ label: 'starlight layers', size: n * BAKE[0] * BAKE[1] * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    galaxies.forEach((g, s) => dev.queue.writeBuffer(layers, s * BAKE[0] * BAKE[1] * 16, starLayers(g.ctx, BAKE[0] * BAKE[1], i => {
      const a = (i % BAKE[0] + .5) / BAKE[0] * 2 * Math.PI, r = BAKE_R0 * Math.exp(BAKE_LN * (Math.floor(i / BAKE[0]) + .5) / BAKE[1]);
      return [r * Math.cos(a), r * Math.sin(a)];
    })));
    const temporary = () => { for (const x of [clips, young, layers, sf, dust, stars, ...source, ...jobs]) x.destroy(); };
    const began = performance.now(), stats = { ms: 0, slices: 0, longest: 0 };
    const run = async (pace: SlicePace, units: number, pipe: GPUComputePipeline, bg: GPUBindGroup, count: [number, number, number]) => {
      // What was sent before goes first, so the time below is the slice's own.
      const asked = performance.now();
      await this.answer(dev.queue.onSubmittedWorkDone());
      const enc = dev.createCommandEncoder({ label: 'starlight fill' });
      const p = enc.beginComputePass({ label: 'starlight fill' });
      p.setPipeline(pipe); p.setBindGroup(0, bg); p.dispatchWorkgroups(...count); p.end();
      const t = performance.now();
      dev.queue.submit([enc.finish()]);
      await this.answer(dev.queue.onSubmittedWorkDone());
      const end = performance.now();
      stats.slices++;
      stats.longest = Math.max(stats.longest, end - t);
      pace.took(units, end - t, t - asked);
    };
    const job = (...x: [number, number, number, number]) => { const b = uniform('starlight job', Uint32Array.of(...x)); jobs.push(b); return { buffer: b }; };
    const abandon = () => { temporary(); moments.destroy(); return null; };
    const clouds = gasAt.map(at => {
      const l = gas.layers[at]!;
      const b = dev.createBuffer({ label: 'starlight clouds', size: Math.max(64, l.clouds.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      dev.queue.writeBuffer(b, 0, l.clouds as Float32Array<ArrayBuffer>);
      jobs.push(b);
      return { buffer: b, count: l.params[GasParams.float('clouds', 'count')]! };
    });
    // Whole rows of tiles, or a part of one row where a row is too much.
    const row = BAKE[0] / TILE, tiles = row * BAKE[1] / TILE;
    for (let s = 0; s < n; s++) {
      const pace = new SlicePace(SLICE_POINTS / (TILE * TILE * BAKE[2] * (BAKE_POINTS + clouds[s]!.count)), target);
      for (let first = 0; first < tiles;) {
        if (stale()) return abandon();
        const left = pace.next(tiles - first), along = first % row;
        const count = along || left < row ? Math.min(left, row - along) : left - left % row;
        const bakeBg = dev.createBindGroup({ layout: this.bake.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: clips } }, { binding: 2, resource: { buffer: sf } }, { binding: 3, resource: job((first - along) / row * TILE, s, along * TILE, clouds[s]!.count) }, { binding: 17, resource: { buffer: clouds[s]!.buffer } }, { binding: 4, resource: { buffer: gas.params } },
          { binding: 5, resource: gas.maps.createView({ dimension: '2d-array' }) }, { binding: 6, resource: this.wrapV },
          { binding: 7, resource: dust.createView() }, { binding: 8, resource: stars.createView() }, { binding: 15, resource: { buffer: young } }, { binding: 16, resource: { buffer: layers } }] });
        await run(pace, count, this.bake, bakeBg, count < row ? [count, 1, 1] : [row, count / row, 1]);
        first += count;
      }
    }
    const glow = await this.surroundings(regions, budget, sf, dust, gas);
    // Cells go by workgroups of 64.
    const paces = CELL_POINTS.map(points => new SlicePace(GATHER_POINTS / (64 * points * n), target)), groups = CELLS / 64;
    for (let order = 0; order < 3; order++) for (let s = 0; s < n; s++) {
      for (let first = 0; first < groups;) {
        if (stale()) return abandon();
        const pace = paces[Math.min(order, 1)]!, count = pace.next(groups - first);
        const bg = dev.createBindGroup({ layout: this.gather.getBindGroupLayout(0), entries: [
          { binding: 2, resource: { buffer: sf } }, { binding: 3, resource: job(64 * first, s, order, 0) }, { binding: 4, resource: { buffer: gas.params } },
          { binding: 5, resource: gas.maps.createView({ dimension: '2d-array' }) }, { binding: 6, resource: this.wrapV },
          { binding: 9, resource: dust.createView() }, { binding: 10, resource: stars.createView() }, { binding: 11, resource: this.wrapU },
          { binding: 12, resource: { buffer: moments } }, { binding: 13, resource: source[order % 2]!.createView() },
          { binding: 14, resource: source[(order + 1) % 2]!.createView() }] });
        await run(pace, count, this.gather, bg, [count, 1, 1]);
        first += count;
      }
    }
    stats.ms = performance.now() - began;
    temporary();
    const bandsData = new Float32Array(32 + 32 + 8 + 4 + 32);
    for (let s = 0; s < n; s++) for (let p = 0; p < 8; p++) {
      const l = budget.bol[s]![p]!;
      bandsData[8 * s + p] = SF_POP_GROUP[p] === 0 && l > 0 ? 1 + glow.leaves[s]! * this.compactShare(budget, s, p) / l : 1;
    }
    // The light of compact regions joins the young group beyond their own surroundings.
    const perLight = (groups: number[][], compact: number[][], at: number) => groups.forEach((h, g) => bandsData.set(
      h.map((x, j) => (x + (g ? 0 : compact.reduce((t, c, s) => t + c[j]! * glow.leaves[s]!, 0))) / Math.max(budget.total, 1e-30)), at + 8 * g));
    perLight(budget.heat, budget.compactHeat, 32);
    perLight(budget.glow, budget.compactGlow, 76);
    bandsData.set(SF_HEAT_K, 64);
    bandsData[72] = budget.total;
    const out: StarlightScene = { glow: glow.regions, moments, bands: volume('starlight bands', SF_DIM, SF_LAYERS * n), eye: volume('starlight eye', SFE_DIM, n),
      uniform: uniform('starlight bands', bandsData), budget, systems: n, stats,
      destroy() { out.moments.destroy(); out.bands.destroy(); out.eye.destroy(); out.uniform.destroy(); } };
    return out;
  }

  /**
   * The dust around each compact region takes part of its stars' light first:
   * the march draws that glow (region_glow) and only the rest joins the
   * smooth field, so the light counts once. In sigmas, the light falls as
   * 1 / (u^2 + 1) - 1 / (R^2 + 1): a Gaussian cluster's in even dust, handed
   * over to the smooth field without an edge at the reach R.
   */
  private async surroundings(regions: StarlightRegion[], budget: StarlightBudget, sf: GPUBuffer, dust: GPUTexture, gas: VtGasMaps) {
    const leaves = budget.compact.map(() => 1);
    if (!regions.length) return { regions: [] as StarlightScene['glow'], leaves };
    const dev = this.device, size = 8 * regions.length, S = GPUBufferUsage.STORAGE;
    const list = dev.createBuffer({ label: 'starlight probe, list', size: 2 * size, usage: S | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(list, 0, Float32Array.from(regions.flatMap(r => [...r.centre, r.system])));
    const found = dev.createBuffer({ label: 'starlight probe', size, usage: S | GPUBufferUsage.COPY_SRC });
    const read = dev.createBuffer({ label: 'starlight probe, read', size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = dev.createCommandEncoder({ label: 'starlight regions' }), p = enc.beginComputePass();
    p.setPipeline(this.dustAt);
    p.setBindGroup(0, dev.createBindGroup({ layout: this.dustAt.getBindGroupLayout(0), entries: [
      { binding: 2, resource: { buffer: sf } }, { binding: 4, resource: { buffer: gas.params } }, { binding: 9, resource: dust.createView() },
      { binding: 11, resource: this.wrapU }, { binding: 15, resource: { buffer: list } }, { binding: 16, resource: { buffer: found } }] }));
    p.dispatchWorkgroups(Math.ceil(regions.length / 64));
    p.end();
    enc.copyBufferToBuffer(found, 0, read, 0, size);
    dev.queue.submit([enc.finish()]);
    await this.answer(read.mapAsync(GPUMapMode.READ));
    const near = new Float32Array(read.getMappedRange().slice(0));
    for (const b of [list, found, read]) b.destroy();
    const kept = budget.compact.map(() => 0);
    const out = regions.map((r, i) => {
      const { bol, heat } = budget.regions.get(r.row) ?? { bol: 0, heat: 0 };
      const kappa = near[2 * i]!, R = Math.min(REGION_REACH, REGION_HEIGHTS * near[2 * i + 1]! / r.sigma);
      const path = r.sigma * Math.max(R - Math.atan(R) - R ** 3 / (3 * (R * R + 1)), 0);
      const x = bol ? kappa * heat / bol * path : 0;
      const f = x > 1e-6 ? -Math.expm1(-x) / x : 1;
      kept[r.system]! += bol * x * f;
      return { kappa: kappa * f, heat, reach2: R * R };
    });
    kept.forEach((k, s) => { if (budget.compact[s]) leaves[s] = 1 - k / budget.compact[s]!; });
    return { regions: out, leaves };
  }

  /** The stars of a galaxy's compact regions, shared between its two young populations by their light. */
  private compactShare(b: StarlightBudget, s: number, p: number): number {
    const young = b.bol[s]![5]! + b.bol[s]![7]!;
    return young > 0 ? b.compact[s]! * b.bol[s]![p]! / young : 0;
  }

  encodeBands(p: GPUComputePassEncoder, sc: StarlightScene, peak: GPUBuffer, vt: GPUBindGroup) {
    sc.bandsBg ??= this.device.createBindGroup({ layout: this.toBands.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: sc.moments } }, { binding: 1, resource: { buffer: peak } }, { binding: 2, resource: { buffer: sc.uniform } },
      { binding: 3, resource: sc.bands.createView() }] });
    p.setPipeline(this.toBands);
    p.setBindGroup(0, sc.bandsBg);
    p.setBindGroup(1, vt);
    p.dispatchWorkgroups(SF_DIM[0] / 8, SF_DIM[1] / 8, SF_DIM[2] * sc.systems);
  }

  encodeEye(p: GPUComputePassEncoder, sc: StarlightScene, peak: GPUBuffer, vt: GPUBindGroup) {
    sc.eyeBg ??= this.device.createBindGroup({ layout: this.towardEye.getBindGroupLayout(0), entries: [
      { binding: 1, resource: { buffer: peak } }, { binding: 2, resource: { buffer: sc.uniform } },
      { binding: 4, resource: sc.bands.createView() }, { binding: 5, resource: this.wrapU }, { binding: 6, resource: sc.eye.createView() }] });
    p.setPipeline(this.towardEye);
    p.setBindGroup(0, sc.eyeBg);
    p.setBindGroup(1, vt);
    p.dispatchWorkgroups(SFE_DIM[0] / 8, SFE_DIM[1] / 8, SFE_DIM[2] * sc.systems);
  }
}

/** Rows of the eye's table (starlight-view.wgsl) for an eye in the galaxy's frame. */
export function eyeRows(eye: readonly [number, number, number], gasMass = 1): Float32Array {
  const [x, y, z] = eye, d = Math.hypot(x, y), R = SF_RADIUS;
  // In the disc, or within a few kpc of it: the axis goes through the eye.
  if (Math.hypot(Math.max(d - R, 0), z) < .6) {
    const c = d > 1e-4 ? [-x / d, -y / d] : [1, 0], far = d + R;
    return VtEyeRows.write({ axis: { x, y, packing: .5, far }, toward: { x: c[0]!, y: c[1]!, packing: 1 / far, gasMass }, eye: { x, y, z } });
  }
  return VtEyeRows.write({ axis: { x: 0, y: 0, packing: 1e3, far: R }, toward: { x: 1, y: 0, packing: .06, gasMass }, eye: { x, y, z } });
}

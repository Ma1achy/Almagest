/** What the trace reads of the one ball of gas in the picture: its map of weather and the light of its columns as textures, its numbers in the uniform of the living ball (living.ts), and the light of its rings on it. */
import { noteFault } from '../../../core/spawn';
import { retire } from '../../gpu/retired';
import { half } from '../../planet/data';
import { inSlices } from '../../slices';
import type { Bands, BodyFrame } from '../frame';
import type { V3 } from '../light';
import type { Planet } from '../living/record';
import { radiance } from '../planck';
import { bookOf, type RingBook } from '../rings/book';
import { ringShine } from '../rings/shade';
import { sumsOf } from '../rings/bands';
import type { Sphere } from '../scene';
import { ACROSS, DOWN, PHASES, tile } from './columns';
import { KINDS, type Kind, type KindName } from './kinds';
import { channelsOf, columnsHere, columnsSoon, flatOf, kindOf, mapHere, mapSoon, STEEP } from './look';

/** Columns side by side in the texture of light, and rows of angles. */
export const TILES = 24, LIGHT = [TILES * ACROSS, PHASES.length * DOWN] as const;
/** Least and greatest warmth of a giant's table of heat, K. */
export const heatOf = (p: Planet): [number, number] => [.5 * p.warmth, Math.max(1.6 * p.warmth + 400 * Number(p.warmth > 380), p.warmth + 60)];
/** Latitudes by hours of the ring's light on the planet. One latitude is the equator, whose two sides see different faces of the ring. */
export const SHINE = [15, 8] as const;
/** Row of the table where the weights of LAM stand. */
export const SPECTRUM = 120;
const TAB = 64;

/** All tiles for one set of channels, as half floats; a row of angles at a time. */
export function* lightOf(kind: KindName, channels: readonly (readonly number[])[]): Generator<void, Uint16Array<ArrayBuffer>> {
  if (KINDS[kind].far) return new Uint16Array(LIGHT[0] * LIGHT[1] * 4);
  const all = columnsHere()!, out = new Uint16Array(LIGHT[0] * LIGHT[1] * 4), one = half(1);
  for (let a = 0; a < PHASES.length; a++) {
    let column = 0;
    for (const name of kind === 'jupiter' ? ['jupiter', 'clearing'] : [kind]) { const c = all[name]!; for (let i = 0; i < (name === 'clearing' ? c.dyes : c.depths * c.dyes); i++, column++) { const t = tile(c, channels, a, i, KINDS[kind].gain); for (let y = 0; y < DOWN; y++) for (let x = 0; x < ACROSS; x++) { const o = 4 * ((a * DOWN + y) * LIGHT[0] + column * ACROSS + x), q = 3 * (y * ACROSS + x); out[o] = half(t[q]!); out[o + 1] = half(t[q + 1]!); out[o + 2] = half(t[q + 2]!); out[o + 3] = one; } } }
    yield;
  }
  return out;
}
/** Rows of the uniform that a giant writes, by name of living.ts `LivingRows`. */
export interface GiantRows { band: [number, number, number, number]; pale: [number, number, number, number]; dark: [number, number, number, number]; red: [number, number, number, number]; gas: [number, number, number, number]; sand: [number, number, number, number] }
/** `turn`: share of a turn that its map lies east of its ground, by its seed. */
export function rowsOf(K: Kind, p: Planet, radiusM: number, rows: number): GiantRows {
  if (K.far) { const F = K.far, H = K.airM / radiusM; return { band: [p.like ? 0 : p.seed * .61803398875 % 1, 1 / (1 - flatOf(p, radiusM)), 0, 0], pale: [...F.cloud, p.warmth], dark: [...F.clear, F.own ? 2 : 1], red: [rows, 1, 1, STEEP], gas: [F.own?.[0] ?? F.day * p.warmth, F.own?.[1] ?? F.night * p.warmth, F.shift * Math.PI / 180, H], sand: [...heatOf(p), Math.max(.55 * Math.sqrt(2 * H), .012), F.dayClear] }; }
  const n = K.depths.length * K.dyes.length;
  return { band: [p.like ? 0 : p.seed * .61803398875 % 1, 1 / (1 - flatOf(p, radiusM)), .8, K.cast], pale: [0, 0, 0, p.warmth], dark: [0, 0, 0, 0], red: [rows, K.depths.length - 1, K.dyes.length - 1, STEEP], gas: [0, 0, 0, K.name === 'jupiter' ? n : 0], sand: [...heatOf(p), 0, 0] };
}
export class GiantStore {
  map: GPUTexture | null = null; light: GPUTexture | null = null; /** A texture is another one: bind again. */ changed = false;
  /** The table of heat and the rings' light, in the place of the living ball's three rows. */
  readonly tabs = new Float32Array(3 * TAB * 4); private shine: Float32Array | null = null;
  private mapOf = ''; private asked = ''; private rows = 0; private lightOf = ''; private shineOf: { book: RingBook; key: string } | null = null; private failed = '';
  constructor(private readonly device: GPUDevice, private readonly again: () => void) {}
  get waits() { return !this.failed && (!this.map || !this.light); }
  private fail(what: string) { return (e: unknown) => { this.failed = what; noteFault('A giant has no weather yet.', String(e)); }; }

  /** Asks for what is missing. True when it can be drawn. */
  update(ball: Sphere & { planet: Planet }, f: BodyFrame, bands: Bands): GiantRows | null {
    const p = ball.planet, kind = kindOf(p), K = KINDS[kind], sun = f.order[f.sourceRow[0]!], kelvin = sun?.temperatureK ?? 5772;
    const named = `${kind} ${ball.radiusM}`, m = mapHere(kind, ball.radiusM);
    if (this.mapOf !== named) {
      if (!m || !columnsHere()) { if (this.failed !== kind && this.asked !== named) { this.asked = named; Promise.all([mapSoon(kind, ball.radiusM), columnsSoon()]).then(this.again, this.fail(kind)); } return null; }
      this.mapOf = named; this.rows = m.rows; this.lightOf = ''; retire(this.device, this.map, this.light); this.light = null; this.changed = true;
      const made = m.levels, depth = made[0]!.layers.length;
      this.map = this.device.createTexture({ label: 'weather of a giant', format: 'rgba8unorm', size: [...made[0]!.size, depth], mipLevelCount: made.length, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      made.forEach(({ size, layers }, l) => layers.forEach((d, z) => this.device.queue.writeTexture({ texture: this.map!, mipLevel: l, origin: [0, 0, z] }, d, { bytesPerRow: 4 * size[0] }, size)));
    }
    // How much each of LAM counts in each channel, behind the ring's light: the closed form is worked out at each and then summed.
    sumsOf(bands, kelvin, () => 1).channels.forEach((c, k) => c.forEach((m, l) => { this.tabs[4 * (SPECTRUM + l) + k] = m; }));
    const key = JSON.stringify([kind, p.warmth, p.gases, bands, kelvin]);
    if (key !== this.lightOf) {
      this.lightOf = key; const mine = key;
      inSlices(lightOf(kind, channelsOf(p, bands, kelvin))).then(d => {
        if (this.lightOf !== mine) return;
        const t = this.device.createTexture({ label: 'light of a giant', format: 'rgba16float', size: [...LIGHT], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
        this.device.queue.writeTexture({ texture: t }, d, { bytesPerRow: 8 * LIGHT[0] }, [...LIGHT]); retire(this.device, this.light); this.light = t; this.changed = true; this.again();
      }, this.fail(key));
      for (let i = 0; i < TAB; i++) for (let c = 0; c < 3; c++) { const [cool, warm] = heatOf(p), T = cool + (warm - cool) * i / (TAB - 1); this.tabs[4 * (2 * TAB + i) + c] = Math.max(-80, Math.log(Math.max(bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0), 1e-34))); }
    }
    this.ringLight(ball, f);
    return this.light ? rowsOf(K, p, ball.radiusM, this.rows) : null;
  }
  private ringLight(ball: Sphere, f: BodyFrame): void {
    const book = ball.ring ? bookOf(ball.id) : undefined;
    if (book && this.shineOf?.book !== book) {
      this.shineOf = { book, key: '' }; const inv = book.under.inv, width = f.order[f.sourceRow[0]!]!.radiusM / Math.hypot(...f.order[f.sourceRow[0]!]!.position.map((x, i) => x - ball.position[i]!));
      inSlices((function* () { return yield* ringShine(yield* book.shows(), book.under.sines[0]!, inv, width, 1e-3, book.edges.from, book.edges.to, ...SHINE); })()).then(d => { if (this.shineOf?.book === book) { this.shine = d; this.again(); } }, this.fail('ring light'));
    } else if (!book) { this.shineOf = null; this.shine = null; }
    const row = f.order.indexOf(ball), n = f.order.length, r = f.sourceRow[0]!, o = 4 * (row * n + r), au = 149597870.7 / Math.hypot(f.pairs[o]!, f.pairs[o + 1]!, f.pairs[o + 2]!), flux: V3 = [0, 1, 2].map(c => f.sources[c]! * au * au / Math.PI) as V3;
    for (let i = 0; i < SHINE[0] * SHINE[1]; i++) for (let c = 0; c < 3; c++) this.tabs[4 * i + c] = this.shine ? this.shine[4 * i + c]! * flux[c]! : 0;
  }
  destroy(): void { this.map?.destroy(); this.light?.destroy(); }
}

/** What the trace reads of the one ball of gas in the picture: its map of weather and the light of its columns as textures, its numbers in the uniform of the living ball (living.ts), and the light of its rings on it. */
import { noteFault } from '../../../core/spawn';
import { retire } from '../../../engine/gpu/retired';
import { half } from '../data';
import { inSlices } from '../../../makers/galaxy/slices';
import { firstSun, SOURCE_FLOATS, type Bands, type BodyFrame } from '../../../engine/body/frame';
import type { V3 } from '../../../core/sunlight';
import type { Planet } from '../living/record';
import { radiance } from '../../../core/planck';
import { bookOf, type RingBook } from '../../ring/book';
import { ringShine } from '../../ring/shade';
import { sumsOf } from '../../ring/bands';
import type { Sphere } from '../../../engine/body/scene';
import { ACROSS, DOWN, PHASES, tile } from './columns';
import { KINDS, type Kind, type KindName } from './kinds';
import { auroraOf, candelas, flashList, flashOf, tailOf } from './night';
import { channelsOf, columnsHere, columnsSoon, flatOf, kindOf, mapHere, mapSoon, NEAR, pieceSoon, STEEP } from './look';
import type { PieceHead } from './pack';

/** Columns side by side in the texture of light, and rows of angles. */
export const TILES = 24, LIGHT = [TILES * ACROSS, PHASES.length * DOWN] as const;
/** Least and greatest warmth of a giant's table of heat, K. */
export const heatOf = (p: Planet): [number, number] => [.5 * p.warmth, Math.max(1.6 * p.warmth + 400 * Number(p.warmth > 380), p.warmth + 60)];
/** Latitudes by hours of the ring's light on the planet. One latitude is the equator, whose two sides see different faces of the ring. */
export const SHINE = [15, 8] as const;
/** Row of the table where the weights of LAM stand. */
export const SPECTRUM = 120;
/** Rows whose fourth number holds the light that a giant sends out by itself, three each: aurora, lightning, its tail of lost air (night.ts); 0 where it has none. */
export const GLOWS = { aurora: 120, flash: 123, tail: 0 } as const;
const TAB = 64;

/** A piece comes when a pixel on it takes less than this, km (a texel of the globe's map is 220), and goes when it takes twice that. */
export const CLOSE_KM = 110;
/** Which piece the eye is near to: `eye` in radii on the axes of the map; `pixel` radians. One that is there stays until it is far. */
export function pieceNear(kind: KindName, eye: V3, pixel: number, radiusKm: number, now: string | null): string | null {
  let best: string | null = null, least = Infinity;
  for (const n of NEAR) {
    if (n.kind !== kind) continue; const to = eye.map((x, i) => x - n.at[i]!), d = Math.hypot(...to), over = to.reduce((a, x, i) => a + x * n.at[i]!, 0) / d;
    // Seen from below its horizon: not at all. Near the edge of the disc it waits.
    if (over > .05 && d * pixel * radiusKm < CLOSE_KM * (n.name === now ? 2 : 1) && d * (n.name === now ? .8 : 1) < least) { best = n.name; least = d * (n.name === now ? .8 : 1); }
  }
  return best;
}
/** All tiles for one set of channels, as half floats; a row of angles at a time. */
export function* lightOf(kind: KindName, channels: readonly (readonly number[])[]): Generator<void, Uint16Array<ArrayBuffer>> {
  if (KINDS[kind].far) return new Uint16Array(LIGHT[0] * LIGHT[1] * 4);
  const all = columnsHere()!, out = new Uint16Array(LIGHT[0] * LIGHT[1] * 4), one = half(1);
  for (let a = 0; a < PHASES.length; a++) {
    let column = 0;
    for (const name of kind === 'jupiter' ? ['jupiter', 'clearing'] : [kind]) { const c = all[name]!; for (let i = 0; i < (name === 'clearing' ? c.dyes : c.depths * c.dyes); i++, column++) { const t = tile(c, channels, a, i, KINDS[kind].gain); for (let y = 0; y < DOWN; y++) for (let x = 0; x < ACROSS; x++) { const o = 4 * ((a * DOWN + y) * LIGHT[0] + column * ACROSS + x), q = 3 * (y * ACROSS + x); out[o] = half(t[q]!); out[o + 1] = half(t[q + 1]!); out[o + 2] = half(t[q + 2]!); out[o + 3] = one; } } }
    yield;
  }
  // The fourth number is free: the list of flashes stands there, one to a texel.
  if (kind === 'jupiter') flashList().forEach((x, i) => { out[4 * i + 3] = half(x); });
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
  /** A piece of finer weather near the eye, in the place of the sea's tiles, which a ball of gas has not. */
  piece: GPUTexture | null = null; private head: PieceHead | null = null; private pieceOf: string | null = null; private pieceAsked: string | null = null;
  private lighting = false;
  private mapOf = ''; private asked = ''; private rows = 0; private lightOf = ''; private shineOf: RingBook | null = null; private shining = false; private ringOf = ''; private failed = '';
  constructor(private readonly device: GPUDevice, private readonly again: () => void) {}
  get waits() { return !this.failed && (!!this.asked || !this.map || !this.light || this.lighting || !!this.pieceAsked) || this.shining; }
  get holding() { return this.shining && !this.shine; }
  private fail(what: string) { return (e: unknown) => { this.failed = what; noteFault('A giant has no weather yet.', String(e)); this.again(); }; }

  /** Asks for what is missing. True when it can be drawn. */
  update(ball: Sphere & { planet: Planet }, f: BodyFrame, bands: Bands): GiantRows | null {
    const p = ball.planet, kind = kindOf(p), K = KINDS[kind], sun = f.order[f.sourceRow[firstSun(f)]!], kelvin = sun?.temperatureK ?? 5772;
    const named = `${kind} ${ball.radiusM}`, m = mapHere(kind, ball.radiusM);
    if (this.mapOf !== named) {
      if (!m || !columnsHere()) { if (this.failed !== named && this.asked !== named) {
        this.asked = named; this.failed = '';
        Promise.all([mapSoon(kind, ball.radiusM), columnsSoon()]).then(this.again, e => {
          if (this.asked === named) this.fail(named)(e);
        });
      } return null; }
      this.failed = ''; this.mapOf = named; this.rows = m.rows; this.lighting = false; this.lightOf = ''; retire(this.device, this.map, this.light); this.light = null; this.changed = true;
      const made = m.levels, depth = made[0]!.layers.length;
      this.map = this.device.createTexture({ label: 'weather of a giant', format: 'rgba8unorm', size: [...made[0]!.size, depth], mipLevelCount: made.length, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      made.forEach(({ size, layers }, l) => layers.forEach((d, z) => this.device.queue.writeTexture({ texture: this.map!, mipLevel: l, origin: [0, 0, z] }, d, { bytesPerRow: 4 * size[0] }, size)));
    }
    this.asked = '';
    // How much each of LAM counts in each channel, behind the ring's light: the closed form is worked out at each and then summed.
    sumsOf(bands, kelvin, () => 1).channels.forEach((c, k) => c.forEach((m, l) => { this.tabs[4 * (SPECTRUM + l) + k] = m; }));
    const night = kind === 'jupiter', far = Math.hypot(...sun ? sun.position.map((x, i) => x - ball.position[i]!) : [Infinity]);
    this.glow('aurora', night && !ball.aurora && auroraOf(bands)); this.glow('flash', night && flashOf(bands)); this.glow('tail', !!K.far?.tail && !!sun && tailOf(bands, kelvin, candelas(kelvin) * (sun.radiusM / far) ** 2));
    const key = JSON.stringify([kind, p.warmth, p.gases, bands, kelvin]);
    if (!this.lighting && key !== this.lightOf) {
      this.lighting = true;
      this.lightOf = key; this.failed = ''; const mine = key;
      inSlices(lightOf(kind, channelsOf(p, bands, kelvin))).then(d => {
        if (this.lightOf !== mine) return;
        this.lighting = false;
        const t = this.device.createTexture({ label: 'light of a giant', format: 'rgba16float', size: [...LIGHT], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
        this.device.queue.writeTexture({ texture: t }, d, { bytesPerRow: 8 * LIGHT[0] }, [...LIGHT]); retire(this.device, this.light); this.light = t; this.changed = true; this.again();
      }, e => { if (this.lightOf === key) { this.lighting = false; this.fail(key)(e); } });
      for (let i = 0; i < TAB; i++) for (let c = 0; c < 3; c++) { const [cool, warm] = heatOf(p), T = cool + (warm - cool) * i / (TAB - 1); this.tabs[4 * (2 * TAB + i) + c] = Math.max(-80, Math.log(Math.max(bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0), 1e-34))); }
    }
    this.ringLight(ball, f);
    return this.light ? rowsOf(K, p, ball.radiusM, this.rows) : null;
  }
  /** Rows of the piece near the eye (living.ts `east`, `north`, `gusts`), none where there is none. `axes`: those of the ground, as rows on the view's. */
  near(ball: Sphere & { planet: Planet }, f: BodyFrame, axes: readonly V3[]): { east: [number, number, number, number]; north: [number, number, number, number]; gusts: [number, number, number, number] } | null {
    const kind = kindOf(ball.planet), to = f.eyeKm[f.order.indexOf(ball)]!, R = ball.radiusM / 1e3, on = (a: V3) => -(to[0] * a[0] + to[1] * a[1] + to[2] * a[2]) / R, turn = 2 * Math.PI * (ball.planet.like ? 0 : ball.planet.seed * .61803398875 % 1), x = on(axes[0]!), y = -on(axes[1]!), eye: V3 = [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn), on(axes[2]!)];
    const want = pieceNear(kind, eye, 1 / f.focal, R, this.pieceOf ?? this.pieceAsked);
    if (want !== this.pieceOf && this.piece) { retire(this.device, this.piece); this.piece = null; this.head = null; this.pieceOf = null; this.changed = true; }
    if (want && want !== this.pieceOf && this.pieceAsked !== want && this.failed !== want) {
      this.pieceAsked = want;
      pieceSoon(want).then(m => {
        if (this.pieceAsked !== want) return; this.pieceAsked = null; this.pieceOf = want; this.head = m.head;
        this.piece = this.device.createTexture({ label: 'piece of a giant', format: 'rgba8unorm', size: [...m.levels[0]!.size, 1], mipLevelCount: m.levels.length, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
        m.levels.forEach(({ size, data }, l) => this.device.queue.writeTexture({ texture: this.piece!, mipLevel: l }, data, { bytesPerRow: 4 * size[0] }, size)); this.changed = true; this.again();
      }, (e: unknown) => { if (this.pieceAsked === want) this.pieceAsked = null; this.fail(want)(e); });
    } else if (!want) this.pieceAsked = null;
    const h = this.head; if (!h || !this.piece) return null;
    const a = h.axes, wide = h.nx * h.km / h.radiusKm, tall = h.ny * h.km / h.radiusKm;
    return { east: [a[3]!, a[4]!, a[5]!, wide], north: [a[6]!, a[7]!, a[8]!, tall], gusts: [h.low / h.radiusKm, (h.high - h.low) / h.radiusKm, h.km / h.radiusKm, 1] };
  }
  private glow(row: keyof typeof GLOWS, x: V3 | false): void { for (let c = 0; c < 3; c++) this.tabs[4 * (GLOWS[row] + c) + 3] = x ? x[c]! : 0; }
  private ringLight(ball: Sphere, f: BodyFrame): void {
    const src = firstSun(f), r = f.sourceRow[src], sun = r === undefined ? undefined : f.order[r];
    const book = ball.ring && sun ? bookOf(ball) : undefined;
    if (book && sun && this.shineOf !== book) {
      const key = JSON.stringify([ball.id, ball.radiusM, ball.ring, book.under.bands]);
      if (key !== this.ringOf) this.shine = null;
      this.ringOf = key;
      this.shineOf = book; this.shining = true;
      const width = sun.radiusM / Math.hypot(...sun.position.map((x, i) => x - ball.position[i]!));
      const make = function* () {
        const shows = yield* book.shows();
        return yield* ringShine(shows, book.under.sines[0]!, book.under.inv, width, 1e-3, book.edges.from, book.edges.to, ...SHINE);
      };
      void inSlices(make()).then(d => {
        if (this.shineOf === book) this.shine = d;
      }, e => noteFault('The light from the rings could not be calculated.', String(e))).finally(() => {
        if (this.shineOf === book) { this.shining = false; this.again(); }
      });
    } else if (!book) { this.shineOf = null; this.shine = null; this.shining = false; }
    const row = f.order.indexOf(ball), o = 4 * (row * f.order.length + (r ?? row));
    const au = sun ? 149597870.7 / Math.hypot(f.pairs[o]!, f.pairs[o + 1]!, f.pairs[o + 2]!) : 0;
    const flux = [0, 1, 2].map(c => sun ? f.sources[src * SOURCE_FLOATS + c]! * au * au / Math.PI : 0);
    for (let i = 0; i < SHINE[0] * SHINE[1]; i++) for (let c = 0; c < 3; c++) this.tabs[4 * i + c] = this.shine ? this.shine[4 * i + c]! * flux[c]! : 0;
  }
  destroy(): void { this.shineOf = null; this.pieceAsked = null; this.lightOf = ''; this.map?.destroy(); this.light?.destroy(); this.piece?.destroy(); }
}

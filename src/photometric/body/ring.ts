/**
 * Rings of planets in the body trace: flat sheets of grains, lit from both sides, shaded by the planet and by moons, and shading the planet. The model, its light and its
 * averages are those of cloud/ringed-giants (rings/): this file lays its tables out for the shader. Their code goes into the trace only when a scene has rings: without
 * them the shader, its bindings and its buffers are what they were.
 */
import { noteFault } from '../../core/spawn';
import { Table } from '../../engine/table';
import { phase, rate, seconds, steps, window } from '../../universe/clock';
import ringWgsl from '../../shaders/photometric/body/ring.wgsl?raw';
import iceWgsl from '../../shaders/photometric/body/ice.wgsl?raw';
import debrisWgsl from '../../shaders/photometric/body/ring-debris.wgsl?raw';
import formWgsl from '../../shaders/photometric/body/ring-form.wgsl?raw';
import tiltedWgsl from '../../shaders/photometric/body/ring-tilted.wgsl?raw';
import { BALL_FLOATS, BallRows, SOURCE_FLOATS, SourceRows, type Bands, type BodyFrame } from './frame';
import { inSlices } from '../slices';
import type { V3 } from './light';
import type { AirNow, PartLayer, TracePart } from './parts';
import { LAYER_TEXELS, type TableRoom } from './tables';
import { radiance } from './planck';
import { AU_M, type BodyScene, type Sphere } from './scene';
import { LIT, RingBook, showBook, type Fine, type Under } from './rings/book';
import { EDGE, edgeTable, HOURS, RADII } from './rings/shade';
import { LOW, RUNGS, rungOf } from './rings/table';
import { pastIce, sumsOf } from './rings/bands';
import { TILT_ROWS, TILT_TEXELS, tiltRows } from './rings/tilted';
import { debrisColours, DEBRIS_ROOM, type Debris, type DebrisName, type LineDebris } from './rings/debris';
import { IceRows, RingIce, type IceFrame } from './rings/ice';
import { debrisSoon, giantLook } from './giants/look';

/** Sheets drawn at once, those of the widest ring first. */
export const SHEETS = 3;
/** Stretches of the first sheet and of the others: Saturn's rings in steps of 9 km. A row is as long again with its halves. */
export const ACROSS = [8192, 1024, 1024] as const;
/** Stretches of the window of finer rows in the first sheet, about the place that the eye is near to: down to the step of the makers, 1.14 km on Saturn. */
export const FINE = 2048;
/** Rungs of the eye's height held for each of the two strongest suns. */
export const RUNGS_HELD = [6, 3] as const;
/** Struct Ring of body/ring.wgsl, and Rings, that holds the list of them. */
export const RingRows = new Table('RING', { pole: ['x', 'y', 'z', 'ball:u32'], east: ['x', 'y', 'z', 'kind:u32'], size: ['r0', 'wide', 'across:u32', 'thick'], part: ['a', 'b', 'c', 'd'], law: ['scale', 'power', 'surge', 'inv'], dust: ['r', 'g', 'b', 'haze'], glow: ['r', 'g', 'b', 'age'],
  texels: ['common:u32', 'edge:u32', 'shine:u32', 'gap:u32'], first: ['at:u32', 'rung:u32', 'each:u32', 'steps:u32'], second: ['at:u32', 'rung:u32', 'each:u32', 'steps:u32'],
  near: ['r0', 'wide'], nearAt: ['across:u32', 'common:u32', 'gap:u32'], nearFirst: ['at:u32', 'rung:u32', 'each:u32', 'steps:u32'], nearSecond: ['at:u32', 'rung:u32', 'each:u32', 'steps:u32'] } as const);
/** Struct Tilt: a ring that need not lie flat; drawn at once, of the first planets that have them. */
export const TILTS = 4;
export const TiltRows = new Table('TILT', { pole: ['x', 'y', 'z', 'ball:u32'], east: ['x', 'y', 'z', 'seed:u32'], size: ['a0', 'da', 'rows:u32', 'first:u32'], way: ['way', 'spin', 'inv'] } as const);
/** Struct Debris. */
export const DebrisRows = new Table('DEBRIS', { pole: ['x', 'y', 'z', 'ball:u32'], east: ['x', 'y', 'z'], size: ['a0', 'da', 'rows:u32', 'first:u32'], stones: ['r', 'g', 'b', 'spin'], dust: ['r', 'g', 'b', 'inv'], more: ['glow'] } as const);
export const RingsRows = new Table('RINGS', { head: ['count:u32', 'first:u32', 'tilted:u32'], list: SHEETS * RingRows.rows, tilts: TILTS * TiltRows.rows, debris: DebrisRows.rows, ice: IceRows.rows } as const);

const layers = (texels: number) => Math.ceil(texels / LAYER_TEXELS), LOOKS = (i: number) => layers(4 * ACROSS[i]!), COMMON = (i: number) => layers(4 * ACROSS[i]!), OWN = layers(EDGE + 2 * RADII * HOURS);
/** Where a sheet's runs begin, in layers. */
export const ROOM = ACROSS.map((_, i) => { let at = 0; for (let k = 0; k < i; k++) at += OWN + COMMON(k) + (RUNGS_HELD[0] + RUNGS_HELD[1]) * LOOKS(k); return { own: at, common: at + OWN, looks: [at + OWN + COMMON(i), at + OWN + COMMON(i) + RUNGS_HELD[0] * LOOKS(i)] as const, each: LOOKS(i), end: at + OWN + COMMON(i) + (RUNGS_HELD[0] + RUNGS_HELD[1]) * LOOKS(i) }; });

/** The window's rows: what every height shares, then the rungs. */
export const WINDOW = (() => { const each = layers(4 * FINE), common = ROOM[SHEETS - 1]!.end; return { common, each, looks: [common + each, common + each * (1 + RUNGS_HELD[0])] as const, end: common + each * (1 + RUNGS_HELD[0] + RUNGS_HELD[1]) }; })();

export const ringPart: TracePart = { id: 'rings', module: `${ringWgsl}\n${formWgsl}\n${tiltedWgsl}\n${debrisWgsl}\n${iceWgsl}`, tables: WINDOW.end + layers(TILTS * TILT_ROWS * TILT_TEXELS), at: {
  begin: 'rings_meet(d, p, len, pixel);\n  ice_meet(p, id.xy);',
  ball: 'if (rings_left > 0u) { rings_upto(ring_limit(b, d, p, len), &light, &through, &dist); }',
  end: 'if (rings_left > 0u) { rings_upto(1e37, &light, &through, &dist); }',
  light_at: 'l = rings_shade(p, src, l);',
} };

/** Which rungs to hold for heights of the eye between two cosines: the first, how many a step, how many. Those held stay while they do. */
export function rungsFor(low: number, high: number, held: number, now?: { rung: number; each: number }): { rung: number; each: number } {
  const a = Math.floor(rungOf(low)), b = Math.min(Math.ceil(rungOf(high) + 1e-9), RUNGS - 1), each = Math.max(1, Math.ceil((b - a) / (held - 1)));
  if (now && now.each === each && now.rung <= a && now.rung + (held - 1) * each >= b) return now;
  // The spare rungs lie on both sides. A wide step may not end on the last rung: what is over it stands at it.
  return { rung: Math.max(0, Math.min(a - Math.floor(((held - 1) * each - (b - a)) / 2), RUNGS - 1 - (held - 1) * each)), each };
}
/** Least and greatest cosine between the picture's rays and a pole on the view's axes. */
export function heights(f: Pick<BodyFrame, 'width' | 'height' | 'focal'>, pole: V3): [number, number] {
  let low = 1, high = 0, up = false, down = false;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const x = (i / 8 - .5) * f.width / f.focal, y = (j / 8 - .5) * f.height / f.focal, c = (x * pole[0] + y * pole[1] - pole[2]) / Math.hypot(x, y, 1);
    if (c < 0) down = true; else up = true; low = Math.min(low, Math.abs(c)); high = Math.max(high, Math.abs(c));
  }
  return [up && down ? LOW : Math.max(low * .97, LOW), Math.min(Math.max(high * 1.03, 2 * LOW), 1)];
}
/** Where on a ring its pixels take less than `under` of the radius (planet radii): from, to, the place of the finest, its width. `at`: the eye from the planet's middle, view axes, planet radii. */
export function nearest(f: Pick<BodyFrame, 'width' | 'height' | 'focal'>, pole: V3, at: V3, from: number, to: number, under: number): { from: number; to: number; best: number; width: number } | null {
  const high = at[0] * pole[0] + at[1] * pole[1] + at[2] * pole[2]; let a = Infinity, b = -Infinity, best = 0, width = Infinity;
  for (let i = 0; i < 17; i++) for (let j = 0; j < 17; j++) {
    const d: V3 = [(i / 16 - .5) * f.width / f.focal, (j / 16 - .5) * f.height / f.focal, -1], down = d[0] * pole[0] + d[1] * pole[1] + d[2] * pole[2], t = -high / down; if (!(t > 0) || !Number.isFinite(t)) continue;
    const p: V3 = [at[0] + t * d[0], at[1] + t * d[1], at[2] + t * d[2]], r = Math.hypot(...p); if (r < from || r > to) continue;
    const l = Math.hypot(...d), out = (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / r / l, mu = Math.max(Math.abs(down) / l, 1e-4), flat = Math.sqrt(Math.max(1 - mu * mu, 1e-12)), ra = out / flat, w = t * l / f.focal * Math.sqrt(Math.max((ra / mu) ** 2 + 1 - ra * ra, 0));
    if (w > under) continue; a = Math.min(a, r); b = Math.max(b, r); if (w < width) { width = w; best = r; }
  }
  return width < Infinity ? { from: a, to: b, best, width } : null;
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }, xyz = (v: V3) => ({ x: v[0], y: v[1], z: v[2] }), rgb = (v: V3) => ({ r: v[0], g: v[1], b: v[2] });
/** An axis of the equator that stands still among the stars, from the pole on the system's axes. */
const across = (pole: V3): V3 => { const p = unit(pole), a: V3 = Math.abs(p[0]) < .9 ? [1, 0, 0] : [0, 1, 0], k = dot(a, p); return unit([a[0] - k * p[0], a[1] - k * p[1], a[2] - k * p[2]]); };
/** Bulge of the planets that are known: it makes the pieces' swing a little slower than their round. */
const J2: Record<string, number> = { saturn: .0162907, uranus: .00334, neptune: .00341 };
/** Seconds of an orbit at a radius, in the planet's radii. */
const orbitS = (s: Sphere, r: number) => 2 * Math.PI * Math.sqrt(r ** 3 * s.radiusM / (s.gravity ?? 9.8));
/** Sines of the suns' heights go in steps of a tenth of a degree, for tables are made for them. */
const SINE = 1 / 573;

interface Held { key: string; book: RingBook | null; wanted: string }
export class RingLayer implements PartLayer {
  readonly part = ringPart;
  readonly data: GPUBuffer;
  private readonly held = new Map<string, Held>(); private put: string[] = []; private set: ({ rung: number; each: number } | undefined)[] = []; private readonly edge = edgeTable();
  /** Finer rows that are laid out now, and those on their way. */
  private fine: { who: string; key: string; made: Fine; put: boolean } | null = null; private making = false;
  /** A ring that is in the picture has no tables yet. */
  waits = false;
  private readonly ice: RingIce;
  constructor(private readonly device: GPUDevice, private readonly again: () => void = () => {}) {
    this.ice = new RingIce(device, () => this.again());
    this.data = device.createBuffer({ label: 'rings', size: 16 * RingsRows.rows, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }
  wanted(scene: BodyScene) { return scene.spheres.some(s => s.ring || s.tilted); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 17, resource: { buffer: this.data } }, { binding: 18, resource: { buffer: this.ice.buffer } }]; }
  /** Near its pieces a ring takes many rays a pixel. */
  get cutInto() { return this.near ? 48 : 0; }
  private near = false;
  get bytes() { return this.data.size + this.ice.bytes + ringPart.tables! * LAYER_TEXELS * 16; }

  /** The book of a planet's rings, asked for where it is not there; until another one is made the last stays. */
  private book(s: Sphere, sines: number[], bands: Bands, kelvin: number, fine: boolean): RingBook | null {
    const key = JSON.stringify([s.ring, s.radiusM, giantLook(s).known, s.albedo, sines.map(x => Math.round(x / SINE)), bands, kelvin, fine]);
    let h = this.held.get(s.id);
    if (!h) this.held.set(s.id, h = { key: '', book: null, wanted: '' });
    if (h.key !== key && h.wanted !== key) {
      const mine = h, look = giantLook(s), under: Under = { sines, bands, kelvin, inv: look.inv, sends: look.sends(bands, kelvin) }; mine.wanted = key;
      RingBook.make(s.ring!, s.radiusM, under, [fine ? ACROSS[0] : ACROSS[1], ACROSS[1]]).then(b => { if (mine.wanted === key) { mine.book = b; mine.key = key; showBook(s.id, b); this.again(); } }, (e: unknown) => noteFault('The rings of a planet could not be laid out.', String(e)));
    }
    return h.book;
  }
  /** The window of finer rows for the first sheet of a planet's rings. The last stays until the next is made, wherever it is still nearly true. low, high: rungs that the picture needs. */
  private window(id: string, name: string, book: RingBook, lit: Fine['lit'], seen: ReturnType<typeof nearest>, low: number, high: number, room: TableRoom): Fine | null {
    const S = book.sheets[0]!, n = S.sheet.tau.length, who = `${id} ${lit.map(l => l.face).join()}`;
    if (this.fine && (this.fine.who !== who || this.fine.made.lit.some(l => low < l.rung - 1.5 || high > l.rung + (l.held - 1) * l.each + 1.5))) this.fine = null;
    if (seen && n > S.across && !this.making) {
      const dr = S.sheet.dr, r0 = S.sheet.r0 - .5 * dr, span = (seen.to - seen.from) / dr, most = Math.log2(n / S.across) - 1; let p = Math.min(Math.max(Math.floor(Math.log2(seen.width / dr)), 0), most);
      while (p < most && span > .85 * FINE * 2 ** p) p++;
      const long = FINE * 2 ** p, step = long / 8, mid = span > .85 * long ? seen.best : .5 * (seen.from + seen.to), first = Math.min(Math.max(Math.round(((mid - r0) / dr - .5 * long) / step) * step, 0), n - long), key = `${who} ${name} ${first} ${long} ${lit.map(l => `${l.rung}/${l.each}`)}`;
      if (this.fine?.key !== key) {
        this.making = true;
        void inSlices(book.finer(first, long, FINE, lit)).then(made => { this.fine = { who, key, made, put: false }; this.again(); }, (e: unknown) => noteFault('The finer rows of a ring could not be laid out.', String(e))).finally(() => { this.making = false; });
      }
    }
    if (this.fine && !this.fine.put) {
      const { made } = this.fine, whole = (d: Float32Array) => { const o = new Float32Array(4 * LAYER_TEXELS * WINDOW.each); o.set(d); return o; }; this.fine.put = true;
      room.put(WINDOW.common, whole(made.common)); made.looks.forEach((l, s) => l.forEach((d, j) => room.put(WINDOW.looks[s]! + j * WINDOW.each, whole(d))));
    }
    return this.fine?.made ?? null;
  }
  private cloud: { name: DebrisName; made: Debris | LineDebris | null; put: boolean } | null = null;
  /** A cloud of debris: its map takes the room of the flat rings, so it is drawn only where there are none. */
  private debris(f: BodyFrame, bands: Bands, scene: BodyScene | undefined, room: TableRoom, out: Float32Array, taken: boolean): void {
    const row = f.order.findIndex(s => s.tilted?.debris), s = f.order[row]; if (!s || !scene || taken) { this.cloud = null; return; }
    const name = s.tilted!.debris!;
    if (this.cloud?.name !== name) { const mine: { name: DebrisName; made: Debris | LineDebris | null; put: boolean } = this.cloud = { name, made: null, put: false }; debrisSoon(name).then(m => { mine.made = m; this.again(); }, (e: unknown) => noteFault('A cloud of debris could not be read.', String(e))); }
    const c = this.cloud, m = c.made; if (!m) { this.waits = true; return; }
    if (!c.put || room.fresh) { c.put = true; const all = new Float32Array(4 * LAYER_TEXELS * Math.ceil(m.texels.length / 4 / LAYER_TEXELS)); all.set(m.texels); room.put(0, all); this.put = []; if (this.fine) this.fine.put = false; }
    const { pole, east } = this.stands(f, s, row), kelvin = f.order[f.sourceRow[0]!]?.temperatureK ?? 5772, [stones, dust] = debrisColours(sumsOf(bands, kelvin, pastIce)), mid = 2.02;
    DebrisRows.writeSome({ pole: { ...xyz(pole), ball: row }, east: xyz(east), size: 'line' in m ? { a0: 0, da: 0, rows: 1, first: 0 } : { a0: m.r0, da: (m.r1 - m.r0) / DEBRIS_ROOM[0], rows: DEBRIS_ROOM[0], first: 0 }, stones: { ...rgb(stones), spin: 'line' in m ? m.line : 2 * Math.PI * phase(scene.time, rate(orbitS(s, mid))) }, dust: { ...rgb(dust), inv: giantLook(s).inv }, more: { glow: 'line' in m ? 1 : m.most } }, out, RingsRows.at.debris);
  }
  /** Pole of a planet in the view, and the way from which its longitudes count: where the pole of its orbit lies, the system's third axis. */
  private stands(f: BodyFrame, s: Sphere, row: number): { pole: V3; east: V3 } {
    const at = row * BALL_FLOATS + BallRows.float('pole'), p = unit([...s.spin?.pole ?? [0, 0, 1]] as V3), over: V3 = [-p[2] * p[0], -p[2] * p[1], 1 - p[2] * p[2]], east = f.view(Math.hypot(...over) > 1e-6 ? unit(over) : across(p));
    return { pole: [f.balls[at]!, f.balls[at + 1]!, f.balls[at + 2]!], east: [east[0]!, east[1]!, east[2]!] };
  }
  private tiltsOf = '';
  /** Rings that need not lie flat: their rows, made again as the bulge turns them. */
  private tilts(f: BodyFrame, bands: Bands, scene: BodyScene | undefined, room: TableRoom, out: Float32Array): number {
    const all = f.order.flatMap((s, row) => s.tilted ? s.tilted.rings.map(r => ({ s, row, r, host: s.tilted!.host })) : []).slice(0, TILTS); if (!all.length || !scene) return 0;
    // The fastest of them turns by a twentieth of a degree in this time.
    const STEP = 600, count = window(scene.time, steps(STEP)).number, kelvin = f.order[f.sourceRow[0]!]?.temperatureK ?? 5772, key = JSON.stringify([all.map(x => [x.r, x.host]), bands, kelvin, all.some(x => x.r.plane === 'free') ? String(count) : 0]), size = TILT_ROWS * TILT_TEXELS * 4, first = WINDOW.end * LAYER_TEXELS;
    if (room.fresh || key !== this.tiltsOf) {
      this.tiltsOf = key; const data = new Float32Array(4 * LAYER_TEXELS * (ringPart.tables! - WINDOW.end)), sums = sumsOf(bands, kelvin, pastIce); all.forEach(({ r, host }, i) => data.set(tiltRows(host, r, sums, Number(count) * STEP), i * size)); room.put(WINDOW.end, data);
    }
    all.forEach(({ s, row, r }, i) => {
      const { pole, east } = this.stands(f, s, row);
      TiltRows.writeSome({ pole: { ...xyz(pole), ball: row }, east: { ...xyz(east), seed: r.shade ?? r.seed }, size: { a0: r.a0, da: (r.a1 - r.a0) / (TILT_ROWS - 1), rows: TILT_ROWS, first: first + i * TILT_ROWS * TILT_TEXELS }, way: { way: r.way, spin: 2 * Math.PI * phase(scene.time, rate(orbitS(s, .5 * (r.a0 + r.a1)))), inv: giantLook(s).inv } }, out, RingsRows.at.tilts + i * TiltRows.rows);
    });
    return all.length;
  }
  /** The rings of this frame, widest in the picture first. */
  write(f: BodyFrame, bands: Bands, scene?: BodyScene, _from?: unknown, _air?: AirNow, room?: TableRoom): boolean {
    if (!room) throw new Error('Rings need their place among the tables');
    if (room.fresh) { this.put = []; this.set = []; if (this.fine) this.fine.put = false; }
    const ringed = f.order.map((s, row) => ({ s, row, size: s.ring ? s.ring.outer / Math.hypot(...f.eyeKm[row]!) : 0 })).filter(x => x.s.ring).sort((a, b) => b.size - a.size || (a.s.id < b.s.id ? -1 : 1)).slice(0, SHEETS), out = new Float32Array(this.data.size / 4), n = f.order.length;
    for (const id of this.held.keys()) if (!ringed.some(x => x.s.id === id)) { this.held.delete(id); showBook(id, null); }
    let count = 0, close: IceFrame | null = null; this.waits = false;
    for (const [rank, { s, row }] of ringed.entries()) {
      const at = row * BALL_FLOATS + BallRows.float('pole'), pole: V3 = [f.balls[at]!, f.balls[at + 1]!, f.balls[at + 2]!], suns = f.sourceRow.slice(0, 4).map(r => { const o = 4 * (row * n + r); return unit([f.pairs[o]!, f.pairs[o + 1]!, f.pairs[o + 2]!]); });
      const eye = f.eyeKm[row]!, side = -dot(eye, pole), look = giantLook(s), book = this.book(s, suns.map(v => dot(v, pole)), bands, f.order[f.sourceRow[0]!]?.temperatureK ?? 5772, !rank);
      if (!book) { this.waits = true; continue; }
      const kelvin = s.ring!.kelvin, warm = [0, 1, 2].map(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(kelvin, um, bands.z), 0)), [low, high] = heights(f, pole);
      for (let k = 0; k < book.sheets.length && count < SHEETS; k++, count++) {
        const S = book.sheets[k]!, i = count, own = ROOM[i]!, texel = (layer: number) => layer * LAYER_TEXELS, name = `${s.id} ${this.held.get(s.id)!.key} ${k}`;
        // A book made for the first place is too long for another: it is drawn again when its own is made.
        if (S.across > ACROSS[i]!) { this.waits = true; break; }
        const fill = (layer: number, layers: number, key: string, data: () => readonly Float32Array[]) => {
          if (this.put[layer] === key) return; this.put[layer] = key;
          const whole = new Float32Array(4 * LAYER_TEXELS * layers); let o = 0; for (const d of data()) { whole.set(d, o); o += d.length; } room.put(layer, whole);
        };
        fill(own.own, OWN, name, () => [Float32Array.from({ length: 4 * EDGE }, (_, q) => q % 4 < 2 ? this.edge[Math.min((q >> 2) + q % 4, EDGE - 1)]! : 0), book.shine]);
        fill(own.common, COMMON(i), name, () => [book.commons[k]!]);
        const looks = suns.slice(0, LIT).map((v, sun) => {
          const face = side * dot(v, pole) > 0 ? 0 : 1, held = RUNGS_HELD[sun]!, set = this.set[2 * i + sun] = rungsFor(low, high, held, this.set[2 * i + sun]);
          for (let j = 0; j < held; j++) { const r = Math.min(set.rung + j * set.each, RUNGS - 1); fill(own.looks[sun]! + j * own.each, own.each, `${name} ${sun} ${face} ${r}`, () => [book.look(k, sun, face, r)]); }
          if (set.each === 1) book.ahead(k, sun, face, set.rung, set.rung + held - 1);
          return { at: texel(own.looks[sun]!), rung: set.rung, each: set.each, steps: held };
        });
        const scale = s.radiusM / 1e3, wide = S.sheet.tau.length * S.sheet.dr, lit = looks.map((l, sun) => ({ face: (side * dot(suns[sun]!, pole) > 0 ? 0 : 1) as 0 | 1, rung: l.rung, each: l.each, held: l.steps }));
        const F = rank || k ? null : this.window(s.id, name, book, lit, nearest(f, pole, [-eye[0] / scale, -eye[1] / scale, -eye[2] / scale], S.sheet.r0, S.sheet.r0 + wide, 2 * wide / S.across), rungOf(low), rungOf(high), room);
        const R = book.rings, none = { at: 0, rung: 0, each: 1, steps: 0 }, fine = (sun: number) => F?.lit[sun] ? { at: texel(WINDOW.looks[sun]!), rung: F.lit[sun]!.rung, each: F.lit[sun]!.each, steps: F.lit[sun]!.held } : none, kind = k ? 0 : R.kind, still = f.view(across([...s.spin?.pole ?? [0, 0, 1]] as V3)), turn = scene && (kind === 1 || kind === 3) ? 2 * Math.PI * phase(scene.time, rate(orbitS(s, R.par[0]!))) : 0, c = Math.cos(turn), z = Math.sin(turn);
        // As ring_side: the view's axes are mirrored against space.
        const beside: V3 = [still[1] * pole[2] - still[2] * pole[1], still[2] * pole[0] - still[0] * pole[2], still[0] * pole[1] - still[1] * pole[0]];
        if (!rank && !k) {
          const on = (v: V3): V3 => [dot(v, still), dot(v, beside), dot(v, pole)], g = s.gravity ?? 9.8;
          close = { book, ring: i, ice: s.ring!.ice, axes: [still, beside, pole], eye: on([-eye[0] / scale, -eye[1] / scale, -eye[2] / scale]), forward: on([0, 0, -1]), about: { gm: g * s.radiusM ** 2, j2: J2[R.name] ?? .01, radiusM: s.radiusM }, inv: look.inv, haze: look.haze, cloud: look.sends(bands, f.order[f.sourceRow[0]!]?.temperatureK ?? 5772)(1, .7, .7, .2), focal: f.focal, width: f.width, height: f.height, time: scene ? seconds(scene.time) : 0,
            stars: f.sourceRow.slice(0, LIT).map((q, sun) => { const o = 4 * (row * n + q), far = Math.hypot(f.pairs[o]!, f.pairs[o + 1]!, f.pairs[o + 2]!), at = sun * SOURCE_FLOATS + SourceRows.float('flux'); return { way: on(suns[sun]!), width: f.pairs[o + 3]! / far, light: [0, 1, 2].map(c => f.sources[at + c]! * (AU_M / 1e3 / far) ** 2 / Math.PI) as V3 }; }) };
        }
        RingRows.writeSome({ pole: { ...xyz(pole), ball: row }, east: { ...xyz([0, 1, 2].map(q => c * still[q]! + z * beside[q]!) as V3), kind }, size: { r0: S.sheet.r0 - .5 * S.sheet.dr, wide: S.sheet.tau.length * S.sheet.dr, across: S.across, thick: S.sheet.thick }, part: { a: R.par[0]!, b: R.par[1]!, c: R.par[2]!, d: R.par[3]! },
          law: { scale: book.scale, power: R.power, surge: R.surge, inv: look.inv }, dust: { ...rgb(book.dust[k]!), haze: look.haze }, glow: { ...rgb(warm.map((x, q) => x * book.glow[k]![q]!) as V3), age: 11 },
          texels: { common: texel(own.common), edge: texel(own.own), shine: texel(own.own) + EDGE, gap: texel(own.each) }, first: looks[0] ?? none, second: looks[1] ?? none,
          near: { r0: F?.r0 ?? 0, wide: F?.wide ?? 1 }, nearAt: { across: F ? FINE : 0, common: texel(WINDOW.common), gap: texel(WINDOW.each) }, nearFirst: fine(0), nearSecond: fine(1) }, out, RingsRows.at.list + i * RingRows.rows);
      }
    }
    this.waits ||= this.making;
    const tilted = this.tilts(f, bands, scene, room, out); this.debris(f, bands, scene, room, out, count > 0);
    RingsRows.writeSome({ head: { count, first: room.first, tilted } }, out);
    this.ice.write(close, out, RingsRows.at.ice); this.near = this.ice.shown; this.waits ||= this.ice.making;
    this.device.queue.writeBuffer(this.data, 0, out);
    const moved = this.ice.changed; this.ice.changed = false; return moved;
  }
  destroy(): void { this.data.destroy(); this.ice.destroy(); }
}

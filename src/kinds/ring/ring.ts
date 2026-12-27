/**
 * Rings of planets in the body trace: flat sheets of grains, lit from both sides, shaded by the planet and by moons, and shading the planet. The model, its light and its
 * averages are those of cloud/ringed-giants (rings/): this file lays its tables out for the shader. Their code goes into the trace only when a scene has rings: without
 * them the shader, its bindings and its buffers are what they were.
 */
import { noteFault } from '../../core/spawn';
import { Table } from '../../engine/table';
import { phase, rate, steps, window } from '../../universe/clock';
import ringWgsl from './shaders/ring.wgsl?raw';
import formWgsl from './shaders/ring-form.wgsl?raw';
import tiltedWgsl from './shaders/ring-tilted.wgsl?raw';
import { firstSun } from '../../engine/body/frame';
import { BALL_FLOATS, BallRows } from '../../engine/body/ball-rows';
import type { Bands } from '../../core/bands';
import type { BodyFrame } from '../../engine/body/body-frame';
import { inSlices } from '../../makers/galaxy/slices';
import type { V3 } from '../../core/sunlight';
import type { AirNow, PartLayer, TracePart } from '../../engine/body/trace-part.gpu';
import { LAYER_TEXELS, type TableRoom } from '../../engine/body/tables';
import { radiance } from '../../core/planck';
import type { BodyScene, Sphere } from '../../engine/body/scene';
import { CAST, LIT, RingBook, showBook, type Fine, type Under } from './book';
import { EDGE, edgeTable, HOURS, RADII } from './shade';
import { largest } from '../../engine/visible';
import { RUNGS, rungOf, ringLevels } from './table';
import { pastIce, sumsOf } from './bands';
import { TILT_ROWS, TILT_TEXELS, tiltRows } from './tilted';
import { giantLook } from '../planet/giants/look';
import { nearest, unit, across, orbitS, dot, heights, rungsFor } from './view';

/** Sheets drawn at once, those of the widest ring first. */
export const SHEETS = 3;
/** Stretches of the first sheet and of the others: Saturn's rings in steps of 9 km. A row is as long again with its halves. */
export const ACROSS = [8192, 1024, 1024] as const;
/** Stretches of the window of finer rows in the first sheet, about the place that the eye is near to: down to the step of the makers, 1.14 km on Saturn. */
export const FINE = 2048;
/** Rungs of the eye's height held for each of the two strongest suns. */
export const RUNGS_HELD = [6, 3] as const;
/** Struct Ring of kinds/ring/shaders/ring.wgsl, and Rings, that holds the list of them. */
export const RingRows = new Table('RING', { pole: ['x', 'y', 'z', 'ball:u32'], east: ['x', 'y', 'z', 'kind:u32'], size: ['r0', 'wide', 'across:u32', 'thick'], part: ['a', 'b', 'c', 'd'], law: ['scale', 'power', 'surge', 'inv'], dust: ['r', 'g', 'b', 'haze'], glow: ['r', 'g', 'b', 'age'],
  texels: ['common:u32', 'edge:u32', 'shine:u32', 'gap:u32'], first: ['at:u32', 'rung:u32', 'each:u32', 'steps:u32'], second: ['at:u32', 'rung:u32', 'each:u32', 'steps:u32'],
  near: ['r0', 'wide'], nearAt: ['across:u32', 'common:u32', 'gap:u32'], nearFirst: ['at:u32', 'rung:u32', 'each:u32', 'steps:u32'], nearSecond: ['at:u32', 'rung:u32', 'each:u32', 'steps:u32'] } as const);
/** Struct Tilt: a ring that need not lie flat; drawn at once, of the first planets that have them. */
export const TILTS = 4;
export const TiltRows = new Table('TILT', { pole: ['x', 'y', 'z', 'ball:u32'], east: ['x', 'y', 'z', 'seed:u32'], size: ['a0', 'da', 'rows:u32', 'first:u32'], way: ['way', 'spin', 'inv'] } as const);
export const RingsRows = new Table('RINGS', { head: ['count:u32', 'first:u32', 'tilted:u32', 'firstSun:u32'], list: SHEETS * RingRows.rows, tilts: TILTS * TiltRows.rows } as const);

const layers = (texels: number) => Math.ceil(texels / LAYER_TEXELS), LOOKS = (i: number) => layers(4 * ACROSS[i]!), COMMON = (i: number) => layers(4 * ACROSS[i]!), OWN = layers(EDGE + 2 * RADII * HOURS);
/** Where a sheet's runs begin, in layers. */
export const ROOM = ACROSS.map((_, i) => { let at = 0; for (let k = 0; k < i; k++) at += OWN + COMMON(k) + (RUNGS_HELD[0] + RUNGS_HELD[1]) * LOOKS(k); return { own: at, common: at + OWN, looks: [at + OWN + COMMON(i), at + OWN + COMMON(i) + RUNGS_HELD[0] * LOOKS(i)] as const, each: LOOKS(i), end: at + OWN + COMMON(i) + (RUNGS_HELD[0] + RUNGS_HELD[1]) * LOOKS(i) }; });

/** The window's rows: what every height shares, then the rungs. */
export const WINDOW = (() => { const each = layers(4 * FINE), common = ROOM[SHEETS - 1]!.end; return { common, each, looks: [common + each, common + each * (1 + RUNGS_HELD[0])] as const, end: common + each * (1 + RUNGS_HELD[0] + RUNGS_HELD[1]) }; })();

export const ringPart: TracePart = { id: 'rings', module: `${ringWgsl}\n${formWgsl}\n${tiltedWgsl}`, tables: WINDOW.end + layers(TILTS * TILT_ROWS * TILT_TEXELS), at: {
  begin: 'rings_meet(d, p, len, pixel);',
  ball: 'if (rings_left > 0u) { rings_upto(ring_limit(b, d, p, len), &light, &through, &dist); }',
  end: 'if (rings_left > 0u) { rings_upto(1e37, &light, &through, &dist); }',
  light_at: 'l = rings_shade(p, src, l);',
} };
const xyz = (v: V3) => ({ x: v[0], y: v[1], z: v[2] }), rgb = (v: V3) => ({ r: v[0], g: v[1], b: v[2] });
/** Sines of the suns' heights go in steps of a tenth of a degree, for tables are made for them. */
const SINE = 1 / 573;

interface Held { record: string; key: string; book: RingBook | null; making: string; refused: string }
export class RingLayer implements PartLayer {
  readonly part = ringPart;
  declare picture?: Float32Array; declare tiltData?: Float32Array;
  readonly data: GPUBuffer;
  private readonly held = new Map<string, Held>(); private put: string[] = []; private set: ({ rung: number; each: number } | undefined)[] = []; private readonly edge = edgeTable();
  /** Finer rows that are laid out now, and those on their way. */
  private fine: { who: string; key: string; made: Fine; put: boolean } | null = null; private making = false;
  /** A ring that is in the picture has no tables yet. */
  waits = false;
  holding = false;
  readonly drawnIds: string[] = [];
  get count() { return this.drawnIds.length; }
  omitted = 0;
  private previous = new Set<string>();
  private tiltedBefore = new Set<string>();
  private system = '';
  constructor(private readonly device: GPUDevice, private readonly again: () => void = () => {}) {
    this.data = device.createBuffer({ label: 'rings', size: 16 * RingsRows.rows, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }
  wanted(scene: BodyScene) { return scene.spheres.some(s => s.ring || s.tilted); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 17, resource: { buffer: this.data } }]; }
  get bytes() { return this.data.size + ringPart.tables! * LAYER_TEXELS * 16; }

  /** The book of a planet's rings, asked for where it is not there; until another one is made the last stays. */
  private book(s: Sphere, sines: number[], bands: Bands, kelvin: number, fine: boolean): RingBook | null {
    const look = giantLook(s);
    const record = JSON.stringify([s.ring, s.radiusM, bands, sines.length]);
    let h = this.held.get(s.id);
    if (h?.record !== record) this.held.set(s.id, h = { record, key: '', book: null, making: '', refused: '' });
    const across = fine ? ACROSS[0] : h.book?.sheets[0]?.across ?? ACROSS[1];
    const key = JSON.stringify([record, look.known, look.inv, s.albedo, sines.map(x => Math.round(x / SINE)), kelvin, across]);
    if (h.key === key) h.refused = '';
    else if (!h.making && h.refused !== key) {
      const mine = h, under: Under = { sines, bands, kelvin, inv: look.inv, sends: look.sends(bands, kelvin) };
      mine.making = key;
      void RingBook.make(s.ring!, s.radiusM, under, [across, ACROSS[1]]).then(b => {
        mine.book = b; mine.key = key; mine.refused = '';
      }, (e: unknown) => {
        mine.refused = key;
        noteFault('The rings of ' + s.id + ' could not be laid out.', String(e));
      }).finally(() => { mine.making = ''; if (this.held.get(s.id) === mine) this.again(); });
    }
    this.waits ||= !!h.making;
    this.holding ||= !h.book && !!h.making;
    showBook(s, h.book);
    return h.book;
  }
  /** The window of finer rows for the first sheet of a planet's rings. The last stays until the next is made, wherever it is still nearly true. low, high: rungs that the picture needs. */
  private refusedFine = '';
  private window(id: string, name: string, book: RingBook, lit: Fine['lit'], seen: ReturnType<typeof nearest>, low: number, high: number, room: TableRoom): Fine | null {
    const S = book.sheets[0]!, n = S.sheet.tau.length, who = `${id} ${name} ${lit.map(l => l.face).join()}`;
    if (this.fine && (this.fine.who !== who || this.fine.made.lit.some(l => low < l.rung - 1.5 || high > l.rung + (l.held - 1) * l.each + 1.5))) this.fine = null;
    if (seen && n > S.across && !this.making) {
      const dr = S.sheet.dr, r0 = S.sheet.r0 - .5 * dr, span = (seen.to - seen.from) / dr, most = Math.log2(n / S.across) - 1; let p = Math.min(Math.max(Math.floor(Math.log2(seen.width / dr)), 0), most);
      while (p < most && span > .85 * FINE * 2 ** p) p++;
      const long = FINE * 2 ** p, step = long / 8, mid = span > .85 * long ? seen.best : .5 * (seen.from + seen.to), first = Math.min(Math.max(Math.round(((mid - r0) / dr - .5 * long) / step) * step, 0), n - long), key = `${who} ${first} ${long} ${lit.map(l => `${l.rung}/${l.each}`)}`;
      if (this.refusedFine !== key) this.refusedFine = '';
      if (this.fine?.key !== key && !this.refusedFine) {
        this.making = true;
        void inSlices(book.finer(first, long, FINE, lit)).then(made => { this.fine = { who, key, made, put: false }; }, (e: unknown) => {
          this.refusedFine = key;
          noteFault('The finer rows of a ring could not be laid out.', String(e));
        }).finally(() => { this.making = false; this.again(); });
      }
    }
    if (this.fine && !this.fine.put) {
      const { made } = this.fine, whole = (d: Float32Array) => { const o = new Float32Array(4 * LAYER_TEXELS * WINDOW.each); o.set(d); return o; }; this.fine.put = true;
      room.put(WINDOW.common, whole(made.common)); made.looks.forEach((l, s) => l.forEach((d, j) => room.put(WINDOW.looks[s]! + j * WINDOW.each, whole(d))));
    }
    return this.fine?.made ?? null;
  }
  private tiltsOf = '';
  /** Rings that need not lie flat: their rows, made again as the bulge turns them. */
  private tilts(f: BodyFrame, bands: Bands, scene: BodyScene | undefined, room: TableRoom, out: Float32Array): number {
    const candidates = f.order.flatMap((s, row) => s.tilted ? s.tilted.rings.map((r, i) => ({
      s, row, r, host: s.tilted!.host, key: s.id + '/' + i, radiusPx: r.a1 * s.radiusM / 1e3 * f.focal / Math.hypot(...f.eyeKm[row]!),
    })) : []);
    const all = largest(candidates, TILTS, this.tiltedBefore);
    this.tiltedBefore = new Set(all.map(x => x.key));
    this.omitted += candidates.length - all.length;
    if (!all.length || !scene) return 0;
    this.drawnIds.push(...all.map(x => 'tilted/' + x.key));
    // The fastest of them turns by a twentieth of a degree in this time.
    const STEP = 600, count = window(scene.time, steps(STEP)).number, kelvin = f.order[f.sourceRow[firstSun(f)]!]?.temperatureK ?? 5772, key = JSON.stringify([all.map(x => [x.r, x.host]), bands, kelvin, all.some(x => x.r.plane === 'free') ? String(count) : 0]), size = TILT_ROWS * TILT_TEXELS * 4, first = WINDOW.end * LAYER_TEXELS;
    if (room.fresh || key !== this.tiltsOf) {
      this.tiltsOf = key; const data = new Float32Array(4 * LAYER_TEXELS * (ringPart.tables! - WINDOW.end)), sums = sumsOf(bands, kelvin, pastIce); all.forEach(({ r, host }, i) => data.set(tiltRows(host, r, sums, Number(count) * STEP), i * size)); room.put(WINDOW.end, data);
      this.tiltData = data;
    }
    all.forEach(({ s, row, r }, i) => {
      const at = row * BALL_FLOATS + BallRows.float('pole'), pole: V3 = [f.balls[at]!, f.balls[at + 1]!, f.balls[at + 2]!], p = unit([...s.spin?.pole ?? [0, 0, 1]] as V3), over: V3 = [-p[2] * p[0], -p[2] * p[1], 1 - p[2] * p[2]];
      // Longitudes count from where the pole of the orbit lies, which is the system's third axis.
      const east = f.view(Math.hypot(...over) > 1e-6 ? unit(over) : across(p));
      TiltRows.writeSome({ pole: { ...xyz(pole), ball: row }, east: { ...xyz([east[0]!, east[1]!, east[2]!]), seed: r.shade ?? r.seed }, size: { a0: r.a0, da: (r.a1 - r.a0) / (TILT_ROWS - 1), rows: TILT_ROWS, first: first + i * TILT_ROWS * TILT_TEXELS }, way: { way: r.way, spin: 2 * Math.PI * phase(scene.time, rate(orbitS(s, .5 * (r.a0 + r.a1)))), inv: giantLook(s).inv } }, out, RingsRows.at.tilts + i * TiltRows.rows);
    });
    return all.length;
  }
  /** The rings of this frame, widest in the picture first. */
  write(f: BodyFrame, bands: Bands, scene?: BodyScene, _from?: unknown, _air?: AirNow, room?: TableRoom): void {
    if (!room) throw new Error('Rings need their place among the tables');
    if (room.fresh) { this.put = []; this.set = []; if (this.fine) this.fine.put = false; }
    if (this.system !== (scene?.frame.id ?? '')) {
      this.system = scene?.frame.id ?? ''; this.held.clear(); this.previous.clear(); this.tiltedBefore.clear();
    }
    const candidates = f.order.flatMap((s, row) => s.ring ? [{
      s, row, key: s.id, radiusPx: s.ring.outer / 1e3 * f.focal / Math.hypot(...f.eyeKm[row]!),
    }] : []);
    const stars = f.sourceRow.filter(row => f.order[row]!.albedo === undefined).slice(0, CAST);
    const ringed = largest(candidates, SHEETS, this.previous);
    for (const { s } of candidates) if (!ringed.some(x => x.s === s)) showBook(s, null);
    const prior = this.previous.values().next().value;
    if (prior && ringed.length > 1) {
      const first = largest(ringed, 1, new Set([prior]))[0]!;
      ringed.splice(ringed.indexOf(first), 1);
      ringed.unshift(first);
    }
    this.previous = new Set(ringed.map(x => x.key));
    const out = new Float32Array(this.data.size / 4), n = f.order.length;
    for (const id of this.held.keys()) if (!this.previous.has(id)) this.held.delete(id);
    this.drawnIds.length = 0; this.omitted = candidates.length - ringed.length;
    let count = 0; this.waits = this.holding = false;
    for (const [rank, { s, row }] of ringed.entries()) {
      const at = row * BALL_FLOATS + BallRows.float('pole'), pole: V3 = [f.balls[at]!, f.balls[at + 1]!, f.balls[at + 2]!], suns = stars.map(r => { const o = 4 * (row * n + r); return unit([f.pairs[o]!, f.pairs[o + 1]!, f.pairs[o + 2]!]); });
      const eye = f.eyeKm[row]!, side = -dot(eye, pole), look = giantLook(s), book = this.book(s, suns.map(v => dot(v, pole)), bands, f.order[f.sourceRow[firstSun(f)]!]?.temperatureK ?? 5772, !rank);
      if (!book) continue;
      const end = SHEETS - (ringed.length - rank - 1);
      this.omitted += Math.max(0, count + book.sheets.length - end);
      const kelvin = s.ring!.kelvin, warm = [0, 1, 2].map(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(kelvin, um, bands.z), 0)), [low, high] = heights(f, pole);
      for (let k = 0; k < book.sheets.length && count < end; k++, count++) {
        const S = book.sheets[k]!, i = count, own = ROOM[i]!, texel = (layer: number) => layer * LAYER_TEXELS, name = `${s.id} ${this.held.get(s.id)!.key} ${k}`;
        const acrossHere = Math.min(S.across, ACROSS[i]!);
        this.drawnIds.push(s.id + '/' + k);
        const fill = (layer: number, layers: number, key: string, data: () => readonly Float32Array[]) => {
          if (this.put[layer] === key) return; this.put[layer] = key;
          const whole = new Float32Array(4 * LAYER_TEXELS * layers); let o = 0; for (const d of data()) { whole.set(d, o); o += d.length; } room.put(layer, whole);
        };
        fill(own.own, OWN, name, () => [Float32Array.from({ length: 4 * EDGE }, (_, q) => q % 4 < 2 ? this.edge[Math.min((q >> 2) + q % 4, EDGE - 1)]! : 0), book.shine]);
        fill(own.common, COMMON(i), name, () => [ringLevels(book.commons[k]!, acrossHere)]);
        const looks = suns.slice(0, LIT).map((v, sun) => {
          const face = side * dot(v, pole) > 0 ? 0 : 1, held = RUNGS_HELD[sun]!, set = this.set[2 * i + sun] = rungsFor(low, high, held, this.set[2 * i + sun]);
          for (let j = 0; j < held; j++) { const r = Math.min(set.rung + j * set.each, RUNGS - 1); fill(own.looks[sun]! + j * own.each, own.each, `${name} ${sun} ${face} ${r}`, () => [ringLevels(book.look(k, sun, face, r), acrossHere)]); }
          if (set.each === 1) book.ahead(k, sun, face, set.rung, set.rung + held - 1);
          return { at: texel(own.looks[sun]!), rung: set.rung, each: set.each, steps: held };
        });
        const scale = s.radiusM / 1e3, wide = S.sheet.tau.length * S.sheet.dr, lit = looks.map((l, sun) => ({ face: (side * dot(suns[sun]!, pole) > 0 ? 0 : 1) as 0 | 1, rung: l.rung, each: l.each, held: l.steps }));
        const F = rank || k ? null : this.window(s.id, name, book, lit, nearest(f, pole, [-eye[0] / scale, -eye[1] / scale, -eye[2] / scale], S.sheet.r0, S.sheet.r0 + wide, 2 * wide / S.across), rungOf(low), rungOf(high), room);
        const R = book.rings, none = { at: 0, rung: 0, each: 1, steps: 0 }, fine = (sun: number) => F?.lit[sun] ? { at: texel(WINDOW.looks[sun]!), rung: F.lit[sun]!.rung, each: F.lit[sun]!.each, steps: F.lit[sun]!.held } : none, kind = k ? 0 : R.kind, still = f.view(across([...s.spin?.pole ?? [0, 0, 1]] as V3)), turn = scene && (kind === 1 || kind === 3) ? 2 * Math.PI * phase(scene.time, rate(orbitS(s, R.par[0]!))) : 0, c = Math.cos(turn), z = Math.sin(turn);
        // As ring_side: the view's axes are mirrored against space.
        const beside: V3 = [still[1] * pole[2] - still[2] * pole[1], still[2] * pole[0] - still[0] * pole[2], still[0] * pole[1] - still[1] * pole[0]];
        RingRows.writeSome({ pole: { ...xyz(pole), ball: row }, east: { ...xyz([0, 1, 2].map(q => c * still[q]! + z * beside[q]!) as V3), kind }, size: { r0: S.sheet.r0 - .5 * S.sheet.dr, wide: S.sheet.tau.length * S.sheet.dr, across: acrossHere, thick: S.sheet.thick }, part: { a: R.par[0]!, b: R.par[1]!, c: R.par[2]!, d: R.par[3]! },
          law: { scale: book.scale, power: R.power, surge: R.surge, inv: look.inv }, dust: { ...rgb(book.dust[k]!), haze: look.haze }, glow: { ...rgb(warm.map((x, q) => x * book.glow[k]![q]!) as V3), age: 11 },
          texels: { common: texel(own.common), edge: texel(own.own), shine: texel(own.own) + EDGE, gap: texel(own.each) }, first: looks[0] ?? none, second: looks[1] ?? none,
          near: { r0: F?.r0 ?? 0, wide: F?.wide ?? 1 }, nearAt: { across: F ? FINE : 0, common: texel(WINDOW.common), gap: texel(WINDOW.each) }, nearFirst: fine(0), nearSecond: fine(1) }, out, RingsRows.at.list + i * RingRows.rows);
      }
    }
    this.waits ||= this.making;
    const tilted = this.tilts(f, bands, scene, room, out);
    RingsRows.writeSome({ head: { count, first: room.first, tilted, firstSun: firstSun(f) } }, out);
    this.picture = out;
    this.device.queue.writeBuffer(this.data, 0, out);
  }
  destroy(): void { this.held.clear(); this.data.destroy(); }
}

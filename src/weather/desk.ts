/** What the weather's worker does, apart from being a worker: one world's climate, its sky, and maps of cloud on demand. Long work is cut up, so that a question in between is answered. */
import type { Shelf } from '../engine/shelf';
import { breath } from '../photometric/slices';
import { cut, type Box } from './columns/maps';
import { FINE } from './columns/pass';
import { surfaceMap } from './surface';
import { cloudLand } from '../land-makers/cloud-land';
import { climateName, FINE_WIDE, openState, Weather, type GrowAt, type StockAt, type ShineAt, type Shone, type Like, type Storm, type Stormy } from './core';
import type { SheetAt, V3 } from './march/sky';
import type { Pour } from './cloud-bricks';

export interface World { /** Names its climate: the record and its seed. */ key: string; seed: number; like: Like; /** Hours of the weather's clock; 48 is the end of the made history. */ hours: number; cells?: number; days?: number; wide?: number }
export type Ask = { id: number; world: World; land?: Float32Array<ArrayBuffer>; /** A world whose land has makers of its own, in place of `land`. */ made?: 'first-earth'; /** Its climate, shipped with the page (core.ts packState). */ shipped?: ArrayBuffer } | { id: number; eye: V3; sheets: SheetAt[] } | { id: number; lumps: true } | { id: number; window: { fine: Box; land: Box } } | { id: number; flowAt: V3 } | { id: number; surface: number } | { id: number; storms: true } | { id: number; /** Clouds to grow, heaps and storms, of which `pour` then gives bricks: from then on they are left out of what the core lays on pages. */ grow: readonly GrowAt[]; /** Their light, solved over all of them, with its tables. */ shine?: { at: ShineAt; tables: ArrayBuffer[] } } | { id: number; /** Of the stock with this number: cells of the finest that a cell is wide, and the brick's place. */ pour: number; bricks: readonly Pour[] } | { id: number; stormy: SheetAt; x: number; y: number; across: number };
export type Tell = { id: number; ready: true } | { id: number; done: number } | { id: number; flow: V3; sheets: { words: Uint32Array<ArrayBuffer>; spans: Float32Array<ArrayBuffer> }[] } | { id: number; lumps: Float32Array<ArrayBuffer> } | { id: number; fine: Float32Array<ArrayBuffer>; land: Float32Array<ArrayBuffer> } | { id: number; flow: V3 } | { id: number; surface: Uint8Array<ArrayBuffer> } | { id: number; storms: Storm[] } | { id: number; stocks: StockAt[]; shone?: Shone } | { id: number; most: Float32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } | ({ id: number } & Stormy) | { id: number; none: string };

const NOT_YET = 'its weather is still being made';
/** Places round the land of a made world: for its climate, and for its maps of cloud. */
export const LAND_COARSE = 1152, LAND_FINE = 4096;
/** Work at a time, ms, before others are let in. */
const PIECE = 200;
export class Desk {
  private weather: Weather | null = null; private maps: { fine: Float32Array; fineWide: number; land: Float32Array; landWide: number } | null = null; private of = ''; private turn = 0;
  constructor(private readonly tell: (t: Tell, give?: Transferable[]) => void, private readonly shelf?: Shelf, private readonly now = () => performance.now()) {}

  async ask(q: Ask): Promise<void> {
    if ('lumps' in q) { const lumps = (this.weather ?? new Weather()).lumps(); this.tell({ id: q.id, lumps }, [lumps.buffer]); return; }
    if ('window' in q) {
      if (!this.maps) { this.tell({ id: q.id, none: NOT_YET }); return; }
      const m = this.maps, fine = cut(m.fine, m.fineWide, FINE, FINE, q.window.fine), land = cut(m.land, m.landWide, 6, 2, q.window.land); this.tell({ id: q.id, fine, land }, [fine.buffer, land.buffer]); return;
    }
    if ('storms' in q || 'stormy' in q) {
      if (!this.weather) { this.tell({ id: q.id, none: NOT_YET }); return; }
      if ('storms' in q) { this.tell({ id: q.id, storms: this.weather.storms() }); return; }
      const s = this.weather.stormy(q.stormy, q.x, q.y, q.across); this.tell({ id: q.id, ...s }, [s.columns.buffer]); return;
    }
    if ('surface' in q) { if (!this.maps) { this.tell({ id: q.id, none: NOT_YET }); return; } const surface = surfaceMap(this.maps.fine, this.maps.fineWide, q.surface); this.tell({ id: q.id, surface }, [surface.buffer]); return; }
    if ('grow' in q) {
      if (!this.weather) { this.tell({ id: q.id, none: NOT_YET }); return; }
      const w = this.weather, first = q.grow.map((g, i) => [g, i] as const).sort((a, b) => Number(a[0].storms) - Number(b[0].storms)), stocks: StockAt[] = []; w.unstock();
      for (const [g, i] of first) stocks[i] = w.stock(g);
      // Their light is solved over whole blocks, heaps first: where two hold a place, the finer speaks for it.
      if (q.shine) for (const [g] of first) { w.grow(g); w.aside(); }
      const shone = q.shine && w.shine(q.shine.at, q.shine.tables), of = (storms: boolean) => { const i = q.grow.findIndex(g => g.storms === storms); return i < 0 || !stocks[i]!.count ? null : { c: q.grow[i]!.c, km: stocks[i]!.reachKm }; };
      w.leave(of(false), of(true)); this.tell({ id: q.id, stocks, ...(shone ? { shone } : {}) }, [...stocks.flatMap(b => [b.held.buffer, b.foot.buffer]), ...(shone ? [...shone.grids.flatMap(g => [g.light.buffer, g.deep.buffer, g.clear.buffer]), shone.turns.buffer] : [])]); return;
    }
    if ('pour' in q) {
      if (!this.weather) { this.tell({ id: q.id, none: NOT_YET }); return; } const n = 18 ** 3, most = new Float32Array(q.bricks.length), words = new Uint32Array(n * q.bricks.length);
      q.bricks.forEach((b, i) => { const got = this.weather!.brick(q.pour, ...b); most[i] = got.most; words.set(got.words, i * n); }); this.tell({ id: q.id, most, words }, [most.buffer, words.buffer]); return;
    }
    if ('flowAt' in q) { this.tell(this.weather ? { id: q.id, flow: this.weather.flow(q.flowAt) } : { id: q.id, none: NOT_YET }); return; }
    if ('sheets' in q) {
      // Until its weather is there a world has no maps: the page keeps what it shows.
      if (!this.weather || !this.of) { this.tell({ id: q.id, none: NOT_YET }); return; }
      const sheets = this.weather.sheets(q.sheets), flow = this.weather.flow(q.eye); this.tell({ id: q.id, flow, sheets }, sheets.flatMap(s => [s.words.buffer, s.spans.buffer])); return;
    }
    const w = q.world, mine = ++this.turn; this.weather = null; this.maps = null; this.of = '';
    const name = climateName(w.key), kept = await this.shelf?.take(name) as { state?: Float32Array<ArrayBuffer> } | undefined, made = !!q.made; let land = q.land;
    let state = kept?.state ?? (q.shipped ? await openState(q.shipped) : undefined), history: Float32Array | null = null;
    // Each piece of long work has a core of its own: another world may come meanwhile.
    if (!land && !made) throw new Error('A world needs its land');
    if (!state) { if (made) land = await this.land(LAND_COARSE, mine) ?? undefined; if (!land) return; state = await this.work(new Weather().climate(land, w.like, w.seed, w.cells, w.days), mine, q.id, 0, 0.93) ?? undefined; if (!state) return; this.shelf?.give(name, { state }); }
    history = await this.work(new Weather().history(state, w.like, w.cells, w.days), mine, q.id, 0.93, 1); if (!history) return;
    // The climate's land is coarse, that of the maps fine, as the old pictures had them.
    if (made) land = await this.land(LAND_FINE, mine) ?? undefined; if (!land) return;
    const sky = new Weather(), fine = sky.sky(history, land, w.like, w.hours, undefined, w.cells, w.wide)!;
    if (mine !== this.turn) return;
    this.weather = sky; this.maps = { fine, fineWide: w.wide ?? FINE_WIDE, land, landWide: Math.sqrt(land.length / 3) }; this.of = w.key; this.tell({ id: q.id, ready: true });
  }
  private async land(wide: number, mine: number): Promise<Float32Array<ArrayBuffer> | null> {
    const all = new Float32Array(wide * wide / 2 * 6), rows = 8;
    for (let y = 0; y < wide / 2; y += rows) { all.set(cloudLand(wide, y, Math.min(y + rows, wide / 2)), y * wide * 6); await breath(); if (mine !== this.turn) return null; }
    return all;
  }
  /** Null where another world was asked for meanwhile. */
  private async work<T>(g: Generator<number, T>, mine: number, id: number, from: number, to: number): Promise<T | null> {
    for (;;) {
      const end = this.now() + PIECE; let done = 0;
      do { const s = g.next(); if (s.done) return s.value; done = s.value; } while (this.now() < end);
      this.tell({ id, done: from + (to - from) * done }); await breath(); if (mine !== this.turn) return null;
    }
  }
}

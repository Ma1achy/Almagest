/** What the weather's worker does, apart from being a worker: one world's climate, its sky, and maps of cloud on demand. Long work is cut up, so that a question in between is answered. */
import type { Shelf } from '../../engine/memory/shelf';
import { breath } from '../../makers/galaxy/slices';
import { cut, type Box } from './columns/maps';
import { FINE } from './columns/pass';
import { surfaceMap } from './surface';
import { cloudLand } from '../../makers/land/cloud-ground/index';
import { climateName, FINE_WIDE, openState, Weather, type Like, type Storm, type Stormy } from './core';
import type { SheetAt, V3 } from './march/sky';

export interface World { /** Names its climate: the record and its seed. */ key: string; seed: number; like: Like; /** Hours of the weather's clock; 48 is the end of the made history. */ hours: number; cells?: number; days?: number; wide?: number }
export type Ask = { id: number; world: World; land?: Float32Array<ArrayBuffer>; /** A world whose land has makers of its own, in place of `land`. */ made?: 'first-earth'; /** Its climate, shipped with the page (core.ts packState). */ shipped?: ArrayBuffer } | { id: number; eye: V3; sheets: SheetAt[] } | { id: number; lumps: true } | { id: number; window: { fine: Box; land: Box } } | { id: number; flowAt: V3 } | { id: number; surface: number } | { id: number; storms: true } | { id: number; stormy: SheetAt; x: number; y: number; across: number };
export type Tell = { id: number; ready: true } | { id: number; done: number } | { id: number; flow: V3; sheets: { words: Uint32Array<ArrayBuffer>; spans: Float32Array<ArrayBuffer> }[] } | { id: number; lumps: Float32Array<ArrayBuffer> } | { id: number; fine: Float32Array<ArrayBuffer>; land: Float32Array<ArrayBuffer> } | { id: number; flow: V3 } | { id: number; surface: Uint8Array<ArrayBuffer> } | { id: number; storms: Storm[] } | ({ id: number } & Stormy) | { id: number; none: string };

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

import { profileMs } from '../../../core/tape/profile';
import type { Shelf } from '../../../engine/run/memory/shelf';
import { breath } from '../../../makers/cosmos/galaxy/slices';
import { cut, type Box } from './columns/windows';
import { FINE } from './columns/pages';
import { surfaceMap } from './surface';
import { cloudLand } from '../../../makers/land/terrain-processes/cloud-ground/index';
import { climateName, FINE_WIDE, openState, Weather, type Like, type Storm, type Stormy } from './core';
import type { SheetAt, Vector3 } from './march/sky';

export interface World {   key: string; seed: number; like: Like;   hours: number; cells?: number; days?: number; wide?: number }
export type Ask = { id: number; world: World; land?: Float32Array<ArrayBuffer>;   made?: 'first-earth';   shipped?: ArrayBuffer } | { id: number; eye: Vector3; sheets: SheetAt[] } | { id: number; lumps: true } | { id: number; window: { fine: Box; land: Box } } | { id: number; flowAt: Vector3 } | { id: number; surface: number } | { id: number; storms: true } | { id: number; stormy: SheetAt; x: number; y: number; across: number };
export type Tell = { id: number; ready: true } | { id: number; done: number } | { id: number; flow: Vector3; sheets: { words: Uint32Array<ArrayBuffer>; spans: Float32Array<ArrayBuffer> }[] } | { id: number; lumps: Float32Array<ArrayBuffer> } | { id: number; fine: Float32Array<ArrayBuffer>; land: Float32Array<ArrayBuffer> } | { id: number; flow: Vector3 } | { id: number; surface: Uint8Array<ArrayBuffer> } | { id: number; storms: Storm[] } | ({ id: number } & Stormy) | { id: number; none: string; error?: { kind: 'land'; world: string } };

const NOT_YET = 'its weather is still being made';
export const LAND_COARSE = 1152, LAND_FINE = 4096;
const PIECE_MS = 200;
export class Desk {
  private weather: Weather | null = null; private maps: { fine: Float32Array; fineWide: number; land: Float32Array; landWide: number } | null = null; private of = ''; private turn = 0;
  constructor(private readonly tell: (t: Tell, give?: Transferable[]) => void, private readonly shelf?: Shelf, private readonly now = profileMs) {}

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
      if (!this.weather || !this.of) { this.tell({ id: q.id, none: NOT_YET }); return; }
      const sheets = this.weather.sheets(q.sheets), flow = this.weather.flow(q.eye); this.tell({ id: q.id, flow, sheets }, sheets.flatMap(s => [s.words.buffer, s.spans.buffer])); return;
    }
    if (!q.land && !q.made) {
      this.tell({ id: q.id, none: 'A world needs its land', error: { kind: 'land', world: q.world.key } });
      return;
    }
    const w = q.world, mine = ++this.turn; this.weather = null; this.maps = null; this.of = '';
    const name = climateName(w.key), kept = await this.shelf?.take(name) as { state?: Float32Array<ArrayBuffer> } | undefined, made = !!q.made; let land = q.land;
    let state = kept?.state ?? (q.shipped ? await openState(q.shipped) : undefined), history: Float32Array | null = null;
    if (!state) { if (made) land = await this.land(LAND_COARSE, mine) ?? undefined; if (!land) return; state = await this.work(new Weather().climate(land, w.like, w.seed, w.cells, w.days), mine, q.id, 0, 0.93) ?? undefined; if (!state) return; this.shelf?.give(name, { state }); }
    history = await this.work(new Weather().history(state, w.like, w.cells, w.days), mine, q.id, 0.93, 1); if (!history) return;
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
  private async work<T>(g: Generator<number, T>, mine: number, id: number, from: number, to: number): Promise<T | null> {
    for (;;) {
      const end = this.now() + PIECE_MS; let done = 0;
      do {
        const s = g.next();
        if (s.done) {
          this.tell({ id, done: to });
          return s.value;
        }
        done = s.value;
      } while (this.now() < end);
      this.tell({ id, done: from + (to - from) * done }); await breath(); if (mine !== this.turn) return null;
    }
  }
}

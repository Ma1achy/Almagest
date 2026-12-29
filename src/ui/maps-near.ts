/** The maps of the world one is at: its ground is asked of a worker once, and kept. It comes with the engine. */
import { spawn } from '../core/spawn';
import '../photometric/body/maps/worlds';
import { canMap, type Ground } from '../photometric/body/maps/ground';
import { mapsOf, type Known, type WorldMap } from '../photometric/body/maps/record';
import type { Globe } from '../photometric/body/living/globe';
import { mapNote, waitsForMap } from '../photometric/body/living/relief';
import type { GroundJob } from '../photometric/body/living/worker';

export interface GroundPort { postMessage(m: GroundJob): void; onmessage: ((e: { data: { id: number; ground: Ground; globe?: Globe } }) => void) | null; terminate?(): void }
export type Ball = Pick<Known, 'land' | 'planet' | 'radiusM' | 'icy'>;
/** Worlds whose grounds are kept: some 4 MB each. */
const MOST = 3;
export class MapsNear {
  private kept = new Map<string, WorldMap[]>(); private port: GroundPort | null = null; private last = 0;
  /** `ready`: an answer has come. */
  constructor(private readonly ready: () => void, private readonly make: (failed: () => void) => GroundPort | null = failed => typeof Worker === 'undefined' ? null : spawn('maps', () => new Worker(new URL('../photometric/body/living/worker.ts', import.meta.url), { type: 'module' }), failed) as unknown as GroundPort) {}
  /** Whether there are any, without making them. */
  any(w: Ball) { return !!w.land && canMap(w.land) || mapsOf(w).length > 0; }
  /** Null while they are worked out. */
  of(w: Ball): WorldMap[] | null {
    const key = JSON.stringify([w.radiusM, w.icy, w.land, w.planet]), have = this.kept.get(key); if (have) return have;
    const done = (more: Partial<Known>) => { const l = mapsOf({ ...w, ...more }); this.kept.set(key, l); if (this.kept.size > MOST) this.kept.delete(this.kept.keys().next().value!); return l; };
    if (!w.land || !canMap(w.land)) return done({});
    // The ground's own map comes first, so that it is not made twice.
    if (this.port || waitsForMap(w.land, w.radiusM)) return null;
    const end = (more: Partial<Known>) => { this.port?.terminate?.(); this.port = null; done(more); this.ready(); }, port = this.port = this.make(() => end({})); if (!port) return done({});
    port.onmessage = ({ data }) => { if (data.id === this.last) end({ ground: data.ground, ...data.globe ? { globe: data.globe } : {} }); };
    port.postMessage({ id: ++this.last, ground: { land: w.land, radiusM: w.radiusM, map: mapNote(w.land, w.radiusM) } }); return null;
  }
}

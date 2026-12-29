/** The maps of the world one is at: its ground is asked of a worker once, and kept. It comes with the engine. */
import { spawn } from '../core/spawn';
import '../photometric/body/maps/worlds';
import '../photometric/body/maps/below';
import { starMaps } from '../photometric/body/maps/bodies';
import { sunny } from '../photometric/body/maps/derived';
import { kindOf, mapHere, mapSoon } from '../photometric/body/giants/look';
import { steps } from '../universe/clock';
import { canMap, type Ground } from '../photometric/body/maps/ground';
import { grouped, mapsOf, type Known, type WorldMap } from '../photometric/body/maps/record';
import type { Globe } from '../photometric/body/living/globe';
import { mapNote, waitsForMap } from '../photometric/body/living/relief';
import type { GroundJob } from '../photometric/body/living/worker';

export interface GroundPort { postMessage(m: GroundJob): void; onmessage: ((e: { data: { id: number; ground: Ground; globe?: Globe } }) => void) | null; terminate?(): void }
export type Ball = Pick<Known, 'land' | 'planet' | 'radiusM' | 'icy' | 'star' | 'suns'>;
/** Worlds whose grounds are kept: some 4 MB each. */
const MOST = 3;
/** A star's spots are looked at again after this long on the clock. */
const STEP = steps(6 * 3600);
export class MapsNear {
  private kept = new Map<string, WorldMap[]>(); private made: { key: string; maps: WorldMap[] } | null = null; private asked = new Set<string>(); private port: GroundPort | null = null; private last = 0;
  /** `ready`: an answer has come. */
  constructor(private readonly ready: () => void, private readonly make: (failed: () => void) => GroundPort | null = failed => typeof Worker === 'undefined' ? null : spawn('maps', () => new Worker(new URL('../photometric/body/living/worker.ts', import.meta.url), { type: 'module' }), failed) as unknown as GroundPort) {}
  /** Whether there are any, without making them. */
  any(w: Ball) { return !!w.land && canMap(w.land) || !!w.planet?.giant || sunny(w).length > 0 || starMaps(w).length > 0; }
  /** Null while they are worked out. */
  of(w: Ball): WorldMap[] | null {
    const key = JSON.stringify([w.radiusM, w.icy, w.land, w.planet]), have = this.kept.get(key);
    // What is made of its ground stays. The suns move and a star's spots grow: those maps are made again when that is enough to see.
    const list = (fixed: WorldMap[]) => { const now = JSON.stringify([key, w.star && [w.star.look.seed, w.star.kelvin, String(w.star.time / STEP)], w.suns?.now.map(s => [s.to.map(x => x.toFixed(2)), s.flux.toPrecision(3)])]); if (this.made?.key !== now) this.made = { key: now, maps: grouped([...fixed, ...mapsOf({ radiusM: w.radiusM, star: w.star, suns: w.suns })]) }; return this.made.maps; };
    if (have) return list(have);
    const done = (more: Partial<Known>) => { const l = mapsOf({ land: w.land, planet: w.planet, radiusM: w.radiusM, icy: w.icy, ...more }); this.kept.set(key, l); if (this.kept.size > MOST) this.kept.delete(this.kept.keys().next().value!); return list(l); };
    if (w.planet?.giant) {
      const kind = kindOf(w.planet), map = mapHere(kind, w.radiusM); if (map) return done({ gas: { kind, map } });
      if (!this.asked.has(key)) { this.asked.add(key); mapSoon(kind, w.radiusM).then(this.ready, () => { this.kept.set(key, []); this.ready(); }); } return null;
    }
    if (!w.land || !canMap(w.land)) return list([]);
    // The ground's own map comes first, so that it is not made twice.
    if (this.port || waitsForMap(w.land, w.radiusM)) return null;
    const end = (more: Partial<Known>) => { this.port?.terminate?.(); this.port = null; done(more); this.ready(); }, port = this.port = this.make(() => end({})); if (!port) return done({});
    port.onmessage = ({ data }) => { if (data.id === this.last) end({ ground: data.ground, ...data.globe ? { globe: data.globe } : {} }); };
    port.postMessage({ id: ++this.last, ground: { land: w.land, radiusM: w.radiusM, map: mapNote(w.land, w.radiusM) } }); return null;
  }
}

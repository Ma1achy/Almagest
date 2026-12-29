/** The named places of the world one is at: asked of a worker once for each world, and kept. It comes with the engine. */
import { spawn } from '../core/spawn';
import { landmarkNames } from '../names/landmarks';
import type { Land } from '../photometric/body/land/relief';
import type { Landmark } from '../photometric/body/land/landmarks';
import type { MarkJob } from '../photometric/body/living/worker';
import { mapNote, waitsForMap } from '../photometric/body/living/relief';

export interface NamedPlace extends Landmark { name: string }
export interface MarkPort { postMessage(m: MarkJob): void; onmessage: ((e: { data: { id: number; marks: Landmark[] } }) => void) | null; terminate?(): void }
export interface World { universe: number; star: number; body: string; land: Land; radiusM: number }
const MOST = 6;
export class PlacesNear {
  private kept = new Map<string, NamedPlace[] | null>(); private port: MarkPort | null = null; private last = 0;
  /** `ready`: an answer has come. */
  constructor(private readonly ready: () => void, private readonly make: (failed: () => void) => MarkPort | null = failed => typeof Worker === 'undefined' ? null : spawn('landmarks', () => new Worker(new URL('../photometric/body/living/worker.ts', import.meta.url), { type: 'module' }), failed) as unknown as MarkPort) {}
  /** What is known by now; empty while it is worked out, and where it could not be. */
  of(w: World): NamedPlace[] {
    const key = JSON.stringify([w.universe, w.star, w.body, w.radiusM, w.land]), have = this.kept.get(key); if (have !== undefined) return have ?? [];
    // One at a time; and the ground's own map comes first, so that it is not made twice.
    if (this.port || waitsForMap(w.land, w.radiusM)) return [];
    const done = (l: NamedPlace[] | null) => { this.port?.terminate?.(); this.port = null; this.kept.set(key, l); if (this.kept.size > MOST) this.kept.delete(this.kept.keys().next().value!); this.ready(); };
    const port = this.port = this.make(() => done(null)); if (!port) { this.kept.set(key, null); return []; }
    port.onmessage = ({ data }) => { if (data.id !== this.last) return; const names = landmarkNames(w.universe, w.star, w.body, data.marks); done(data.marks.map((m, i) => ({ ...m, name: names[i]! }))); };
    port.postMessage({ id: ++this.last, marks: { land: w.land, radiusM: w.radiusM, map: mapNote(w.land, w.radiusM) } }); return [];
  }
}

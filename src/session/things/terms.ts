import { held } from '../../makers/land/planet-sites/living/ground/relief';
import type { PageJob } from '../../kinds/land/planet/land/page/work';
import { heard } from '../../core/workers/spawn';
import type { PageMaker } from '../../kinds/land/planet/land/page/maker';
import { siteGridOnly } from '../../makers/land/planet-sites/site-place';
import { root } from '../../kinds/land/planet/land/page/first';
import type { GroundDelivery } from './ground';
import { workCancelled } from '../../engine/run/jobs/queue';
import type { Setbacks } from '../../engine/run/jobs/setbacks';
import type { GroundSamples } from '../../engine/render/matter/gives';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { nodeFields, soilRows } from '../../engine/render/matter/surface/soil';
import { refineGrid } from '../../engine/run/level/refine';
import { FADE } from '../../kinds/land/planet/land/page/table';
import { SIDE } from '../../kinds/land/planet/land/ground/under';
import type { GroundView } from '../../kinds/land/planet/land/ground/ask';

// source: OURS, half a pixel, which no eye sees move
const STILL_PX = .5;
// source: FADE at 60 frames a second
const MOST_STEPS = Math.round(60 * FADE);

type GroundReason = 'pressed' | 'screen' | 'chosen';
type Grid = GroundSamples & { pointsM: Vec3[] };

export class GroundTerms {
  private readonly changes = new Map<number, { from: Grid; to: Grid; startS: number; taken: number }>();
  preview?: PageJob['preview'];
  preparing?: GroundReason;
  private formed = false;
  get told() { return this.preview && (this.preview.air ? 'climate' as const : 'form' as const); }
  solving?: 'coarse' | 'solved';
  moves = 0;

  prepare(maker: PageMaker<GroundDelivery['page']>, land: GroundDelivery['land'], radiusM: number, radiusPx: number,
    setbacks: Setbacks, wake: (pages?: GroundDelivery[]) => void, reason: GroundReason) {
    if (siteGridOnly(land) ? this.formed || !maker.first : !land.planet || land.planet.giant || held(land.planet, radiusM)) {
      this.preview = undefined;
      return true;
    }
    const { first } = maker;
    if (!first) return false;
    if (this.preview) return true;
    const promote = this.preparing === 'chosen' && reason !== 'chosen';
    if (this.preparing && !promote || setbacks.waits('form')) return false;
    this.preparing = reason;
    const surface = { land, radiusM };
    const make = async () => {
      const { map, coarse, pages } = await first(surface, reason, () => radiusPx);
      if (this.preparing !== reason || this.formed || land.planet && held(land.planet, radiusM)) return;
      this.formed = true;
      this.preview = map;
      const after = reason === 'pressed' ? 'screen' : reason;
      if (map && !map.air) this.clothe(maker, surface, after, radiusPx, setbacks, wake);
      if (coarse && maker.solve) {
        this.solving = 'coarse';
        this.solve(maker, surface, after, radiusPx, setbacks, wake);
      }
      wake(pages.map((page, face) => ({ ...surface, name: root(face), page })));
    };
    heard(make().then(() => {
      if (this.preparing !== reason) return;
      this.preparing = undefined;
      setbacks.over('form');
    }, why => {
      if (this.preparing !== reason) return;
      this.preparing = undefined;
      if (why !== workCancelled) setbacks.add('form', String(why), wake);
    }), 'Making the first ground');
    return false;
  }

  private clothe(maker: PageMaker<GroundDelivery['page']>, surface: { land: GroundDelivery['land']; radiusM: number }, reason: GroundReason, radiusPx: number,
    setbacks: Setbacks, wake: () => void) {
    const told = this.preview;
    if (!maker.climate || !told) return;
    heard(maker.climate(surface, told, reason, () => radiusPx).then(map => {
      setbacks.over('climate');
      if (!map || !this.preview) return;
      this.preview = map;
      wake();
    }, why => {
      if (why === workCancelled) return;
      setbacks.add('climate', String(why), () => { this.clothe(maker, surface, reason, radiusPx, setbacks, wake); });
    }), 'The climate for the first ground');
  }

  private solve(maker: PageMaker<GroundDelivery['page']>, surface: { land: GroundDelivery['land']; radiusM: number }, reason: GroundReason, radiusPx: number,
    setbacks: Setbacks, wake: () => void) {
    heard(maker.solve!(surface, reason, () => radiusPx).then(() => {
      this.solving = 'solved';
      setbacks.over('solve');
      wake();
    }, why => {
      if (why === workCancelled) return;
      setbacks.add('solve', String(why), () => { this.solve(maker, surface, reason, radiusPx, setbacks, wake); });
    }), 'Solving a place');
  }

  largestPx = 0;

  begin(slot: number, from: Grid | undefined, to: Grid, view: GroundView, nowS: number): boolean {
    this.changes.delete(slot);
    if (!from) return false;
    let pixels = 0;
    for (const [i, point] of from.pointsM.entries()) {
      const awayM = Math.max(Number.EPSILON, Math.hypot(...point.map((x, k) => x - 1000 * view.eye[k]!)));
      const movedM = Math.hypot(...point.map((x, k) => x - to.pointsM[i]![k]!));
      pixels = Math.max(pixels, movedM * view.focalPx / awayM);
    }
    if (pixels > 1) {
      this.moves++;
      this.largestPx = Math.max(this.largestPx, pixels);
    }
    if (pixels <= STILL_PX) return false;
    this.changes.set(slot, { from, to, startS: nowS, taken: -1 });
    return true;
  }

  changing(slot: number) { return this.changes.has(slot); }
  get moving() { return this.changes.size; }

  advance(nowS: number, apply: (slot: number, grid: Grid) => void) {
    for (const [slot, change] of this.changes) {
      const { from, to, startS } = change, step = Math.floor(MOST_STEPS * Math.max(0, (nowS - startS) / FADE));
      if (step >= MOST_STEPS) {
        this.changes.delete(slot);
        apply(slot, to);
        continue;
      }
      if (step === change.taken) continue;
      change.taken = step;
      const { pointsM, fields, shares } = refineGrid(from, to, SIDE, to.tile, step / MOST_STEPS, nodeFields, true);
      const grid = { ...to, pointsM, shares };
      apply(slot, { ...grid, rows: soilRows(grid, fields) });
    }
  }
}

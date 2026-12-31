import { held } from '../../makers/land/planet-sites/living/ground/relief';
import type { PageJob } from '../../kinds/land/planet/land/page/work';
import { heard } from '../../core/workers/spawn';
import type { PageMaker } from '../../kinds/land/planet/land/page/maker';
import { siteGridOnly } from '../../makers/land/planet-sites/site-place';
import { root } from '../../kinds/land/planet/land/page/first';
import type { GroundDelivery } from './ground';
import type { Setbacks } from '../../engine/run/jobs/setbacks';
import type { GroundSamples } from '../../engine/render/matter/gives';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { nodeFields, soilRows } from '../../engine/render/matter/surface/soil';
import { mixRelief, reliefApartM } from '../../engine/render/ground/relief';
import { refineGrid } from '../../engine/run/level/refine';
import { FADE } from '../../kinds/land/planet/land/page/table';
import { SIDE } from '../../kinds/land/planet/land/ground/under';
import type { GroundView } from '../../kinds/land/planet/land/ground/ask';

// source: OURS, half a pixel, which no eye sees move
const STILL_PX = .5, SAME_PX = .05;
// source: FADE at 60 frames a second
const MOST_STEPS = Math.round(60 * FADE);

type Grid = GroundSamples & { pointsM: Vec3[] };

export class GroundTerms {
  private readonly changes = new Map<number, { from: Grid; to: Grid; startS: number; steps: number; taken: number; flat: boolean }>();
  preview?: PageJob['preview'];
  preparing?: 'screen' | 'chosen';
  private formed = false;
  /** What the pages of a place whose law takes long to solve are asked in: its coarse form until the whole is there. */
  solving?: 'coarse' | 'solved';
  moves = 0;

  prepare(maker: PageMaker<GroundDelivery['page']>, land: GroundDelivery['land'], radiusM: number, radiusPx: number,
    setbacks: Setbacks, wake: (pages?: GroundDelivery[]) => void, reason: 'screen' | 'chosen') {
    if (siteGridOnly(land) ? this.formed || !maker.first : !land.planet || land.planet.giant || held(land.planet, radiusM)) {
      this.preview = undefined;
      return true;
    }
    const { first, season } = maker;
    if (!first || !season && land.planet) return false;
    const promote = this.preparing === 'chosen' && reason === 'screen' && !this.preview;
    if (this.preparing && !promote || setbacks.waits('form')) return !!this.preview;
    if (this.preview && 'warmth' in this.preview) return true;
    this.preparing = reason;
    const surface = { land, radiusM };
    const make = async () => {
      if (!this.preview) {
        const { map, coarse, pages } = await first(surface, reason, () => radiusPx);
        if (this.preparing !== reason || land.planet && held(land.planet, radiusM)) return;
        this.formed = true;
        this.preview = map;
        if (coarse && maker.solve) {
          this.solving = 'coarse';
          this.solve(maker, surface, reason, radiusPx, setbacks, wake);
        }
        wake(pages.map((page, face) => ({ ...surface, name: root(face), page })));
      }
      const form = this.preview;
      if (form && 'h' in form && season) {
        const climate = await season({ ...surface, form }, reason, () => radiusPx);
        if (this.preview === form) { this.preview = climate; wake(); }
      }
    };
    heard(make().then(() => {
      if (this.preparing !== reason) return;
      this.preparing = undefined;
      setbacks.over('form');
    }, why => {
      if (this.preparing !== reason) return;
      this.preparing = undefined;
      setbacks.add('form', String(why), wake);
    }), 'Making the first ground');
    return !!this.preview;
  }

  private solve(maker: PageMaker<GroundDelivery['page']>, surface: { land: GroundDelivery['land']; radiusM: number }, reason: 'screen' | 'chosen', radiusPx: number,
    setbacks: Setbacks, wake: () => void) {
    heard(maker.solve!(surface, reason, () => radiusPx).then(() => {
      this.solving = 'solved';
      setbacks.over('solve');
      wake();
    }, why => {
      setbacks.add('solve', String(why), () => { this.solve(maker, surface, reason, radiusPx, setbacks, wake); });
    }), 'Solving a place');
  }

  largestPx = 0;

  /** Passes a page over from what it shows to what has come for it, and says whether that takes more than one step. */
  begin(slot: number, from: Grid | undefined, to: Grid, view: GroundView, nowS: number): boolean {
    this.changes.delete(slot);
    if (!from) return false;
    let pixels = 0, nearestM = Infinity;
    for (const [i, point] of from.pointsM.entries()) {
      const awayM = Math.max(Number.EPSILON, Math.hypot(...point.map((x, k) => x - 1000 * view.eye[k]!)));
      const movedM = Math.hypot(...point.map((x, k) => x - to.pointsM[i]![k]!));
      pixels = Math.max(pixels, movedM * view.focalPx / awayM);
      nearestM = Math.min(nearestM, awayM);
    }
    const flat = pixels <= STILL_PX, detailPx = from.relief && to.relief ? reliefApartM(from.relief, to.relief) * view.focalPx / nearestM : 0;
    pixels = Math.max(pixels, detailPx);
    if (pixels > 1) {
      this.moves++;
      this.largestPx = Math.max(this.largestPx, pixels);
    }
    // source: OURS, a sheet that moves the ground by n pixels takes n steps, so that none moves it by more than one, and no more than FADE has frames
    const steps = from.relief && to.relief && flat ? Math.min(MOST_STEPS, Math.max(1, Math.ceil(detailPx))) : MOST_STEPS;
    // pages of several levels may come at once, each a little off from the last, so only one that is not off at all is done at once
    if (flat && detailPx < SAME_PX && from.relief && to.relief) return false;
    this.changes.set(slot, { from, to, startS: nowS, steps, taken: -1, flat });
    return true;
  }

  changing(slot: number) { return this.changes.has(slot); }
  get moving() { return this.changes.size; }

  advance(nowS: number, apply: (slot: number, grid: Grid) => void) {
    for (const [slot, change] of this.changes) {
      const { from, to, startS, steps, flat } = change, step = Math.floor(steps * Math.max(0, (nowS - startS) / FADE));
      if (step >= steps) {
        this.changes.delete(slot);
        apply(slot, to);
        continue;
      }
      if (step === change.taken) continue;
      change.taken = step;
      const share = step / steps, relief = from.relief && to.relief ? mixRelief(from.relief, to.relief, share) : to.relief;
      if (flat && from.relief) {
        apply(slot, { ...to, relief, rows: to.rows!.slice() });
        continue;
      }
      const { pointsM, fields, shares } = refineGrid(from, to, SIDE, to.tile, share, nodeFields, true);
      const grid = { ...to, pointsM, shares, relief, ...to.relief && !from.relief && { detailShare: share } };
      apply(slot, { ...grid, rows: soilRows(grid, fields) });
    }
  }
}

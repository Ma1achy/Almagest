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
import { refineGrid } from '../../engine/run/level/refine';
import { FADE, type PageName } from '../../kinds/land/planet/land/page/table';
import { SIDE } from '../../kinds/land/planet/land/ground/under';
import type { GroundView } from '../../kinds/land/planet/land/ground/ask';

type Grid = GroundSamples & { pointsM: Vec3[] };

export class GroundTerms {
  private readonly details: { name: PageName; spanPx: number }[] = [];
  private readonly changes = new Map<number, { from: Grid; to: Grid; startS: number }>();
  preview?: PageJob['preview'];
  preparing?: 'screen' | 'chosen';
  private formed = false;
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
        const { map, pages } = await first(surface, reason, () => radiusPx);
        if (this.preparing !== reason || land.planet && held(land.planet, radiusM)) return;
        this.formed = true;
        this.preview = map;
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

  visible(name: PageName, areasPx: Float64Array) {
    // the page whose detail changes the most pixels comes first
    const spanPx = Math.sqrt(areasPx.reduce((all, px) => all + px, 0));
    if (spanPx > 1) this.details.push({ name, spanPx });
  }

  requestDetail(room: number, ask: (name: PageName, spanPx: number) => void) {
    this.details.sort((a, b) => b.spanPx - a.spanPx);
    for (const { name, spanPx } of this.details) {
      if (room-- <= 0) break;
      ask(name, spanPx);
    }
    const due = this.details.length;
    this.details.length = 0;
    return due;
  }

  largestPx = 0;

  begin(slot: number, from: Grid | undefined, to: Grid, view: GroundView, nowS: number) {
    this.changes.delete(slot);
    if (!from) return;
    let pixels = 0;
    for (const [i, point] of from.pointsM.entries()) {
      const awayM = Math.hypot(...point.map((x, k) => x - 1000 * view.eye[k]!));
      const movedM = Math.hypot(...point.map((x, k) => x - to.pointsM[i]![k]!));
      pixels = Math.max(pixels, movedM * view.focalPx / Math.max(awayM, Number.EPSILON));
    }
    if (pixels > 1) {
      this.moves++;
      this.largestPx = Math.max(this.largestPx, pixels);
    }
    this.changes.set(slot, { from, to, startS: nowS });
  }

  changing(slot: number) { return this.changes.has(slot); }
  get moving() { return this.changes.size; }

  advance(nowS: number, apply: (slot: number, grid: Grid) => void) {
    this.details.length = 0;
    for (const [slot, { from, to, startS }] of this.changes) {
      const share = Math.max(0, (nowS - startS) / FADE);
      if (share >= 1) {
        this.changes.delete(slot);
        apply(slot, to);
      } else {
        const { pointsM, fields, shares } = refineGrid(from, to, SIDE, to.tile, share, nodeFields, true);
        const grid = { ...to, pointsM, shares, ...to.relief && !from.relief && { detailShare: share } };
        apply(slot, { ...grid, rows: soilRows(grid, fields) });
      }
    }
  }
}

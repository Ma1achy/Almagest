import { globeOf, held, heldGlobes, keyOf, mapNote, type MapNote } from '../kinds/planet/living/ground/relief';
import type { Planet } from '../kinds/planet/living/record';
import type { Page } from '../kinds/planet/land/page/pack';
import type { PageMaker } from '../kinds/planet/land/page/maker';
import type { Patch } from '../kinds/planet/land/ground/patch';
import type { Land } from '../kinds/planet/land/ground/relief';
import type { GroundBody } from '../engine/level-system';
import type { Cell, WorldLevel } from '../engine/world-level';
import type { Frame, Vec3 } from '../core/camera/frames';
import { cameraFocalPx } from '../core/camera/state';
import type { EyeThen } from '../engine/choice';
import { FramesNow } from '../engine/things/items';
import { work } from '../engine/jobs/index';
import { Setbacks } from '../engine/jobs/setbacks';
import type { GroundView } from '../kinds/planet/land/ground/ask';
import { FlatGround, type GroundDelivery, type GroundPatch, type PatchView } from './bare/ground';

interface PatchCell extends Cell { patch: GroundPatch; frame: Frame; ground: FlatGround; view: GroundView }

// source: tools/perf/filling.test.ts: a horizon of 2,000 patches takes six makers a second; what is made for later has left the table again
const GROUND_S = 5;

const gasLand = (planet: Planet): Land => ({ seed: planet.seed, gravity: planet.gravity, oldestGyr: Math.min(3.9, planet.age), planet });

export class FlatBodies {
  private readonly grounds = new Map<string, FlatGround>();
  private readonly keep = new Map<string, Frame>();
  private readonly loadingGlobes = new Set<string>();
  private readonly setbacks = new Setbacks();
  private ahead: readonly EyeThen[] = [];
  private readonly views = new Map<string, GroundView[]>();
  /** Drawn, and wanted but not made yet. */ patches = 0; late = 0;
  /** Pages drawn, by level. */ levels: Record<number, number> = {};
  constructor(private readonly wake: (pages?: GroundDelivery[], map?: MapNote) => void,
    private readonly maker: () => PageMaker<Page | Patch>) {}

  get faults() { return [...[...this.grounds.values()].flatMap(ground => ground.faults), ...this.setbacks.told.map(text => 'globe ' + text)]; }

  get maps() { return heldGlobes(); }
  get waiting() { return this.loadingGlobes.size; }

  private ensureGlobe(planet: Planet, radiusM: number): boolean {
    if (planet.giant || held(planet, radiusM)) return true;
    if (typeof Worker === 'undefined') {
      globeOf(planet, radiusM);
      const map = mapNote({ planet }, radiusM);
      if (map) this.wake(undefined, map);
      return true;
    }
    const k = keyOf(planet, radiusM);
    if (!this.loadingGlobes.has(k) && !this.setbacks.waits(k)) {
      this.loadingGlobes.add(k);
      void import('../kinds/planet/requests').then(({ climateOf }) => climateOf(work(), planet, radiusM, 'screen')).then(() => {
        this.loadingGlobes.delete(k);
        this.setbacks.over(k);
        this.wake(undefined, mapNote({ planet }, radiusM) ?? undefined);
      }, (why: unknown) => {
        this.loadingGlobes.delete(k);
        setTimeout(() => this.wake(), this.setbacks.add(k, String(why)));
      });
    }
    return false;
  }

  /** `patches`: takes the drawn patches in place of the scene, for whoever colours them by what they hold. */
  level(patches?: PatchView, depthBar?: number): WorldLevel<PatchCell, GroundBody> {
    return {
      steady: true,
      here: ({ sphere: { radiusM, land: solidLand, planet }, own, view, address }) => {
        const land = solidLand ?? (planet?.giant ? gasLand(planet) : undefined);
        if (!land || !own || !view) return [];
        const depth = land.planet?.giant ? depthBar : undefined;
        const key = JSON.stringify([own.id, radiusM, land, depth]);
        this.keep.set(key, own);
        let ground = this.grounds.get(key);
        if (!ground) {
          if (land.planet && !this.ensureGlobe(land.planet, radiusM)) return [];
          ground = new FlatGround(land, radiusM, this.wake, this.maker(), depth);
          this.grounds.set(key, ground);
        }
        return ground.select(view).map(patch => {
          const { face, level, i, j } = patch.name;
          return { patch, ground, frame: own, view, address: [address, face, level, i, j].join('/') };
        });
      },
      size: ({ patch }) => patch,
      children: () => [],
      flat: ({ ground, patch, frame, view, address }, _, out, _radiusPx, errorPx) => {
        ground.flat(out, out.space(frame), patch, errorPx, view, patches);
        if (patch.slot >= 0) {
          this.patches++;
          this.levels[patch.name.level] = (this.levels[patch.name.level] ?? 0) + 1;
          return;
        }
        this.late++;
        return [address];
      },
    };
  }

  begin(ahead: readonly EyeThen[] = []) {
    this.keep.clear();
    this.patches = this.late = 0;
    this.levels = {};
    if (ahead !== this.ahead) { this.ahead = ahead; this.views.clear(); }
  }

  /** The ground of a frame as the eyes ahead see it; the same list while they are the same. */
  private foreseen(key: string, frame: Frame) {
    let views = this.views.get(key);
    if (!views) this.views.set(key, views = this.ahead.flatMap(({ inS, camera, frames, bodies }) => {
      const seen = inS <= GROUND_S && bodies && new FramesNow(camera, frames, bodies.time).in(frame.id);
      return seen ? [{ eye: seen.eye.map(x => x / 1000) as Vec3, axes: seen.axes as [Vec3, Vec3, Vec3], widthPx: camera.width, heightPx: camera.height, focalPx: cameraFocalPx(camera) }] : [];
    }));
    return views;
  }

  end() {
    for (const [key, ground] of this.grounds) {
      const frame = this.keep.get(key);
      if (frame) { ground.end(this.foreseen(key, frame)); continue; }
      ground.close();
      this.grounds.delete(key);
    }
  }
}

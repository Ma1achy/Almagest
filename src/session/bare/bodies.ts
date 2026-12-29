import { globeOf, held, heldGlobes, keyOf, mapNote, type MapNote } from '../../kinds/planet/living/relief';
import type { Planet } from '../../kinds/planet/living/record';
import { climateOf } from '../../kinds/planet/requests';
import type { Page } from '../../kinds/planet/land/pack';
import type { PageMaker } from '../../kinds/planet/land/page-maker';
import type { Patch } from '../../kinds/planet/land/patch';
import type { Land } from '../../kinds/planet/land/relief';
import type { GroundBody } from '../../engine/level-system';
import type { Cell, WorldLevel } from '../../engine/world-level';
import { work } from '../../engine/work';
import type { Frame } from '../../core/frames';
import type { GroundView } from '../../kinds/planet/land/ask';
import { FlatGround, type GroundDelivery, type GroundPatch, type PatchView } from './ground';

interface PatchCell extends Cell { patch: GroundPatch; frame: Frame; ground: FlatGround; view: GroundView }

const gasLand = (planet: Planet): Land => ({ seed: planet.seed, gravity: planet.gravity, oldestGyr: Math.min(3.9, planet.age), planet });

/** The grounds and atmospheric shells of the worlds in the picture, each kept while its world is wide enough to show it. */
export class FlatBodies {
  private readonly grounds = new Map<string, FlatGround>();
  private readonly keep = new Set<string>();
  private readonly loadingGlobes = new Set<string>();
  patches = 0;
  late = 0;
  constructor(private readonly wake: (page?: GroundDelivery, map?: MapNote) => void,
    private readonly maker: () => PageMaker<Page | Patch>) {}

  get maps() { return heldGlobes(); }

  private ensureGlobe(planet: Planet, radiusM: number): boolean {
    if (planet.giant || held(planet, radiusM)) return true;
    if (typeof Worker === 'undefined') {
      globeOf(planet, radiusM);
      const map = mapNote({ planet }, radiusM);
      if (map) this.wake(undefined, map);
      return true;
    }
    const k = keyOf(planet, radiusM);
    if (!this.loadingGlobes.has(k)) {
      this.loadingGlobes.add(k);
      void climateOf(work(), planet, radiusM, 'screen').then(() => {
        this.loadingGlobes.delete(k);
        this.wake(undefined, mapNote({ planet }, radiusM) ?? undefined);
      }, () => {
        this.loadingGlobes.delete(k);
        this.wake();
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
        this.keep.add(key);
        let ground = this.grounds.get(key);
        if (!ground) {
          if (land.planet && !this.ensureGlobe(land.planet, radiusM)) return [];
          ground = new FlatGround(land, radiusM, this.wake, this.maker(), depth);
          this.grounds.set(key, ground);
        }
        if (ground.error) throw Error(ground.error);
        return ground.select(view).map(patch => {
          const { face, level, i, j } = patch.name;
          return { patch, ground, frame: own, view, address: [address, face, level, i, j].join('/') };
        });
      },
      size: ({ patch }) => patch,
      children: () => [],
      flat: ({ ground, patch, frame, view, address }, _, out, _radiusPx, errorPx) => {
        ground.flat(out, out.space(frame), patch, errorPx, view, patches);
        if (patch.slot >= 0) { this.patches++; return; }
        this.late++;
        return [address];
      },
    };
  }

  begin() { this.keep.clear(); this.patches = this.late = 0; }
  end() {
    for (const [key, ground] of this.grounds) if (!this.keep.has(key)) {
      ground.close();
      this.grounds.delete(key);
    }
  }
}

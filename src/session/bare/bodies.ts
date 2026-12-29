import { globeOf, heldGlobes, mapNote, type MapNote } from '../../kinds/planet/living/relief';
import type { Page } from '../../kinds/planet/land/pack';
import type { PageMaker } from '../../kinds/planet/land/page-maker';
import type { Patch } from '../../kinds/planet/land/patch';
import type { GroundBody } from '../../engine/level-system';
import type { Cell, WorldLevel } from '../../engine/world-level';
import type { Frame } from '../../core/frames';
import type { GroundView } from '../../kinds/planet/land/ask';
import { FlatGround, type GroundDelivery, type GroundPatch, type PatchView } from './ground';

interface PatchCell extends Cell { patch: GroundPatch; frame: Frame; ground: FlatGround; view: GroundView }

/** The grounds of the worlds in the picture, each kept while its world is wide enough to show it. */
export class FlatBodies {
  private readonly grounds = new Map<string, FlatGround>();
  private readonly keep = new Set<string>();
  /** Drawn, and wanted but not made yet. */ patches = 0; late = 0;
  /** Pages drawn, by level. */ levels: Record<number, number> = {};
  constructor(private readonly wake: (page?: GroundDelivery, map?: MapNote) => void,
    private readonly maker: () => PageMaker<Page | Patch>) {}

  get maps() { return heldGlobes(); }

  /** `patches`: takes the drawn patches in place of the scene, for whoever colours them by what they hold. */
  level(patches?: PatchView): WorldLevel<PatchCell, GroundBody> {
    return {
      steady: true,
      here: ({ sphere: { radiusM, land }, own, view, address }) => {
        if (!land || !own || !view) return [];
        const key = JSON.stringify([own.id, radiusM, land]);
        this.keep.add(key);
        let ground = this.grounds.get(key);
        if (!ground) {
          if (land.planet) {
            globeOf(land.planet, radiusM);
            const map = mapNote(land, radiusM);
            if (map) this.wake(undefined, map);
          }
          ground = new FlatGround(land, radiusM, this.wake, this.maker());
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

  begin() { this.keep.clear(); this.patches = this.late = 0; this.levels = {}; }
  end() {
    for (const [key, ground] of this.grounds) if (!this.keep.has(key)) {
      ground.close();
      this.grounds.delete(key);
    }
  }
}

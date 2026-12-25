/** The ground and water of the old alien places, point by point, for the pages of the ground: the old makers' own heights and colours (`Land` of wild-worlds/land.ts, `ground` of living-ground/place.ts). */
import type { V3 } from './old/living-ground/kit.ts';
import { PLACES, salinaPools } from './old/wild-worlds/places.ts';
import { type Wild, wild } from './old/wild-worlds/record.ts';
import type { Land } from './old/wild-worlds/land.ts';
import type { Bare } from './old/living-ground/place.ts';
import { ALIENS, type AlienId, alienScene, isWild, sameWorld } from './places';
import { earthTone, rockColour } from './rock';

/** As far as the land of a place is its maker's own, m. */
const REACH = { limn: 26000, tethra: 26000, dyad: 30000, halyard: 30000, mere: 20000, salina: 22000, ebb: 26000, nox: 20000, aloft: 1000, sel: 1500, vesper: 1200, lyre: 1200, rove: 3000, pane: 3000, keel: 1200, umbra: 1500 };
export const ALIEN_REACH = Object.fromEntries(ALIENS.map(id => [id, REACH[sameWorld(id)]])) as Record<AlienId, number>;
export interface AlienGround {
  /** Height, m, for samples `fp` m wide: the bed, where there is water. */ bed(x: number, y: number, fp: number): number;
  /** Level of the water there, m; null: dry. */ water(x: number, y: number, fp: number): number | null;
  colour(x: number, y: number, z: number, gx: number, gy: number, fp: number): V3;
  readonly view: { eye: V3; look: V3; fov: number };
}
class WildGround implements AlienGround {
  private readonly land: Land; private readonly w: Wild; private readonly level: number | null; private readonly id: AlienId;
  constructor(id: AlienId) { this.id = id; const P = PLACES[id]!, w = wild(P.world, { imaginedLife: true, imaginedLand: true }); this.w = w; this.land = P.ground(w, {}); this.level = ['limn', 'tethra', 'mere', 'ebb'].includes(id) ? 0 : null; }
  bed(x: number, y: number, fp: number): number { return this.land.h(x, y, fp); }
  water(x: number, y: number, fp: number): number | null {
    if (this.id === 'salina') { const p = Math.hypot(x, y - 90) < 200 ? salinaPools(this.w, x, y, fp) : null; return p && p.water > p.z ? p.water : null; }
    return this.level;
  }
  colour(x: number, y: number, z: number, gx: number, gy: number, fp: number): V3 {
    const L = this.land, slope = Math.hypot(gx, gy);
    if (L.stone && L.rock?.(x, y, z, slope)) return rockColour(L.stone, x, y, z, 1 / Math.sqrt(1 + slope * slope), fp);
    const c = L.tone(x, y, z, slope, fp), e = earthTone(x, y, z, fp), t = L.tint ?? [1.18, 1, 0.84];
    return [0, 1, 2].map(i => c[i]! * (1 + (t[i]! - 1) * e.two) * e.tone) as V3;
  }
  get view() { return viewOf(this.id); }
}
/** Of alien-lands: what the scene was told of its bare ground. */
class BareGround implements AlienGround {
  private readonly bare?: Bare; private readonly level: number | null; private readonly id: AlienId;
  constructor(id: AlienId) { this.id = id; const { scene } = alienScene({ id }); this.bare = scene.bare; this.level = scene.waters[0]?.z ?? null; }
  /** Two places have their ground among their things, a gorge and a sheet of glass: what lies under it is out of sight. */
  bed(x: number, y: number, fp: number): number { return !this.bare ? -14 : this.bare.site.at(x, y).z + (this.bare.relief && fp < 1 ? this.bare.relief(x, y) : 0); }
  water(): number | null { return this.level; }
  colour(x: number, y: number, _z: number, _gx: number, _gy: number, fp: number): V3 { if (!this.bare) return [0.30, 0.20, 0.13]; const e = earthTone(x, y, 0, fp); return this.bare.colour(x, y, this.bare.site.at(x, y), fp).map(v => v * (0.5 + 0.5 * e.tone)) as V3; }
  get view() { return viewOf(this.id); }
}
function viewOf(id: AlienId) { const { view } = alienScene({ id }); return { eye: view.eye, look: view.look, fov: view.fov }; }
const made = new Map<AlienId, AlienGround>();
export function alienGround(id: AlienId): AlienGround { let g = made.get(id); if (!g) made.set(id, g = isWild(id) ? new WildGround(id) : new BareGround(id)); return g; }

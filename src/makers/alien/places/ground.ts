/** The ground and water of the old alien places, point by point, for the pages of the ground: the old makers' own heights and colours (`Land` of makers/alien/wild-worlds/land.ts, `ground` of living-ground/place.ts). */
import type { V3 } from '../living-ground/kit.ts';
import { PLACES, salinaPools } from '../wild-worlds/places.ts';
import { wild } from '../wild-worlds/record.ts';
import type { Land } from '../wild-worlds/land.ts';
import type { Bare } from '../living-ground/place.ts';
import { FLOOD_M, type AlienId, type LifeId, type StudioId, bareOf, isFolk, isLife, isStudio, lifeLand, isWild, oldView, sameWorld, stageOf, studioLand, homeWorld } from './index';
import { HOMES } from './homes';
import { isCousin } from './cousins';
import { type OtherId, isOther, otherLevel } from '../life/others';
import { type IsleId, isIsle, isleHigh, isleOf } from '../../alien-seas/isles';
import { type SeaId, isSea, seaOf } from '../../alien-seas/places';
import { seaHigh, seaTone } from '../../alien-seas/rock';
import { tableHigh, tableTone } from '../sky/isles';
import { type AboveId, isAbove } from '../sky/above';
import { alienGlobe } from './globe';
import { type DarkId, isDark, rockHigh, rockPlaceOf, rockTone } from '../rock-world/index';
import { drawNoise, earthTone, rockColour } from '../rock-world/surface';
import type { World } from '../other-life/matter.ts';
import { readPlace } from '../studio-life/place.ts';

/** As far as the land of a place is its maker's own, m. */
const REACH: Record<ReturnType<typeof sameWorld>, number> = { limn: 26000, tethra: 26000, dyad: 30000, halyard: 30000, mere: 20000, salina: 22000, ebb: 26000, flood: 26000, nox: 20000, aloft: 1000, sel: 1500, vesper: 1200, lyre: 1200, rove: 3000, pane: 3000, keel: 1200, umbra: 1500, floor: 285, fungus: 225, patch: 24, belt: 17000, table: 6900, simmer: 26000, basin: 400, stillsea: 400 };
export const alienReach = (id: AlienId): number => isAbove(id) ? 20 : isDark(id) ? 1500 : isIsle(id) ? 3000 : isSea(id) ? 600 : isCousin(id) ? 5200 : isOther(id) ? 9000 : isLife(id) ? 17000 : isFolk(id) ? 880 : isStudio(id) ? Math.min(26000, stageOf(id).cam.far ?? 26000) : REACH[sameWorld(id)];
export interface AlienGround {
  /** Height, m, for samples `fp` m wide: the bed, where there is water. */ bed(x: number, y: number, fp: number): number;
  /** Level of the water there, m; null: dry. */ water(x: number, y: number, fp: number): number | null;
  colour(x: number, y: number, z: number, gx: number, gy: number, fp: number): V3;
  readonly view: { eye: V3; look: V3; fov: number };
}
type Pools = (x: number, y: number, fp: number) => { z: number; water: number } | null;
class LandGround implements AlienGround {
  constructor(private readonly id: AlienId, private readonly land: Land, private readonly level: number | null, private readonly pools?: Pools) {}
  static wild(id: AlienId): LandGround { const P = PLACES[id]!, w = wild(P.world, { imaginedLife: true, imaginedLand: true }); return new LandGround(id, P.ground(w, {}), id === 'flood' ? FLOOD_M : ['limn', 'tethra', 'mere', 'ebb'].includes(id) ? 0 : null, id === 'salina' ? (x, y, fp) => Math.hypot(x, y - 90) < 200 ? salinaPools(w, x, y, fp) : null : undefined); }
  static studio(id: StudioId): LandGround { const { land, pools } = studioLand(id), s = stageOf(id); return new LandGround(id, land!, s.water?.z ?? null, pools); }
  bed(x: number, y: number, fp: number): number { const p = this.pools?.(x, y, fp); return p && p.water > p.z ? p.z : this.land.h(x, y, fp); }
  water(x: number, y: number, fp: number): number | null {
    const p = this.pools?.(x, y, fp); if (p && p.water > p.z) return p.water;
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
  constructor(id: Exclude<AlienId, StudioId | LifeId | OtherId | DarkId | IsleId | SeaId>) { this.id = id; const { bare, level } = bareOf(id); this.bare = bare; this.level = level; }
  /** Two places have their ground among their things, a gorge and a sheet of glass: what lies under it is out of sight. */
  bed(x: number, y: number, fp: number): number { return !this.bare ? -14 : this.bare.site.at(x, y).z + (this.bare.relief && fp < 1 ? this.bare.relief(x, y) : 0) + (this.bare.lift?.(x, y, this.bare.site.at(x, y), fp) ?? 0); }
  water(): number | null { return this.level; }
  colour(x: number, y: number, _z: number, _gx: number, _gy: number, fp: number): V3 { if (!this.bare) return [0.30, 0.20, 0.13]; const e = earthTone(x, y, 0, fp); return this.bare.colour(x, y, this.bare.site.at(x, y), fp).map(v => v * (0.5 + 0.5 * e.tone)) as V3; }
  get view() { return viewOf(this.id); }
}
/** Of studio-life: a dull substance of two colours in patches (other-life/draw main.rs `dress`), toned by its fields; the first sheet laid is the ground, the second the liquid. */
class LifeGround implements AlienGround {
  private readonly w: World; private readonly level: number | null;
  constructor(private readonly id: LifeId | OtherId) { this.w = lifeLand(id); this.level = isOther(id) ? otherLevel(id, this.w) : this.w.lays.length > 1 ? readPlace(id as LifeId).liquid!.z : null; }
  bed(x: number, y: number): number { return this.w.lays[0]!.h(x, y); }
  water(): number | null { return this.level; }
  colour(x: number, y: number, z: number, _gx: number, _gy: number, fp: number): V3 {
    const { mat, tone } = this.w.lays[0]!, m = this.w.mat[mat(x, y, z)]!, patch = Math.max(m.nv!, 1e-3), sharp = Math.max(m.moss!, 0.05), t = tone?.(x, y) ?? [1, 1, 1];
    const sum = (k: number, n: number) => { let s = 0, a = 0.5, f = k; for (let i = 0; i < n; i++) { s += a * drawNoise(x * f, y * f, z * f + 3.7 * i) * Math.max(0, Math.min(1, 1.5 - fp * f)); a *= 0.5; f *= 2.03; } return s; }, h = 0.5 / sharp, q = Math.max(0, Math.min(1, (1.5 * sum(1 / patch, 5) + m.lichen! - 0.5 + h) / (2 * h))), w = q * q * (3 - 2 * q), v = 1 + 0.22 * sum(3.1 / patch, 4);
    return [0, 1, 2].map(i => Math.min(0.92, (m.refl[i]! * (1 - w) + m.tran![i]! * w) * t[i]! * v)) as V3;
  }
  get view() { return viewOf(this.id); }
}
/** Of the dark world: what lies round the ground its maker laid (kinds/rock-place), and a little under it. */
class DarkGround implements AlienGround {
  constructor(private readonly id: DarkId) {}
  bed(x: number, y: number, fp: number): number { return rockHigh(rockPlaceOf(this.id), x, y, fp) - 0.15; }
  water(): number | null { return null; }
  colour(x: number, y: number, z: number, gx: number, gy: number, fp: number): V3 { return [...rockTone(rockPlaceOf(this.id), x, y, z, gx, gy, fp)] as V3; }
  get view() { return viewOf(this.id); }
}
/** Of the floating islands: their tops, a little under what their maker laid (kinds/sea-isle), in a deep sea. Where the eye is under water it sees that they float: there is no ground under them then, only the deep. */
class IsleGround implements AlienGround {
  private readonly under: boolean;
  constructor(private readonly id: IsleId) { this.under = this.view.eye[2] < -1; }
  bed(x: number, y: number): number { return this.under ? -260 : isleHigh(isleOf(this.id), x, y); }
  water(): number { return 0; }
  colour(_x: number, _y: number, z: number): V3 { return z > 0.8 ? [0.2, 0.17, 0.13] : [0.52, 0.47, 0.39]; }
  get view() { return viewOf(this.id); }
}
/** Under the middle of a picture from high above: the globe itself, for the few metres that count as the place. */
class AboveGround implements AlienGround {
  private readonly mid: number;
  constructor(private readonly id: AboveId) { this.mid = alienGlobe(id)!([0, 0, 1], 1e-6).h; }
  private at(x: number, y: number, fp: number) { const R = HOMES[homeWorld(this.id)]!.radius; return alienGlobe(this.id)!([x / R, y / R, 1], fp / R); }
  bed(x: number, y: number, fp: number): number { return this.at(x, y, fp).h - this.mid; }
  water(): number | null { return null; }
  colour(x: number, y: number, _z: number, _gx: number, _gy: number, fp: number): V3 { return this.at(x, y, fp).c; }
  get view() { return viewOf(this.id); }
}
/** Of the alien seas: the loose floor; its rock and all that lies on it is laid over it (kinds/sea-life). */
class SeaGround implements AlienGround {
  constructor(private readonly id: SeaId) {}
  bed(x: number, y: number): number { return seaHigh(seaOf(this.id), x, y); }
  water(): number { return 0; }
  colour(x: number, y: number, z: number, gx: number, gy: number, fp: number): V3 { return seaTone(seaOf(this.id), x, y, z, gx, gy, fp); }
  get view() { return viewOf(this.id); }
}
/** The wooded land under the Sundered Table. */
class TableGround implements AlienGround {
  bed(x: number, y: number): number { return tableHigh(x, y); }
  water(): number | null { return null; }
  colour(x: number, y: number, z: number, gx: number, gy: number, fp: number): V3 { return tableTone(x, y, z, gx, gy, fp); }
  get view() { return viewOf('table'); }
}
function viewOf(id: AlienId) { const view = oldView({ id }); return { eye: view.eye, look: view.look, fov: view.fov }; }
const made = new Map<AlienId, AlienGround>();
export function alienGround(id: AlienId): AlienGround { let g = made.get(id); if (!g) made.set(id, g = isAbove(id) ? new AboveGround(id) : isDark(id) ? new DarkGround(id) : id === 'table' ? new TableGround() : isIsle(id) ? new IsleGround(id) : isSea(id) ? new SeaGround(id) : isWild(id) ? LandGround.wild(id) : isStudio(id) ? LandGround.studio(id) : isLife(id) || isOther(id) ? new LifeGround(id) : new BareGround(id)); return g; }

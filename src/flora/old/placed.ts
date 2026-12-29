// The old maker's own text (cloud/living-places adea8756b, photoreal/tools/objects/living-places/build.ts): only where it imports from is changed, and only the form of a record is here. Do not edit; ask it from outside.
import type { Scene, V3 } from './kit';
import type { Draw, Stem } from './place';
import type { Look } from './tree';
import type { Country, Ground } from '../sites/causes/land';
import type { Recipe, Wood } from '../sites/causes/stand';
import type { traces } from './between';
import type { WindAt } from './sway';
/** What only the old picture's camera asked for: how far the carpet is drawn plant by plant, and small life (dragonflies, midges, birds) by number. */
type Carpet = Record<string, unknown>; type Living = Record<string, unknown>;
export interface Placed { ground: Ground; wood?: Recipe; herbs: string[]; much?: Record<string, number>; size?: Record<string, number>; more?: number;
  eye: [number, number]; high: number; /** degrees from east, degrees up */ to: [number, number]; fov?: number; /** Find a gap this wide near the asked place, m. */ open?: number;
  look?: Look; looks?: (s: Stem) => Look; stones?: { much: number; max?: number; col?: V3 }; traces?: Parameters<typeof traces>[3] extends infer T ? Partial<T> : never; soil?: V3; /** Mean tone of the bedrock; null where no rock comes near the surface. */ rock?: V3 | null; litter?: number; /** How much of the ground lies under moss, 0..1. */ moss?: number; /** How closed the short growth is that no single plant shows, 0..1. */ turf?: number; turfTone?: V3; crop?: number; clear?: number; path?: (x: number, y: number) => number;
  /** single trees to here, squares of trees to there, m */ trees?: number; end?: number; near?: Draw['near']; carpet?: Partial<Carpet>; body?: V3; rip?: number; tint?: (x: number, y: number, z: number, slope: number, c: V3, fp: number) => V3; living?: Living; /** The one shared wind, m/s at a place and time. */ breeze?: WindAt; browse?: number; view?: Record<string, number | number[]>; extra?: (sc: Scene, L: Country, W: Wood | null, eye: V3) => void; bump?: number; at?: V3; keep?: (s: Stem) => boolean; /** No young stem closer to the lens than this, m. */ room?: number; far?: boolean; snow?: number }
/** Where the old maker's photographer stood: the steps of `build`, cut out of it as they are. */
export function standpoint(P: Placed, L: Country, W: Wood): [number, number] {
  if (!P.open || P.at) return P.at ? [P.at[0], P.at[1]] : P.eye;
  const [ex, ey] = P.eye;
  let best = -1e9, bx = ex, by = ey; for (let k = 0; k < 500; k++) { const a = k * 2.399963, d = 1.6 * Math.sqrt(k), x = P.eye[0] + d * Math.cos(a), y = P.eye[1] + d * Math.sin(a); let m = 1e9; for (const s of W.stems) { const q = Math.hypot(s.x - x, s.y - y) - (s.bush ? s.R * 1.1 : s.S.D * s.age + (s.age < 0.35 || s.S.form === 'whorl' ? s.R * 1.05 : 0.5)); if (q < m) m = q; } for (const q of W.fallen) for (let i = 0; i <= 8; i++) m = Math.min(m, Math.hypot(q.x + Math.cos(q.turn) * q.L * i / 8 - x, q.y + Math.sin(q.turn) * q.L * i / 8 - y) - q.r); if (L.water !== undefined && L.at(x, y).z < L.water + 0.05) continue; let shut = 0; const A0 = P.to[0] * Math.PI / 180, h0 = (P.fov ?? 60) * Math.PI / 360; for (const s of W.stems) { const u = s.x - x, w = s.y - y, r = Math.hypot(u, w); if (r > 13) continue; let q = Math.abs(Math.atan2(w, u) - A0) % (2 * Math.PI); if (q > Math.PI) q = 2 * Math.PI - q; if (P.room && r < P.room && s.age < 0.5 && !s.snag) continue; const big = s.bush || s.age < 0.35 || s.S.form === 'whorl' ? s.R : s.S.D * s.age * 0.5 + 0.15; if (q < h0 + big / r) shut += Math.min(2 * h0, 2 * big / Math.max(r, 0.5)) / (2 * h0) * (r < 7 ? 1 : 0.4); } const v = Math.min(m, P.open) - d * 0.012 - 3.5 * Math.min(2, shut); /* a photographer steps to where the view is clear */ if (v > best) { best = v; bx = x; by = y; } } return [bx, by];
}

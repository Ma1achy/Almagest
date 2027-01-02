// source: cloud/photo-real
import { facesOf } from '../../../engine/simulate/solid/geometry/bodies';
import { worldKind } from '../../../engine/run/things/kind';
import type { Item, Made, PieceGroup } from '../../../makers/shared/records/things';
import { madeCell } from '../../../engine/run/things/ground/made';
import type { Vector3 } from '../../../core/physics/matter/types';
import { unit } from '../../../core/math/vec';
import { standingOver } from '../../../engine/run/things/ground/stand-frame';
import { ROW, VALLEY_MAKER, woodBunches, woodMesh, woodThings } from '../../../makers/land/local-ground/core';

export const WHAT = ['stem', 'shared stem', 'young stem', 'limbs', 'boughs', 'sprays', 'young sprays', 'log', 'moss', 'litter', 'broad litter', 'twigs', 'fern'] as const;
export type What = (typeof WHAT)[number];
export interface Lot { what: What;   n: number; mesh: number; foot: Vector3; turn: number; size: number;   wide: number; reachM: number; middleM: number; edgeM: number; sent: Vector3; crown: number }
export interface Bunch { first: number }
const BUNCH = 24;

let known: readonly Lot[] | undefined;
export function lots(): readonly Lot[] {
  if (known) return known;
  const v = woodThings();
  return known = Array.from({ length: v.length / ROW }, (_, i): Lot => { const o = i * ROW, at = (k: number) => v[o + k]!; return { what: WHAT[at(0)]!, n: at(1), mesh: at(2), foot: [at(3), at(4), at(5)], turn: at(6), size: at(7), wide: at(8), reachM: at(9), middleM: at(10), edgeM: at(11), sent: [at(12), at(13), at(14)], crown: at(15) }; });
}
const crowns = new Map<string, Float32Array>(), leafy = (w: What) => w === 'sprays' || w === 'young sprays';
function bunchesOf(l: Lot): Float32Array { const k = `${l.what},${l.crown},${l.edgeM}`; let b = crowns.get(k); if (!b) crowns.set(k, b = woodBunches(WHAT.indexOf(l.what), l.crown, l.edgeM)); return b; }

const crownTurn = new Map<string, number>();
function turnOf(l: Lot): number {
  if (!crownTurn.size) for (const x of lots()) if (x.what === 'limbs' || x.what === 'boughs') crownTurn.set(`${x.what === 'limbs'},${x.n}`, x.turn);
  return crownTurn.get(`${l.what === 'sprays'},${l.n}`)!;
}
export function item(n: number, l: Lot, place: Item<Lot>['place']): Item<Lot, Bunch> {
  if (!leafy(l.what)) return { n, place, data: l, pieces: [{ first: 0 }] };
  const b = bunchesOf(l), a = turnOf(l), c = Math.cos(a), s = Math.sin(a);
  const groups = Array.from({ length: b.length / 4 }, (_, i): PieceGroup => ({ count: 1, at: [c * b[4 * i]! - s * b[4 * i + 1]!, s * b[4 * i]! + c * b[4 * i + 1]!, b[4 * i + 2]!], reachM: b[4 * i + 3]! }));
  return { n, place, data: l, pieces: groups.map((_, i) => ({ first: i * BUNCH })), groups };
}

const OFF_M: Readonly<Record<What, readonly number[]>> = {
  stem: [0.3, 12, 4.2, 1.65, 1, 0.72], 'shared stem': [0.3, 0.1, 0.04, 0.02, 0.01, 0.005], 'young stem': [0.1, 0.04, 0.02, 0.01, 0.005, 0.0025],
  limbs: [0.4, 0.15, 0.07, 0.03, 0.012, 0.005], boughs: [0.2, 0.08, 0.03, 0.012, 0.005, 0.002],
  sprays: [1, 0.12, 0.03, 0.01, 0.0045, 0.0015], 'young sprays': [0.5, 0.06, 0.022, 0.008, 0.004, 0.0015],
  log: [0.1, 0.03, 0.012, 0.0042, 0.0015, 0.0007], moss: [0.03, 0.012, 0.006, 0.003, 0.0015, 0.0006],
  litter: [0.05, 0.02, 0.007, 0.0032, 0.0011, 0.0004], 'broad litter': [0.1, 0.028, 0.0098, 0.003, 0.0004, 0.0003],
  twigs: [0.02, 0.01, 0.005, 0.003, 0.0015, 0.0008], fern: [0.15, 0.05, 0.02, 0.009, 0.0035, 0.001],
};
const off = (l: Lot, level: number): number => OFF_M[l.what][level]! * (l.what === 'stem' && level ? l.edgeM : l.what === 'fern' ? l.edgeM / 0.05 : 1);
const FAR = 24, FORMS = { stem: 1, 'shared stem': 1, 'young stem': 1, sprays: 2, 'young sprays': 2 } as Partial<Record<What, number>>;
interface Key { what: What; mesh: number }
const keys = new Map<string, Key>(), keyOf = (l: Lot): Key => { const k = `${l.what},${l.mesh}`; let v = keys.get(k); if (!v) keys.set(k, v = { what: l.what, mesh: l.mesh }); return v; };
const job = (level: number) => ({ estimateMs: [3, 5, 10, 40, 150][level - 1]!, keep: `${VALLEY_MAKER}|${level}`, of: keyOf, run: (k: Key): Made => woodMesh(WHAT.indexOf(k.what), k.mesh, level) });

const FIRM = new Set<What>(['stem', 'shared stem', 'young stem', 'limbs', 'log']);

const CELL = 64, SEEN = 300;
export const beechWood = worldKind({
  id: 'beech-wood',
  matter: [],
  under: ['body'],
  wanted: s => s.spheres.some(x => x.land?.place?.maker === 'beech wood') ? {} : null,
  place: {
    layers: [{ cellM: CELL, reachM: SEEN }],
    *items(ctx, cell) {
      const place = ctx.body?.land?.place;
      if (place?.maker !== 'beech wood') return;
      const made = madeCell(ctx.body!, cell);
      if (made) for (const [n, l] of lots().entries()) {
        const p = made.there(...l.foot);
        if (made.uv(p)) yield item(n, l, { frame: cell.frame, offset: [...p], turn: standingOver(ctx.body!, unit([...p]), place.heading + l.turn) });
      }
    },
  },
  reachM: i => i.data.reachM + i.data.middleM,
  levels: [0, 1, 2, 3, 4, 5].map(l => ({ error: (t: Lot) => ({ lengthM: off(t, l), light: 0.01 }), bytes: () => l ? 1e6 : 0, ...l ? { needs: { job: `made${l}` } } : { corners: FAR, whole: true as const } })),
  row: { fixed: { size: 'f32', wide: 'f32', middle: 'f32', reach: 'f32', far: 'u32', sent: 'vec3f' } },
  fixed: (l: Lot) => ({ size: l.size, wide: l.wide, middle: l.middleM, reach: l.reachM, far: FORMS[l.what] ?? 0, sent: l.sent }),
  piece: { row: { fixed: { first: 'u32' } }, values: (b: Bunch) => ({ first: b.first }) },
  solid: {
    estimateMs: 40, keep: VALLEY_MAKER, of: (l: Lot) => FIRM.has(l.what) ? keyOf(l) : null, at: (_: Bunch, l: Lot) => ({ rows: [l.size * l.wide, 0, 0, 0, 0, l.size * l.wide, 0, 0, 0, 0, l.size, 0] }),
    faces: (k: Key) => { const m = woodMesh(WHAT.indexOf(k.what), k.mesh, 4); return facesOf(m, 5, m.words[3]); },
  },
  jobs: Object.fromEntries([1, 2, 3, 4, 5].map(l => [`made${l}`, job(l)])),
});

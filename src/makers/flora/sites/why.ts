/** Why a plant stands at a place of a living world, and why others do not: what each of its needs gets there, by the same laws that the sowing goes by. For one place at a time. */
import { nearestM, pressOf, stays, TREE_NEEDS } from './causes/stand';
import { HERBS, herbNeeds, treeGround, treesAt, type Growth } from './grown';

export type Need = 'warmth' | 'water' | 'light' | 'slope' | 'soil' | 'dry ground' | 'snow' | 'salt' | 'room';
export interface Reason { name: string; /** How well each need is met, 0 to 1. */ needs: Partial<Record<Need, number>>; /** All of them together. */ all: number; /** The one that is met worst. */ least: Need }
export interface Why {
  warmthC: number; /** 0 to 1. */ wet: number; soil: number; /** Rise over run. */ slope: number; /** Share of the sky that trees leave open. */ light: number;
  /** From the nearest water, m, as far as it counts; below 0: in it. */ bankM: number; snow: number; salt: number;
  /** Trees and bushes whose crowns hang over the place, the nearest foot first, m. */ under: { name: string; footM: number; bush: boolean }[];
  /** What could stand there, the best first. */ trees: Reason[]; plants: Reason[];
}
/** Trees farther than this do not reach a place with their crowns, m. */
const ROUND_M = 26;

function reason(name: string, needs: Reason['needs']): Reason {
  const each = Object.entries(needs) as [Need, number][];
  return { name, needs, all: each.reduce((a, [, k]) => a * k, 1), least: each.reduce((a, b) => b[1] < a[1] ? b : a)[0] };
}
const best = (all: Reason[]) => all.sort((a, b) => b.all - a.all || (a.name < b.name ? -1 : 1));

/** `x`, `y`: on the lattice of a face, m (kinds/planet/living/ground/causes.ts `onFace`). */
export function whyAt(growth: Growth, face: number, x: number, y: number): Why {
  const spot = growth.spot(face, x, y), light = growth.light(face, x, y), ground = treeGround(spot);
  const near = growth.stand(face).in(x - ROUND_M, y - ROUND_M, x + ROUND_M, y + ROUND_M).map(stem => ({ stem, footM: Math.hypot(stem.x - x, stem.y - y) })).sort((a, b) => a.footM - b.footM);
  const trees = treesAt(growth, face, spot).map(S => {
    const press = near.reduce((sum, { stem, footM }) => { const q = stem.bush ? 0 : 1 - footM / (0.95 * (S.R + stem.R)); return q > 0 ? sum + pressOf(q, { S, age: 1 }, stem) : sum; }, 0);
    return reason(S.name, { warmth: TREE_NEEDS.warmth(S, spot), water: TREE_NEEDS.water(S, spot), slope: TREE_NEEDS.slope(S, spot), soil: TREE_NEEDS.soil(S, spot),
      ...ground, 'dry ground': spot.bank < nearestM(S.name) ? 0 : ground['dry ground'], room: stays(press, S) });
  });
  return { warmthC: spot.T, wet: spot.wet, soil: spot.soil, slope: Math.hypot(spot.gx, spot.gy), light, bankM: spot.bank, snow: spot.snow, salt: spot.salt,
    under: near.filter(({ stem, footM }) => footM < stem.R).map(({ stem, footM }) => ({ name: stem.S.name, footM, bush: stem.bush })),
    trees: best(trees), plants: best(HERBS.map(name => reason(name, { ...herbNeeds(name, spot, light), 'dry ground': Number(spot.bank >= -5) }))) };
}

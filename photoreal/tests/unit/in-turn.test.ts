import { describe, expect, it } from 'vitest';
import { renewNow, share, type Tile } from '../../src/photometric/volume/in-turn';

// Seven shells of 47 x 30 tiles: ms for a whole new copy of each, and their inner radii in pc (timed at the Sun, the far two at half size).
const COPY = [29, 60, 78, 58, 72, 31.5, 55.8], RADIUS = [71, 156, 344, 756, 1663, 3660, 8050], EACH = 1410;
const life = (j: number, pc: number) => Math.max(1, Math.round(0.14 * RADIUS[j]! / pc));
interface Shown extends Tile { shell: number }
/** Fly at speed(t) pc a frame; what each frame cost, and how worn the tiles of each shell were at most. */
const fly = (frames: number, speed: (t: number) => number, budget: (t: number) => number, grow = 0.1) => {
  let seed = 11; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tiles: Shown[] = COPY.flatMap((c, shell) => Array.from({ length: EACH }, () => { const l = life(shell, speed(0)); return { shell, life: l, price: c / EACH, made: -Math.floor(r() * l) }; }));
  const cost: number[] = [], asked: number[] = [], worn: number[][] = []; let spent = tiles.reduce((n, t) => n + t.price / t.life, 0);
  for (let t = 1; t <= frames; t++) {
    for (const x of tiles) x.life = life(x.shell, speed(t));
    const now = renewNow(tiles, t, spent, { budget: budget(t), grow });
    for (const x of now.now) x.made = t;
    spent = now.cost; cost.push(now.cost); asked.push(now.asked);
    const w = COPY.map(() => 0); for (const x of tiles) w[x.shell] = Math.max(w[x.shell]!, (t - x.made) / x.life); worn.push(w);
  }
  return { cost, asked, worn };
};
const PIECE = Math.max(...COPY) / EACH;

describe('work in turn', () => {
  it('spreads an item evenly over the frames to its due one, and does the rest at once when that is past', () => {
    let left = 3; const given: number[] = [];
    for (let t = 0; t < 6; t++) { const x = share({ due: 6, left }, t); given.push(x); left -= x; }
    given.forEach(x => expect(x).toBeCloseTo(0.5, 12)); expect(left).toBeCloseTo(0, 12);
    expect(share({ due: 4, left: 2 }, 9)).toBe(2); expect(share({ due: 9, left: 0 }, 2)).toBe(0);
  });

  it('renews every tile about when its life ends, for no more than that takes, while the budget allows it', () => {
    const { cost, asked, worn } = fly(200, () => 3.15, () => 100);
    expect(Math.max(...worn.slice(60).flat())).toBeLessThan(1.35);
    const sum = (a: number[]) => a.slice(60).reduce((x, y) => x + y, 0); expect(sum(cost)).toBeLessThan(1.05 * sum(asked));
  });

  it('at six times the speed with a sixteenth of the budget raises no frame by more than its share, and all tiles wait alike', () => {
    const full = 40, budget = (t: number) => t >= 60 && t < 90 ? full / 16 : full, { cost, asked, worn } = fly(260, t => t < 30 ? 3.15 : 18.9, budget);
    cost.forEach((c, i) => { if (i) expect(c - cost[i - 1]!).toBeLessThanOrEqual(0.1 * budget(i + 1) + PIECE + 1e-9); expect(c).toBeLessThanOrEqual(budget(i + 1) + PIECE + 1e-9); });
    const late = asked.at(-1)! / full, end = worn.at(-1)!; end.forEach(w => { expect(w).toBeLessThan(1.6 * late); });
  });

  it('does nothing where there is nothing, or nothing is worn', () => {
    expect(renewNow([], 5, 0, { budget: 9, grow: 0.1 }).now).toEqual([]);
    expect(renewNow([{ made: 5, life: 3, price: 1 }], 5, 9, { budget: 9, grow: 0.1 }).now).toEqual([]);
  });
});

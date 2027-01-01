import { cos, sin } from '../../../../../src/core/math/det';
import { failed, succeeded } from '../../../../../src/core/result';
import type { WayFinder } from '../../../../../src/makers/built/settlements/routes';
import type { SurfaceQuery } from '../../../../../src/makers/built/settlements/siting/terrain';
import type { LocalPoint2 } from '../../../../../src/makers/built/settlements/units';

const RIVER_HALF_M = 220;
const riverNorthAt = (eastM: number) => 900 * sin(eastM / 2600);

export function plainGround(turn = 0): SurfaceQuery {
  const elevationM = (e: number, n: number) => (e + 5200) / 60 + 26 * cos(e / 1500 + turn) * sin(n / 1900) + Math.min(60, Math.abs(n - riverNorthAt(e)) / 45);
  return {
    elevationM,
    waterDepthM: (e, n) => Math.max(0, -elevationM(e, n)),
    hasFreshWater: (e, n) => elevationM(e, n) > 0 && Math.abs(n - riverNorthAt(e)) < RIVER_HALF_M,
    soilFertility: (e, n) => elevationM(e, n) > 0 ? 0.75 : 0,
    temperatureK: () => 286,
    rainMYr: () => 1,
  };
}

const STEP = 300, HALF = 9600, N = 2 * HALF / STEP;
export function wayFinderOn(ground: SurfaceQuery): WayFinder {
  const at = (c: number): LocalPoint2 => [(c % N + 0.5) * STEP - HALF, (Math.floor(c / N) + 0.5) * STEP - HALF], cellOf = ([e, n]: LocalPoint2) => Math.floor((n + HALF) / STEP) * N + Math.floor((e + HALF) / STEP);
  return { find({ from, to, on }) {
    const goes = (c: number) => { const [e, n] = at(c); return ground.elevationM(e, n) <= 0 === (on === 'water'); };
    const start = cellOf(from), goal = cellOf(to), before = new Map([[start, start]]), queue = [start];
    for (const c of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = c % N + dx, y = Math.floor(c / N) + dy, next = y * N + x;
      if (x < 0 || y < 0 || x >= N || y >= N || before.has(next) || !goes(next)) continue;
      before.set(next, c); queue.push(next);
    }
    if (!before.has(goal)) return failed({ kind: 'no-way', why: 'the sea lies between' });
    const way = [goal];
    while (way[0] !== start) way.unshift(before.get(way[0]!)!);
    return succeeded(way.map(at));
  } };
}

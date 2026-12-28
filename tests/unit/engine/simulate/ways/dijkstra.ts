import { type WayBodyRecord, type WayGroundSource, WayTileStore, wayCellWidthM, evaluateWayStep, greatCircleDistanceM } from '../../../../../src/makers/built/ways';
import type { Moment } from '../../../../../src/universe/time/clock';

export function exhaustiveDijkstraOnFace0(
  who: WayBodyRecord,
  source: WayGroundSource,
  level: number,
  startCoord: { gx: number; gy: number },
  goalCoord: { gx: number; gy: number },
  boxMin: number,
  boxMax: number,
  when: Moment
): number {
  const store = new WayTileStore(128, false);
  const dirs: readonly [number, number][] = [
    [1, 0], [0, 1], [-1, 0], [0, -1],
    [1, 1], [-1, 1], [-1, -1], [1, -1],
    [2, 1], [1, 2], [-1, 2], [-2, 1],
    [-2, -1], [-1, -2], [1, -2], [2, -1],
  ];
  const keyOf = (gx: number, gy: number) => `${gx}:${gy}`;
  const dist = new Map<string, number>([[keyOf(startCoord.gx, startCoord.gy), 0]]);
  const visited = new Set<string>();
  const queue: [cost: number, gx: number, gy: number][] = [[0, startCoord.gx, startCoord.gy]];

  const flankCells = (gx: number, gy: number, dx: number, dy: number): [number, number][] => {
    const ax = Math.abs(dx), ay = Math.abs(dy), sx = Math.sign(dx), sy = Math.sign(dy);
    if (ax + ay <= 1) return [];
    if (ax === 1 && ay === 1) return [[gx + sx, gy], [gx, gy + sy]];
    if (ax === 2 && ay === 1) return [[gx + sx, gy], [gx, gy + sy], [gx + sx, gy + sy], [gx + 2 * sx, gy]];
    return [[gx, gy + sy], [gx + sx, gy], [gx + sx, gy + sy], [gx, gy + 2 * sy]];
  };

  const cellW = wayCellWidthM(source.radiusM, level);

  while (queue.length > 0) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, gx, gy] = queue.shift()!;
    const k = keyOf(gx, gy);
    if (visited.has(k)) continue;
    visited.add(k);
    if (gx === goalCoord.gx && gy === goalCoord.gy) return d;

    const fromRec = store.cell({ face: 0, level, gx, gy }, source, when);
    for (const [dx, dy] of dirs) {
      const nx = gx + dx, ny = gy + dy;
      if (nx < boxMin || ny < boxMin || nx > boxMax || ny > boxMax) continue;
      const nk = keyOf(nx, ny);
      if (visited.has(nk)) continue;

      let blockedFlank = false;
      for (const [fx, fy] of flankCells(gx, gy, dx, dy)) {
        if (fx < boxMin || fy < boxMin || fx > boxMax || fy > boxMax) {
          blockedFlank = true;
          break;
        }
        const fRec = store.cell({ face: 0, level, gx: fx, gy: fy }, source, when);
        if (evaluateWayStep(who, fromRec.sample, fRec.sample, 'ground', 'ground', 0, 0, cellW).blocked) {
          blockedFlank = true;
          break;
        }
      }
      if (blockedFlank) continue;

      const toRec = store.cell({ face: 0, level, gx: nx, gy: ny }, source, when);
      const horizM = greatCircleDistanceM(fromRec.dir, toRec.dir, source.radiusM);
      const step = evaluateWayStep(who, fromRec.sample, toRec.sample, 'ground', 'ground', 0, 0, horizM);
      if (step.blocked) continue;
      const nd = d + step.costS;
      if (nd < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nd);
        queue.push([nd, nx, ny]);
      }
    }
  }
  return Infinity;
}

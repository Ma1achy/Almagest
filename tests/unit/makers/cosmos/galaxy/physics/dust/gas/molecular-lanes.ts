import { turn } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/structure/azimuth';

type Ring = { readonly r: number; readonly H2: Float64Array };
type Lane = { readonly fromKpc: number; readonly toKpc: number; readonly cos: number; readonly sin: number };

export function molecularLanes(rings: readonly Ring[]): Lane[] {
  const means = rings.map(ring => ring.H2.reduce((sum, column) => sum + column, 0) / ring.H2.length);
  const lanes: Lane[] = [];
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1]!, b = rings[i]!;
    const bins = a.H2.length;
    for (let j = 0; j < bins; j++) {
      const left = (j + bins - 1) % bins, right = (j + 1) % bins;
      const start = a.H2[j]!, end = b.H2[j]!;
      const bounds = [
        [start - a.H2[left]!, end - b.H2[left]!, true],
        [start - a.H2[right]!, end - b.H2[right]!, false],
        [start - means[i - 1]!, end - means[i]!, false],
      ] as const;
      let from = 0, to = 1;
      for (const [low, high, acceptsTie] of bounds) {
        const most = Math.max(low, high);
        if (most < 0 || (!acceptsTie && most === 0)) {
          from = 1;
          to = 0;
          break;
        }
        if (low < 0) from = Math.max(from, low / (low - high));
        if (high < 0) to = Math.min(to, low / (low - high));
      }
      if (from > to) continue;
      const phi = turn * (j + .5) / bins;
      const widthKpc = b.r - a.r;
      lanes.push({ fromKpc: a.r + from * widthKpc, toKpc: a.r + to * widthKpc, cos: Math.cos(phi), sin: Math.sin(phi) });
    }
  }
  return lanes;
}

export function laneDistanceKpc2(xKpc: number, yKpc: number, lanes: readonly Lane[]): number {
  let distanceKpc2 = Infinity;
  for (const { fromKpc, toKpc, cos, sin } of lanes) {
    const alongKpc = xKpc * cos + yKpc * sin;
    const nearestKpc = Math.min(toKpc, Math.max(fromKpc, alongKpc));
    const acrossKpc = yKpc * cos - xKpc * sin;
    distanceKpc2 = Math.min(distanceKpc2, acrossKpc ** 2 + (alongKpc - nearestKpc) ** 2);
  }
  return distanceKpc2;
}

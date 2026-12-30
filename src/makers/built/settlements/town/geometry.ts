import { pointInPolygon } from '../../towns/settlements/land/polygon';
export { pointInPolygon };
import { clampUnit, distance2M, polygonAreaM2, polygonCentroid, type LocalPoint2, type Metres, type SquareMetres } from '../units';

export type BoundingBox2 = readonly [minEastM: Metres, minNorthM: Metres, maxEastM: Metres, maxNorthM: Metres];

export interface OrientedFrame2 {
  readonly centre: LocalPoint2;
  readonly longAxis: LocalPoint2;
  readonly halfLongM: Metres;
  readonly halfShortM: Metres;
}

export interface PolylineSample {
  readonly point: LocalPoint2;
  readonly tangent: LocalPoint2;
}

export interface PolylineHit {
  readonly distanceM: Metres;
  readonly alongM: Metres;
  readonly segmentIndex: number;
  readonly side: 1 | -1;
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function signedPolygonAreaM2(ring: readonly LocalPoint2[]): SquareMetres {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum * 0.5;
}

export function ensureCounterClockwise(ring: readonly LocalPoint2[]): readonly LocalPoint2[] {
  return signedPolygonAreaM2(ring) < 0 ? [...ring].reverse() : ring;
}

export function makeRectRing(
  centreEastM: Metres,
  centreNorthM: Metres,
  halfWidthM: Metres,
  halfDepthM: Metres,
  angleRad: number,
): readonly LocalPoint2[] {
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const corners: readonly [number, number][] = [
    [-halfWidthM, -halfDepthM],
    [halfWidthM, -halfDepthM],
    [halfWidthM, halfDepthM],
    [-halfWidthM, halfDepthM],
  ];
  return corners.map(([u, v]) => [centreEastM + u * cosA - v * sinA, centreNorthM + u * sinA + v * cosA] as const);
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function polygonBounds(points: readonly LocalPoint2[], marginM: Metres = 0): BoundingBox2 {
  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  for (const point of points) {
    if (point[0] < minE) minE = point[0];
    if (point[0] > maxE) maxE = point[0];
    if (point[1] < minN) minN = point[1];
    if (point[1] > maxN) maxN = point[1];
  }
  return [minE - marginM, minN - marginM, maxE + marginM, maxN + marginM];
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function polylineLengthM(line: readonly LocalPoint2[]): Metres {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += distance2M(line[i - 1]!, line[i]!);
  return total;
}

function nearestOnSegment(
  a: LocalPoint2,
  b: LocalPoint2,
  eastM: Metres,
  northM: Metres,
): readonly [distSqM2: number, t: number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clampUnit(((eastM - a[0]) * dx + (northM - a[1]) * dy) / len2) : 0;
  const px = a[0] + dx * t - eastM;
  const py = a[1] + dy * t - northM;
  return [px * px + py * py, t];
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function distanceToPolylineM(line: readonly LocalPoint2[], eastM: Metres, northM: Metres): PolylineHit {
  let bestDistSq = Infinity;
  let bestAlongM = 0;
  let bestIndex = 0;
  let bestSide: 1 | -1 = 1;
  let runM = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const [distSq, t] = nearestOnSegment(a, b, eastM, northM);
    const segLenM = distance2M(a, b);
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestAlongM = runM + t * segLenM;
      bestIndex = i - 1;
      const cross = (b[0] - a[0]) * (northM - a[1]) - (b[1] - a[1]) * (eastM - a[0]);
      bestSide = cross < 0 ? -1 : 1;
    }
    runM += segLenM;
  }
  return { distanceM: Math.sqrt(bestDistSq), alongM: bestAlongM, segmentIndex: bestIndex, side: bestSide };
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function sampleAlongPolyline(line: readonly LocalPoint2[], distanceM: Metres): PolylineSample {
  let remaining = distanceM;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const segLenM = distance2M(a, b);
    if (remaining <= segLenM || i === line.length - 1) {
      const denom = segLenM || 1;
      const t = clampUnit(remaining / denom);
      return {
        point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        tangent: [(b[0] - a[0]) / denom, (b[1] - a[1]) / denom],
      };
    }
    remaining -= segLenM;
  }
  return { point: line[0] ?? [0, 0], tangent: [1, 0] };
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function resamplePolyline(line: readonly LocalPoint2[], stepM: Metres): LocalPoint2[] {
  if (line.length < 2) return [...line];
  const totalM = polylineLengthM(line);
  const count = Math.max(1, Math.round(totalM / Math.max(0.5, stepM)));
  const out: LocalPoint2[] = [line[0]!];
  let idx = 1;
  let runM = 0;
  for (let k = 1; k < count; k++) {
    const targetM = (totalM * k) / count;
    while (idx < line.length - 1 && runM + distance2M(line[idx - 1]!, line[idx]!) < targetM) {
      runM += distance2M(line[idx - 1]!, line[idx]!);
      idx++;
    }
    const a = line[idx - 1]!;
    const b = line[idx]!;
    const segM = distance2M(a, b) || 1;
    const t = clampUnit((targetM - runM) / segM);
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  out.push(line[line.length - 1]!);
  return out;
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function relaxPolyline(line: readonly LocalPoint2[], passes: number, weight = 0.5): LocalPoint2[] {
  let current: LocalPoint2[] = [...line];
  for (let pass = 0; pass < passes; pass++) {
    current = current.map((point, index): LocalPoint2 => {
      if (index === 0 || index === current.length - 1) return point;
      const prev = current[index - 1]!;
      const next = current[index + 1]!;
      return [
        point[0] + weight * ((prev[0] + next[0]) * 0.5 - point[0]),
        point[1] + weight * ((prev[1] + next[1]) * 0.5 - point[1]),
      ];
    });
  }
  return current;
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function polygonsOverlap(ringA: readonly LocalPoint2[], ringB: readonly LocalPoint2[], slackM: Metres = 0): boolean {
  for (const [first, second] of [[ringA, ringB], [ringB, ringA]] as const) {
    for (let i = 0; i < first.length; i++) {
      const a = first[i]!;
      const b = first[(i + 1) % first.length]!;
      const edgeLenM = distance2M(a, b);
      if (edgeLenM < 1e-6) continue;
      const nx = (b[1] - a[1]) / edgeLenM;
      const ny = -(b[0] - a[0]) / edgeLenM;
      let minProj = Infinity;
      for (const p of second) {
        const proj = (p[0] - a[0]) * nx + (p[1] - a[1]) * ny;
        if (proj < minProj) minProj = proj;
      }
      if (minProj > -slackM) return false;
    }
  }
  return true;
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function keepLeftOfLine(ring: readonly LocalPoint2[], origin: LocalPoint2, direction: LocalPoint2): LocalPoint2[] {
  const out: LocalPoint2[] = [];
  const signedSide = (point: LocalPoint2) => (point[1] - origin[1]) * direction[0] - (point[0] - origin[0]) * direction[1];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const sideA = signedSide(a);
    const sideB = signedSide(b);
    if (sideA >= 0) out.push(a);
    if ((sideA >= 0) !== (sideB >= 0)) {
      const t = sideA / (sideA - sideB);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function insetPolygon(ring: readonly LocalPoint2[], marginM: Metres): LocalPoint2[] {
  let out: LocalPoint2[] = [...ensureCounterClockwise(ring)];
  for (let i = 0; i < ring.length && out.length > 2; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const edgeLenM = distance2M(a, b);
    if (edgeLenM < 1e-6) continue;
    const dir: LocalPoint2 = [(b[0] - a[0]) / edgeLenM, (b[1] - a[1]) / edgeLenM];
    out = keepLeftOfLine(out, [a[0] - dir[1] * marginM, a[1] + dir[0] * marginM], dir);
  }
  return out;
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function orientedBoxFrame(ring: readonly LocalPoint2[]): OrientedFrame2 {
  let best: OrientedFrame2 = { centre: ring[0] ?? [0, 0], longAxis: [1, 0], halfLongM: 0, halfShortM: 0 };
  let bestArea = Infinity;
  for (let k = 0; k < 24; k++) {
    const theta = (Math.PI * 0.5 * k) / 24;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of ring) {
      const u = p[0] * cosT + p[1] * sinT;
      const v = p[1] * cosT - p[0] * sinT;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const spanU = maxU - minU;
    const spanV = maxV - minV;
    const areaM2 = spanU * spanV;
    if (areaM2 < bestArea) {
      bestArea = areaM2;
      const midU = (minU + maxU) * 0.5;
      const midV = (minV + maxV) * 0.5;
      const centre: LocalPoint2 = [midU * cosT - midV * sinT, midU * sinT + midV * cosT];
      best = spanU >= spanV
        ? { centre, longAxis: [cosT, sinT], halfLongM: spanU * 0.5, halfShortM: spanV * 0.5 }
        : { centre, longAxis: [-sinT, cosT], halfLongM: spanV * 0.5, halfShortM: spanU * 0.5 };
    }
  }
  return best;
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export function cutPolygon(
  ring: readonly LocalPoint2[],
  origin: LocalPoint2,
  direction: LocalPoint2,
  bendOffsetM?: (fraction: number, lengthM: Metres) => Metres,
): { readonly left: LocalPoint2[]; readonly right: LocalPoint2[]; readonly seam: LocalPoint2[] } | null {
  const ccw = ensureCounterClockwise(ring);
  const signedSide = (point: LocalPoint2) => (point[1] - origin[1]) * direction[0] - (point[0] - origin[0]) * direction[1];
  const crossings: { readonly edge: number; readonly point: LocalPoint2; readonly along: number }[] = [];
  for (let i = 0; i < ccw.length; i++) {
    const a = ccw[i]!;
    const b = ccw[(i + 1) % ccw.length]!;
    const sideA = signedSide(a);
    const sideB = signedSide(b);
    if ((sideA > 0) !== (sideB > 0)) {
      const t = sideA / (sideA - sideB);
      const point: LocalPoint2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      crossings.push({ edge: i, point, along: (point[0] - origin[0]) * direction[0] + (point[1] - origin[1]) * direction[1] });
    }
  }
  if (crossings.length < 2) return null;
  crossings.sort((a, b) => a.along - b.along);
  let pick = -1;
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const first = crossings[i]!;
    const second = crossings[i + 1]!;
    const straddles = first.along <= 0 && second.along >= 0;
    const prevStraddles = pick >= 0 && crossings[pick]!.along <= 0 && crossings[pick + 1]!.along >= 0;
    if (pick < 0 || straddles || (!prevStraddles && second.along - first.along > crossings[pick + 1]!.along - crossings[pick]!.along)) {
      pick = i;
      if (straddles) break;
    }
  }
  const start = crossings[pick]!;
  const end = crossings[pick + 1]!;
  const spanM = end.along - start.along;
  if (spanM < 0.5) return null;
  const steps = bendOffsetM ? Math.max(2, Math.min(24, Math.round(spanM / 12))) : 1;
  const seam: LocalPoint2[] = [start.point];
  for (let j = 1; j < steps; j++) {
    const fraction = j / steps;
    const shiftM = bendOffsetM!(fraction, spanM);
    seam.push([
      start.point[0] + direction[0] * spanM * fraction - direction[1] * shiftM,
      start.point[1] + direction[1] * spanM * fraction + direction[0] * shiftM,
    ]);
  }
  seam.push(end.point);
  const walkEdges = (fromEdge: number, toEdge: number): LocalPoint2[] => {
    const out: LocalPoint2[] = [];
    for (let i = (fromEdge + 1) % ccw.length; ; i = (i + 1) % ccw.length) {
      out.push(ccw[i]!);
      if (i === toEdge) break;
    }
    return out;
  };
  const dedupe = (pts: LocalPoint2[]): LocalPoint2[] =>
    pts.filter((point, index) => distance2M(point, pts[(index + pts.length - 1) % pts.length]!) > 0.02);
  const left = dedupe([...seam, ...walkEdges(end.edge, start.edge)]);
  const right = dedupe([...seam.slice().reverse(), ...walkEdges(start.edge, end.edge)]);
  const areaLeft = polygonAreaM2(left);
  const areaRight = polygonAreaM2(right);
  const totalArea = polygonAreaM2(ccw);
  if (areaLeft < 1 || areaRight < 1 || Math.abs(areaLeft + areaRight - totalArea) > 0.02 * totalArea + 1) {
    return bendOffsetM ? cutPolygon(ccw, origin, direction) : null;
  }
  return { left, right, seam };
}

export function interiorPointOf(ring: readonly LocalPoint2[], seed: number): LocalPoint2 {
  const centroid = polygonCentroid(ring);
  if (pointInPolygon(ring, centroid[0], centroid[1])) return centroid;
  const [minE, minN, maxE, maxN] = polygonBounds(ring);
  for (let k = 1; k < 48; k++) {
    const fx = (((k * 0x9e3779b1) ^ seed) >>> 0) / 4294967296;
    const fy = (((k * 0x85ebca6b) ^ (seed + 7)) >>> 0) / 4294967296;
    const eastM = minE + (maxE - minE) * fx;
    const northM = minN + (maxN - minN) * fy;
    if (pointInPolygon(ring, eastM, northM)) return [eastM, northM];
  }
  return centroid;
}

// source: cloud/settlements d2f53bc62 settlements/geo.ts
export class SpatialGrid<T> {
  private readonly buckets = new Map<number, number[]>();
  private readonly entries: { readonly box: BoundingBox2; readonly item: T }[] = [];
  private seen = new Int32Array(256);
  private stamp = 0;

  constructor(private readonly cellSizeM: Metres) {}

  private cellKey(ix: number, iy: number): number {
    return (ix + 32768) * 65536 + (iy + 32768);
  }

  private forEachCell(bounds: BoundingBox2, visit: (key: number) => void): void {
    const cell = this.cellSizeM;
    const x0 = Math.floor(bounds[0] / cell);
    const x1 = Math.floor(bounds[2] / cell);
    const y0 = Math.floor(bounds[1] / cell);
    const y1 = Math.floor(bounds[3] / cell);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) visit(this.cellKey(ix, iy));
    }
  }

  insert(bounds: BoundingBox2, item: T): void {
    const idx = this.entries.push({ box: bounds, item }) - 1;
    this.forEachCell(bounds, key => {
      const bucket = this.buckets.get(key);
      if (bucket) bucket.push(idx);
      else this.buckets.set(key, [idx]);
    });
  }

  queryBox(bounds: BoundingBox2): T[] {
    if (this.seen.length < this.entries.length) {
      this.seen = new Int32Array(Math.max(256, this.entries.length * 2));
      this.stamp = 0;
    }
    const tick = ++this.stamp;
    const out: T[] = [];
    this.forEachCell(bounds, key => {
      const bucket = this.buckets.get(key);
      if (!bucket) return;
      for (const idx of bucket) {
        if (this.seen[idx] === tick) continue;
        this.seen[idx] = tick;
        const entry = this.entries[idx]!;
        const b = entry.box;
        if (b[0] <= bounds[2] && b[2] >= bounds[0] && b[1] <= bounds[3] && b[3] >= bounds[1]) {
          out.push(entry.item);
        }
      }
    });
    return out;
  }

  queryPoint(eastM: Metres, northM: Metres): T[] {
    return this.queryBox([eastM, northM, eastM, northM]);
  }
}

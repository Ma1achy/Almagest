// source: legacy reef-life/field.ts; Gibson 1998 surface nets; Turing reaction-diffusion valley rule
import { Mesh, Rand, type Vector3, basis, clamp, cross, noise, unit } from '../flora/growth/kit';

export interface FieldSample {
  tipM: number;
  tag: number;
  dir: Vector3;
}

export interface SurfacePoint {
  p: Vector3;
  n: Vector3;
  tipM: number;
  tag: number;
  dir: Vector3;
  radiusM: number;
}

export interface FieldMeshOptions {
  readonly relief?: (positionM: Vector3, sample: FieldSample) => number;
  readonly cut?: (positionM: Vector3) => number;
  readonly paint: (point: SurfacePoint) => [number, number, number];
  readonly mat: (point: SurfacePoint) => number;
  readonly floorM?: number;
  readonly marginM?: number;
}

export class DistanceField {
  readonly gridSize: [number, number, number];
  readonly originM: Vector3;
  readonly cellM: number;
  readonly blendM: number;
  readonly sum: Float32Array;
  readonly attributes: Float32Array;
  private readonly scratchDist: Float32Array;
  private readonly scratchParam: Float32Array;
  private hitIndices = new Int32Array(1 << 16);

  constructor(lowM: Vector3, highM: Vector3, cellM: number, blendM = cellM) {
    let stepM = cellM;
    const axisCount = (axis: number): number => Math.ceil((highM[axis]! - lowM[axis]!) / stepM) + 3;
    while (axisCount(0) * axisCount(1) * axisCount(2) > 22e6) stepM *= 1.1;
    this.cellM = stepM;
    this.blendM = blendM;
    this.originM = [lowM[0] - stepM, lowM[1] - stepM, lowM[2] - stepM];
    this.gridSize = [axisCount(0), axisCount(1), axisCount(2)];
    const count = this.gridSize[0] * this.gridSize[1] * this.gridSize[2];
    this.sum = new Float32Array(count);
    this.attributes = new Float32Array(5 * count);
    this.scratchDist = new Float32Array(count).fill(1e9);
    this.scratchParam = new Float32Array(count);
  }

  part(lowM: Vector3, highM: Vector3, distanceAt: (x: number, y: number, z: number, out: FieldSample) => number): void {
    const { gridSize, cellM, blendM } = this;
    const reachM = 5 * blendM + 2 * cellM;
    const minIdx = [0, 1, 2].map(i => clamp(Math.floor((lowM[i]! - reachM - this.originM[i]!) / cellM), 0, gridSize[i]! - 1));
    const maxIdx = [0, 1, 2].map(i => clamp(Math.ceil((highM[i]! + reachM - this.originM[i]!) / cellM), 0, gridSize[i]! - 1));
    const sample: FieldSample = { tipM: 0, tag: 0, dir: [0, 0, 1] };
    for (let z = minIdx[2]!; z <= maxIdx[2]!; z++) {
      for (let y = minIdx[1]!; y <= maxIdx[1]!; y++) {
        for (let x = minIdx[0]!; x <= maxIdx[0]!; x++) {
          const dist = distanceAt(this.originM[0] + x * cellM, this.originM[1] + y * cellM, this.originM[2] + z * cellM, sample);
          if (dist > reachM) continue;
          const weight = Math.exp(-Math.max(dist, -14 * blendM) / blendM);
          const idx = (z * gridSize[1] + y) * gridSize[0] + x;
          this.sum[idx]! += weight;
          const attrIdx = 5 * idx;
          this.attributes[attrIdx]! += weight * sample.tipM;
          this.attributes[attrIdx + 1]! += weight * sample.tag;
          this.attributes[attrIdx + 2]! += weight * sample.dir[0];
          this.attributes[attrIdx + 3]! += weight * sample.dir[1];
          this.attributes[attrIdx + 4]! += weight * sample.dir[2];
        }
      }
    }
  }

  limb(points: readonly Vector3[], radiiM: readonly number[], tipDistM: readonly number[], tag = 0): void {
    const { gridSize, cellM, blendM } = this;
    const gx = gridSize[0];
    const gy = gridSize[1];
    const gz = gridSize[2];
    const ox = this.originM[0];
    const oy = this.originM[1];
    const oz = this.originM[2];
    const invCell = 1 / cellM;
    const reachM = 5 * blendM + 2 * cellM;
    const distArr = this.scratchDist;
    const paramArr = this.scratchParam;
    let hitCount = 0;
    let hits = this.hitIndices;
    const minSegSq = (cellM * 0.48) ** 2;
    let segStart = 0;
    while (segStart + 1 < points.length) {
      let segEnd = segStart + 1;
      const p0 = points[segStart]!;
      const p0x = p0[0];
      const p0y = p0[1];
      const p0z = p0[2];
      while (segEnd + 1 < points.length) {
        const cand = points[segEnd]!;
        const dx = cand[0] - p0x;
        const dy = cand[1] - p0y;
        const dz = cand[2] - p0z;
        if (dx * dx + dy * dy + dz * dz >= minSegSq) break;
        segEnd++;
      }
      const p1 = points[segEnd]!;
      const segSpan = segEnd - segStart;
      const ex = p1[0] - p0x;
      const ey = p1[1] - p0y;
      const ez = p1[2] - p0z;
      const invEdgeSq = 1 / (ex * ex + ey * ey + ez * ez || 1e-12);
      const r0 = radiiM[segStart]!;
      const dr = radiiM[segEnd]! - r0;
      const maxR = dr > 0 ? r0 + dr : r0;
      const margin = maxR + reachM;
      const maxDistSq = margin * margin;
      const minX = p0x < p1[0] ? p0x : p1[0];
      const maxX = p0x > p1[0] ? p0x : p1[0];
      const minY = p0y < p1[1] ? p0y : p1[1];
      const maxY = p0y > p1[1] ? p0y : p1[1];
      const minZ = p0z < p1[2] ? p0z : p1[2];
      const maxZ = p0z > p1[2] ? p0z : p1[2];
      let loX = Math.floor((minX - margin - ox) * invCell);
      let hiX = Math.ceil((maxX + margin - ox) * invCell);
      let loY = Math.floor((minY - margin - oy) * invCell);
      let hiY = Math.ceil((maxY + margin - oy) * invCell);
      let loZ = Math.floor((minZ - margin - oz) * invCell);
      let hiZ = Math.ceil((maxZ + margin - oz) * invCell);
      if (loX < 0) loX = 0;
      if (hiX >= gx) hiX = gx - 1;
      if (loY < 0) loY = 0;
      if (hiY >= gy) hiY = gy - 1;
      if (loZ < 0) loZ = 0;
      if (hiZ >= gz) hiZ = gz - 1;
      for (let z = loZ; z <= hiZ; z++) {
        const relZ = oz + z * cellM - p0z;
        const ezZ = relZ * ez;
        const zBase = z * gy;
        for (let y = loY; y <= hiY; y++) {
          const relY = oy + y * cellM - p0y;
          const eyY = relY * ey + ezZ;
          const yBase = (zBase + y) * gx;
          for (let x = loX; x <= hiX; x++) {
            const relX = ox + x * cellM - p0x;
            let t = (relX * ex + eyY) * invEdgeSq;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const dx = relX - ex * t;
            const dy = relY - ey * t;
            const dz = relZ - ez * t;
            const distSq = dx * dx + dy * dy + dz * dz;
            if (distSq >= maxDistSq) continue;
            const dist = Math.sqrt(distSq) - (r0 + dr * t);
            const idx = yBase + x;
            const prev = distArr[idx]!;
            if (dist < reachM && dist < prev) {
              if (prev > 1e8) {
                if (hitCount === hits.length) {
                  const grown = new Int32Array(2 * hitCount);
                  grown.set(hits);
                  hits = this.hitIndices = grown;
                }
                hits[hitCount++] = idx;
              }
              distArr[idx] = dist;
              paramArr[idx] = segStart + segSpan * t;
            }
          }
        }
      }
      segStart = segEnd;
    }
    const attrs = this.attributes;
    for (let h = 0; h < hitCount; h++) {
      const idx = hits[h]!;
      const dist = distArr[idx]!;
      const weight = Math.exp(-Math.max(dist, -14 * blendM) / blendM);
      const param = Math.min(paramArr[idx]!, points.length - 1.0001);
      const seg = Math.floor(param);
      const t = param - seg;
      const p0 = points[seg]!;
      const p1 = points[seg + 1]!;
      const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) || 1;
      distArr[idx] = 1e9;
      this.sum[idx]! += weight;
      const attrIdx = 5 * idx;
      attrs[attrIdx]! += weight * (tipDistM[seg]! + (tipDistM[seg + 1]! - tipDistM[seg]!) * t);
      attrs[attrIdx + 1]! += weight * tag;
      attrs[attrIdx + 2]! += weight * (p1[0] - p0[0]) / segLen;
      attrs[attrIdx + 3]! += weight * (p1[1] - p0[1]) / segLen;
      attrs[attrIdx + 4]! += weight * (p1[2] - p0[2]) / segLen;
    }
  }

  ball(centreM: Vector3, radiiM: Vector3, tag = 0, tipM = 0): void {
    const minRad = Math.min(...radiiM);
    this.part(
      [centreM[0] - radiiM[0], centreM[1] - radiiM[1], centreM[2] - radiiM[2]],
      [centreM[0] + radiiM[0], centreM[1] + radiiM[1], centreM[2] + radiiM[2]],
      (x, y, z, out) => {
        const ax = (x - centreM[0]) / radiiM[0];
        const ay = (y - centreM[1]) / radiiM[1];
        const az = (z - centreM[2]) / radiiM[2];
        const norm = Math.sqrt(ax * ax + ay * ay + az * az);
        const grad = Math.sqrt((ax / radiiM[0]) ** 2 + (ay / radiiM[1]) ** 2 + (az / radiiM[2]) ** 2);
        out.tag = tag;
        out.tipM = tipM;
        return norm < 1e-6 ? -minRad : norm * (norm - 1) / Math.max(grad, 1e-9);
      },
    );
  }

  private distanceAtCell(index: number): number {
    const s = this.sum[index]!;
    return s > 1e-30 ? -this.blendM * Math.log(s) : 70 * this.blendM;
  }

  mesh(options: FieldMeshOptions): { readonly mesh: Mesh; readonly points: SurfacePoint[]; readonly areaM2: number } {
    const { gridSize, cellM } = this;
    const [nx, ny, nz] = gridSize;
    const dist = new Float32Array(this.sum.length);
    const marginM = options.marginM ?? 4 * cellM + 3 * this.blendM;
    const sample: FieldSample = { tipM: 0, tag: 0, dir: [0, 0, 1] };
    const attrs = this.attributes;
    for (let z = 0, i = 0; z < nz; z++) {
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++, i++) {
          let d = this.sum[i]! > 1e-30 ? this.distanceAtCell(i) : 70 * this.blendM;
          if (d >= marginM) {
            dist[i] = d;
            continue;
          }
          const pos: Vector3 = [this.originM[0] + x * cellM, this.originM[1] + y * cellM, this.originM[2] + z * cellM];
          if (options.relief && Math.abs(d) < marginM) {
            const weight = this.sum[i]!;
            sample.tipM = attrs[5 * i]! / weight;
            sample.tag = attrs[5 * i + 1]! / weight;
            d -= options.relief(pos, sample);
          }
          if (options.cut && d < marginM) d = Math.max(d, -options.cut(pos));
          dist[i] = d;
        }
      }
    }

    const vertexIds = new Int32Array(dist.length).fill(-1);
    const positions: number[] = [];
    const cells: number[] = [];
    const corners = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
    const edges: readonly [number, number][] = [
      [0, 1], [2, 3], [4, 5], [6, 7],
      [0, 2], [1, 3], [4, 6], [5, 7],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    for (let z = 0; z < nz - 1; z++) {
      for (let y = 0; y < ny - 1; y++) {
        for (let x = 0; x < nx - 1; x++) {
          const i = (z * ny + y) * nx + x;
          let insideCount = 0;
          for (let q = 0; q < 8; q++) if (dist[i + corners[q]!]! < 0) insideCount++;
          if (insideCount === 0 || insideCount === 8) continue;
          let px = 0;
          let py = 0;
          let pz = 0;
          let crossings = 0;
          for (const [a, b] of edges) {
            const u = dist[i + corners[a]!]!;
            const v = dist[i + corners[b]!]!;
            if ((u < 0) === (v < 0)) continue;
            const t = u / (u - v);
            px += (a & 1) + ((b & 1) - (a & 1)) * t;
            py += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
            pz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
            crossings++;
          }
          vertexIds[i] = positions.length / 3;
          cells.push(i);
          positions.push(
            this.originM[0] + (x + px / crossings) * cellM,
            this.originM[1] + (y + py / crossings) * cellM,
            this.originM[2] + (z + pz / crossings) * cellM,
          );
        }
      }
    }

    const faces: number[] = [];
    const emitQuad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
      const p = vertexIds[a]!;
      const q = vertexIds[b]!;
      const r = vertexIds[c]!;
      const s = vertexIds[d]!;
      if (p < 0 || q < 0 || r < 0 || s < 0) return;
      if (flip) faces.push(p, r, q, p, s, r);
      else faces.push(p, q, r, p, r, s);
    };
    for (const i of cells) {
      const x = i % nx;
      const y = Math.floor(i / nx) % ny;
      const z = Math.floor(i / (nx * ny));
      const inside = dist[i]! < 0;
      if (y > 0 && z > 0 && inside !== (dist[i + 1]! < 0)) emitQuad(i, i - nx, i - nx - nx * ny, i - nx * ny, !inside);
      if (x > 0 && z > 0 && inside !== (dist[i + nx]! < 0)) emitQuad(i, i - nx * ny, i - nx * ny - 1, i - 1, !inside);
      if (x > 0 && y > 0 && inside !== (dist[i + nx * ny]! < 0)) emitQuad(i, i - 1, i - 1 - nx, i - nx, !inside);
    }

    const vertexCount = cells.length;
    const normals = new Float32Array(3 * vertexCount);
    const outMesh = new Mesh();
    const points: SurfacePoint[] = [];
    let areaM2 = 0;
    for (let t = 0; t < faces.length; t += 3) {
      const a = 3 * faces[t]!;
      const b = 3 * faces[t + 1]!;
      const c = 3 * faces[t + 2]!;
      const ux = positions[b]! - positions[a]!;
      const uy = positions[b + 1]! - positions[a + 1]!;
      const uz = positions[b + 2]! - positions[a + 2]!;
      const vx = positions[c]! - positions[a]!;
      const vy = positions[c + 1]! - positions[a + 1]!;
      const vz = positions[c + 2]! - positions[a + 2]!;
      const cx = uy * vz - uz * vy;
      const cy = uz * vx - ux * vz;
      const cz = ux * vy - uy * vx;
      for (const q of [a, b, c]) {
        normals[q]! += cx;
        normals[q + 1]! += cy;
        normals[q + 2]! += cz;
      }
      areaM2 += Math.hypot(cx, cy, cz) / 2;
    }

    const floorM = options.floorM ?? -1e9;
    const mats = new Int32Array(vertexCount);
    for (let v = 0; v < vertexCount; v++) {
      const cell = cells[v]!;
      const weight = this.sum[cell]! || 1e-30;
      const pos: Vector3 = [positions[3 * v]!, positions[3 * v + 1]!, positions[3 * v + 2]!];
      const pt: SurfacePoint = {
        p: pos,
        n: unit([normals[3 * v]!, normals[3 * v + 1]!, normals[3 * v + 2]!]),
        tipM: attrs[5 * cell]! / weight,
        tag: attrs[5 * cell + 1]! / weight,
        dir: unit([attrs[5 * cell + 2]!, attrs[5 * cell + 3]!, attrs[5 * cell + 4]!]),
        radiusM: 0,
      };
      points.push(pt);
      outMesh.vert(pos, pt.n, 0, 0, options.paint(pt));
      mats[v] = options.mat(pt);
    }
    for (let t = 0; t < faces.length; t += 3) {
      const a = faces[t]!;
      const b = faces[t + 1]!;
      const c = faces[t + 2]!;
      if (positions[3 * a + 2]! < floorM && positions[3 * b + 2]! < floorM && positions[3 * c + 2]! < floorM) continue;
      outMesh.tri(a, b, c, mats[a]!);
    }
    return { mesh: outMesh, points, areaM2 };
  }
}

export function spreadSurfacePoints(
  points: readonly SurfacePoint[],
  rng: Rand,
  gapAt: (point: SurfacePoint) => number,
  maxCount = 1e5,
): SurfacePoint[] {
  const maxGap = Math.max(1e-5, points.length ? points.slice(0, 4000).reduce((acc, pt) => Math.max(acc, gapAt(pt)), 0) : 1);
  const hashCell = (x: number, y: number, z: number): number =>
    (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
  const grid = new Map<number, SurfacePoint[]>();
  const order = Uint32Array.from(points.keys());
  const out: SurfacePoint[] = [];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng.u() * (i + 1));
    const tmp = order[i]!;
    order[i] = order[j]!;
    order[j] = tmp;
  }
  for (const idx of order) {
    const pt = points[idx]!;
    const gapM = gapAt(pt);
    if (!(gapM > 0)) continue;
    const cx = Math.floor(pt.p[0] / maxGap);
    const cy = Math.floor(pt.p[1] / maxGap);
    const cz = Math.floor(pt.p[2] / maxGap);
    let clear = true;
    for (let a = -1; a < 2 && clear; a++) {
      for (let b = -1; b < 2 && clear; b++) {
        for (let d = -1; d < 2 && clear; d++) {
          for (const other of grid.get(hashCell(cx + a, cy + b, cz + d)) ?? []) {
            const distSq = (other.p[0] - pt.p[0]) ** 2 + (other.p[1] - pt.p[1]) ** 2 + (other.p[2] - pt.p[2]) ** 2;
            if (distSq < (0.5 * (other.radiusM + gapM)) ** 2) {
              clear = false;
              break;
            }
          }
        }
      }
    }
    if (!clear) continue;
    const placed: SurfacePoint = { ...pt, radiusM: gapM };
    out.push(placed);
    const key = hashCell(cx, cy, cz);
    const bucket = grid.get(key);
    if (bucket) bucket.push(placed);
    else grid.set(key, [placed]);
    if (out.length >= maxCount) break;
  }
  return out;
}

export interface IcoGlobe {
  readonly directions: Vector3[];
  readonly faces: number[];
  readonly neighbours: Int32Array;
}

const ICO_CACHE = new Map<number, IcoGlobe>();

export function icoGlobe(subdivision: number): IcoGlobe {
  const cached = ICO_CACHE.get(subdivision);
  if (cached) return cached;
  const phi = (1 + Math.sqrt(5)) / 2;
  const directions: Vector3[] = ([
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ] as Vector3[]).map(unit);
  let faces = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
    1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
    4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  for (let level = 0; level < subdivision; level++) {
    const midpoints = new Map<number, number>();
    const midpoint = (a: number, b: number): number => {
      const key = Math.min(a, b) * 4e6 + Math.max(a, b);
      let idx = midpoints.get(key);
      if (idx === undefined) {
        idx = directions.length;
        directions.push(unit([
          directions[a]![0] + directions[b]![0],
          directions[a]![1] + directions[b]![1],
          directions[a]![2] + directions[b]![2],
        ]));
        midpoints.set(key, idx);
      }
      return idx;
    };
    const nextFaces: number[] = [];
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i]!;
      const b = faces[i + 1]!;
      const c = faces[i + 2]!;
      const x = midpoint(a, b);
      const y = midpoint(b, c);
      const z = midpoint(c, a);
      nextFaces.push(a, x, z, b, y, x, c, z, y, x, y, z);
    }
    faces = nextFaces;
  }
  const neighbours = new Int32Array(6 * directions.length).fill(-1);
  const link = (a: number, b: number): void => {
    for (let i = 6 * a; i < 6 * a + 6; i++) {
      if (neighbours[i] === b) return;
      if (neighbours[i]! < 0) {
        neighbours[i] = b;
        return;
      }
    }
  };
  for (let i = 0; i < faces.length; i += 3) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      link(faces[i + a]!, faces[i + b]!);
      link(faces[i + b]!, faces[i + a]!);
    }
  }
  for (let i = 0; i < directions.length; i++) {
    if (neighbours[6 * i + 5]! < 0) neighbours[6 * i + 5] = neighbours[6 * i]!;
  }
  const built: IcoGlobe = { directions, faces, neighbours };
  if (subdivision < 8) ICO_CACHE.set(subdivision, built);
  return built;
}

// source: Turing activator-inhibitor reaction-diffusion approximation for brain coral valleys (Budd et al. 2012)
export function valleyMaze(
  neighbours: Int32Array,
  liveMask: Uint8Array,
  valleyWidthM: number,
  edgeM: number,
  seed: number,
  positionOf: (index: number) => Vector3,
): Float32Array {
  const count = neighbours.length / 6;
  let u = new Float32Array(count);
  let v = new Float32Array(count);
  const shortSteps = Math.max(1, Math.round((0.16 * valleyWidthM / edgeM) ** 2 * 2.4));
  const longSteps = Math.max(shortSteps + 2, Math.round((0.33 * valleyWidthM / edgeM) ** 2 * 2.4));
  for (let i = 0; i < count; i++) {
    const p = positionOf(i);
    u[i] = noise(p[0] / valleyWidthM * 1.6, p[1] / valleyWidthM * 1.6, p[2] / valleyWidthM * 1.6, seed);
  }
  const blur = (source: Float32Array, iterations: number): Float32Array => {
    let cur = Float32Array.from(source);
    let next = new Float32Array(count);
    for (let step = 0; step < iterations; step++) {
      for (let i = 0; i < count; i++) {
        if (!liveMask[i]) {
          next[i] = cur[i]!;
          continue;
        }
        const j = 6 * i;
        next[i] = 0.25 * cur[i]! + 0.125 * (
          cur[neighbours[j]!]!
          + cur[neighbours[j + 1]!]!
          + cur[neighbours[j + 2]!]!
          + cur[neighbours[j + 3]!]!
          + cur[neighbours[j + 4]!]!
          + cur[neighbours[j + 5]!]!
        );
      }
      const swap = cur;
      cur = next;
      next = swap;
    }
    return cur;
  };
  for (let iter = 0; iter < 16; iter++) {
    const nearAvg = blur(u, shortSteps);
    const farAvg = blur(nearAvg, longSteps - shortSteps);
    for (let i = 0; i < count; i++) v[i] = Math.tanh(9 * (nearAvg[i]! - farAvg[i]!));
    const swap = u;
    u = v;
    v = swap;
  }
  return blur(u, Math.max(1, shortSteps >> 1));
}

export const sideTangent = (normal: Vector3, direction: Vector3): Vector3 => {
  const tangent = cross(normal, direction);
  return Math.hypot(tangent[0], tangent[1], tangent[2]) > 1e-3 ? unit(tangent) : basis(normal)[0];
};

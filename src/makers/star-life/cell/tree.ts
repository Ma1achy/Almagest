import type { Copy, Stuff } from './hunter';
import type { Glow, Room } from './rooms';
import type { Mesh } from './shell';

export interface BvhTree {
  readonly nodes: Float32Array;
  readonly order: Uint32Array;
  readonly count: number;
}

// source: 12-bin surface-area-heuristic BVH builder from cloud/star-life tracer.cpp.
const SAH_BINS = 12;

export function build(boxes: Float32Array, itemCount = boxes.length / 6, leafMax = 3): BvhTree {
  const order = Uint32Array.from({ length: itemCount }, (_, i) => i);
  const nodes = new Float32Array(16 * Math.max(1, itemCount));
  const words = new Uint32Array(nodes.buffer);
  const workStack: number[] = [0, 0, itemCount];
  let nodeCount = 1;

  const binCount = new Uint32Array(SAH_BINS);
  const binLow = new Float64Array(3 * SAH_BINS);
  const binHigh = new Float64Array(3 * SAH_BINS);
  const rightCost = new Float64Array(SAH_BINS);
  const nodeLow = [0, 0, 0];
  const nodeHigh = [0, 0, 0];
  const centerLow = [0, 0, 0];
  const centerHigh = [0, 0, 0];
  const sweepLow = [0, 0, 0];
  const sweepHigh = [0, 0, 0];

  const halfArea = (): number => {
    const dx = sweepHigh[0]! - sweepLow[0]!;
    const dy = sweepHigh[1]! - sweepLow[1]!;
    const dz = sweepHigh[2]! - sweepLow[2]!;
    return dx * dy + dy * dz + dz * dx;
  };
  const resetSweep = (): void => {
    for (let axis = 0; axis < 3; axis++) {
      sweepLow[axis] = Infinity;
      sweepHigh[axis] = -Infinity;
    }
  };
  const expandSweep = (bin: number): void => {
    for (let axis = 0; axis < 3; axis++) {
      sweepLow[axis] = Math.min(sweepLow[axis]!, binLow[3 * bin + axis]!);
      sweepHigh[axis] = Math.max(sweepHigh[axis]!, binHigh[3 * bin + axis]!);
    }
  };

  while (workStack.length) {
    const toIdx = workStack.pop()!;
    const fromIdx = workStack.pop()!;
    const selfNode = workStack.pop()!;
    let splitIdx = -1;
    for (let axis = 0; axis < 3; axis++) {
      nodeLow[axis] = centerLow[axis] = Infinity;
      nodeHigh[axis] = centerHigh[axis] = -Infinity;
    }
    for (let i = fromIdx; i < toIdx; i++) {
      const boxBase = 6 * order[i]!;
      for (let axis = 0; axis < 3; axis++) {
        const lo = boxes[boxBase + axis]!;
        const hi = boxes[boxBase + 3 + axis]!;
        const twiceCenter = lo + hi;
        if (lo < nodeLow[axis]!) nodeLow[axis] = lo;
        if (hi > nodeHigh[axis]!) nodeHigh[axis] = hi;
        if (twiceCenter < centerLow[axis]!) centerLow[axis] = twiceCenter;
        if (twiceCenter > centerHigh[axis]!) centerHigh[axis] = twiceCenter;
      }
    }
    if (toIdx - fromIdx > leafMax) {
      let bestCost = Infinity;
      let bestAxis = -1;
      let bestCut = 0;
      for (let axis = 0; axis < 3; axis++) {
        const span = centerHigh[axis]! - centerLow[axis]!;
        if (span < 1e-9) continue;
        binCount.fill(0);
        binLow.fill(Infinity);
        binHigh.fill(-Infinity);
        for (let i = fromIdx; i < toIdx; i++) {
          const boxBase = 6 * order[i]!;
          const bin = Math.min(SAH_BINS - 1, Math.trunc((boxes[boxBase + axis]! + boxes[boxBase + 3 + axis]! - centerLow[axis]!) / span * SAH_BINS));
          binCount[bin]!++;
          for (let k = 0; k < 3; k++) {
            if (boxes[boxBase + k]! < binLow[3 * bin + k]!) binLow[3 * bin + k] = boxes[boxBase + k]!;
            if (boxes[boxBase + 3 + k]! > binHigh[3 * bin + k]!) binHigh[3 * bin + k] = boxes[boxBase + 3 + k]!;
          }
        }
        resetSweep();
        let rightItems = 0;
        for (let bin = SAH_BINS - 1; bin > 0; bin--) {
          if (binCount[bin]) {
            expandSweep(bin);
            rightItems += binCount[bin]!;
          }
          rightCost[bin] = rightItems ? rightItems * halfArea() : -1;
        }
        resetSweep();
        let leftItems = 0;
        for (let cut = 1; cut < SAH_BINS; cut++) {
          if (binCount[cut - 1]) {
            expandSweep(cut - 1);
            leftItems += binCount[cut - 1]!;
          }
          if (!leftItems || rightCost[cut]! < 0) continue;
          const cost = leftItems * halfArea() + rightCost[cut]!;
          if (cost < bestCost) {
            bestCost = cost;
            bestAxis = axis;
            bestCut = cut;
          }
        }
      }
      if (bestAxis >= 0) {
        const span = centerHigh[bestAxis]! - centerLow[bestAxis]!;
        let left = fromIdx;
        let right = toIdx - 1;
        while (left <= right) {
          const boxBase = 6 * order[left]!;
          const bin = Math.min(
            SAH_BINS - 1,
            Math.trunc((boxes[boxBase + bestAxis]! + boxes[boxBase + 3 + bestAxis]! - centerLow[bestAxis]!) / span * SAH_BINS),
          );
          if (bin < bestCut) {
            left++;
          } else {
            const tmp = order[left]!;
            order[left] = order[right]!;
            order[right--] = tmp;
          }
        }
        splitIdx = left;
      }
      if (!(splitIdx > fromIdx && splitIdx < toIdx)) splitIdx = (fromIdx + toIdx) >> 1;
    }
    nodes.set(nodeLow, 8 * selfNode);
    nodes.set(nodeHigh, 8 * selfNode + 4);
    if (splitIdx < 0) {
      words[8 * selfNode + 3] = fromIdx;
      words[8 * selfNode + 7] = toIdx - fromIdx;
    } else {
      words[8 * selfNode + 3] = nodeCount;
      words[8 * selfNode + 7] = 0;
      workStack.push(nodeCount, fromIdx, splitIdx, nodeCount + 1, splitIdx, toIdx);
      nodeCount += 2;
    }
  }
  return { nodes: nodes.slice(0, 8 * nodeCount), order, count: nodeCount };
}

const UINT16_MAX = 2 ** 16 - 1;

// source: Cigolle et al. 2014 octahedral unit-vector encoding into two 16-bit unsigned integers.
function encodeOctahedralNormal(nx: number, ny: number, nz: number): number {
  const l1Norm = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1;
  let u = nx / l1Norm;
  let v = ny / l1Norm;
  if (nz < 0) {
    const foldedU = (1 - Math.abs(v)) * (u < 0 ? -1 : 1);
    const foldedV = (1 - Math.abs(u)) * (v < 0 ? -1 : 1);
    u = foldedU;
    v = foldedV;
  }
  return (Math.round((u * 0.5 + 0.5) * UINT16_MAX) | (Math.round((v * 0.5 + 0.5) * UINT16_MAX) << 16)) >>> 0;
}

export interface Laid {
  readonly nodes: Float32Array<ArrayBuffer>;
  readonly corners: Float32Array<ArrayBuffer>;
  readonly tris: Uint32Array<ArrayBuffer>;
  readonly rows: Float32Array<ArrayBuffer>;
  readonly copies: number;
  readonly stuffs: number;
  readonly glows: number;
  readonly deep: number;
  readonly low: number[];
  readonly high: number[];
}

interface LaidKind {
  readonly tree: BvhTree;
  readonly corners: Float32Array;
  readonly tris: Uint32Array;
  readonly vertexCount: number;
}

function layMeshKind(mesh: Mesh): LaidKind {
  const triCount = mesh.t.length / 3;
  const rawVerts = mesh.p.length / 3;
  const normals = new Float32Array(3 * rawVerts);
  const triBoxes = new Float32Array(6 * triCount);
  const pos = mesh.p;
  const tris = mesh.t;

  for (let i = 0; i < triCount; i++) {
    const iA = 3 * tris[3 * i]!;
    const iB = 3 * tris[3 * i + 1]!;
    const iC = 3 * tris[3 * i + 2]!;
    const ux = pos[iB]! - pos[iA]!;
    const uy = pos[iB + 1]! - pos[iA + 1]!;
    const uz = pos[iB + 2]! - pos[iA + 2]!;
    const vx = pos[iC]! - pos[iA]!;
    const vy = pos[iC + 1]! - pos[iA + 1]!;
    const vz = pos[iC + 2]! - pos[iA + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const vertOffset of [iA, iB, iC]) {
      normals[vertOffset]! += nx;
      normals[vertOffset + 1]! += ny;
      normals[vertOffset + 2]! += nz;
    }
    for (let axis = 0; axis < 3; axis++) {
      triBoxes[6 * i + axis] = Math.min(pos[iA + axis]!, pos[iB + axis]!, pos[iC + axis]!);
      triBoxes[6 * i + 3 + axis] = Math.max(pos[iA + axis]!, pos[iB + axis]!, pos[iC + axis]!);
    }
  }

  const tree = build(triBoxes);
  const remap = new Int32Array(rawVerts).fill(-1);
  const orderedTris = new Uint32Array(3 * triCount);
  const corners = new Float32Array(8 * rawVerts);
  const cornerWords = new Uint32Array(corners.buffer);
  let activeVerts = 0;
  const quantize16 = (x: number): number => Math.round(Math.min(1, Math.max(0, x)) * UINT16_MAX);

  tree.order.forEach((origTri, sortedIdx) => {
    for (let corner = 0; corner < 3; corner++) {
      const origVert = tris[3 * origTri + corner]!;
      if (remap[origVert]! < 0) {
        remap[origVert] = activeVerts;
        const outOffset = 8 * activeVerts++;
        corners.set([pos[3 * origVert]!, pos[3 * origVert + 1]!, pos[3 * origVert + 2]!, mesh.w[4 * origVert + 2]!], outOffset);
        cornerWords[outOffset + 4] = encodeOctahedralNormal(normals[3 * origVert]!, normals[3 * origVert + 1]!, normals[3 * origVert + 2]!);
        corners[outOffset + 5] = mesh.w[4 * origVert]!;
        cornerWords[outOffset + 6] = (quantize16(mesh.w[4 * origVert + 1]!) | (quantize16(mesh.w[4 * origVert + 3]!) << 16)) >>> 0;
      }
      orderedTris[3 * sortedIdx + corner] = remap[origVert]!;
    }
  });
  return { tree, corners: corners.slice(0, 8 * activeVerts), tris: orderedTris, vertexCount: activeVerts };
}

export function lay(room: Room): Laid {
  const laidKinds = room.kinds.map(layMeshKind);
  const instanceBoxes = new Float32Array(6 * room.copies.length);

  room.copies.forEach((copy, idx) => {
    const rootBounds = laidKinds[copy.kind]!.tree.nodes;
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let corner = 0; corner < 8; corner++) {
      const localCorner = [0, 1, 2].map(axis => rootBounds[axis + ((corner >> axis) & 1 ? 4 : 0)]!);
      for (let axis = 0; axis < 3; axis++) {
        const worldCoord =
          copy.at[axis]! +
          copy.r * (copy.turn[0][axis]! * localCorner[0]! + copy.turn[1][axis]! * localCorner[1]! + copy.turn[2][axis]! * localCorner[2]!);
        low[axis] = Math.min(low[axis]!, worldCoord);
        high[axis] = Math.max(high[axis]!, worldCoord);
      }
    }
    instanceBoxes.set([...low, ...high].map((val, k) => val + (k < 3 ? -1e-4 : 1e-4)), 6 * idx);
  });

  const topTree = build(instanceBoxes, room.copies.length, 1);
  const nodeBase: number[] = [];
  const cornerBase: number[] = [];
  const triBase: number[] = [];
  let totalNodes = topTree.count;
  let totalCorners = 0;
  let totalTris = 0;
  for (const kind of laidKinds) {
    nodeBase.push(totalNodes);
    cornerBase.push(totalCorners);
    triBase.push(totalTris);
    totalNodes += kind.tree.count;
    totalCorners += kind.vertexCount;
    totalTris += kind.tris.length / 3;
  }

  const nodes = new Float32Array(8 * totalNodes);
  const nodeWords = new Uint32Array(nodes.buffer);
  const corners = new Float32Array(8 * totalCorners);
  const tris = new Uint32Array(3 * totalTris);

  nodeWords.set(new Uint32Array(topTree.nodes.buffer), 0);
  laidKinds.forEach((kind, kindIdx) => {
    const kindWords = new Uint32Array(kind.tree.nodes.buffer);
    const baseOffset = 8 * nodeBase[kindIdx]!;
    nodeWords.set(kindWords, baseOffset);
    for (let nodeIdx = 0; nodeIdx < kind.tree.count; nodeIdx++) {
      nodeWords[baseOffset + 8 * nodeIdx + 3]! += nodeWords[baseOffset + 8 * nodeIdx + 7] ? triBase[kindIdx]! : nodeBase[kindIdx]!;
    }
    new Uint32Array(corners.buffer).set(new Uint32Array(kind.corners.buffer), 8 * cornerBase[kindIdx]!);
    tris.set(kind.tris.map(v => v + cornerBase[kindIdx]!), 3 * triBase[kindIdx]!);
  });

  const rows: number[] = [];
  const writeCopy = (copy: Copy): void => {
    rows.push(...copy.at, copy.r, ...copy.turn[0], nodeBase[copy.kind]!, ...copy.turn[1], copy.stuff, ...copy.turn[2], 0);
  };
  topTree.order.forEach(idx => writeCopy(room.copies[idx]!));
  for (const mat of room.stuffs) {
    const s: Stuff = mat;
    rows.push(s.type, s.R0, s.rough, s.vary, s.through, s.ior, s.sig, s.g, ...s.alb, s.bump, ...s.abs, s.bumpk);
  }
  for (const glow of room.glows) {
    const g: Glow = glow;
    rows.push(...g.at, g.r, ...g.rgb, 0);
  }
  const glowBound = (sign: -1 | 1): number[] =>
    [0, 1, 2].map(axis =>
      room.glows.reduce((acc, g) => (sign < 0 ? Math.min(acc, g.at[axis]! - 3 * g.r) : Math.max(acc, g.at[axis]! + 3 * g.r)), -sign * 1e9),
    );

  return {
    nodes,
    corners,
    tris,
    rows: Float32Array.from(rows),
    copies: room.copies.length,
    stuffs: room.stuffs.length,
    glows: room.glows.length,
    deep: room.deep,
    low: glowBound(-1),
    high: glowBound(1),
  };
}

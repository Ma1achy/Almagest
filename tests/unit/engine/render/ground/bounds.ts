import { includeChildBounds, BLOCK_SIDE, BLOCK_CELLS, BLOCKS_PER_PAGE, TEXELS_PER_PAGE, PAGE_TABLE_ENTRIES, PAGE_TABLE_PROBES, pageNameWord, computePageBounds, computeSpherePageBounds, type PageSlotName, type PageBounds } from '../../../../../src/engine/render/ground/bounds';
export { BLOCK_SIDE, BLOCK_CELLS, BLOCKS_PER_PAGE, TEXELS_PER_PAGE, PAGE_TABLE_ENTRIES, PAGE_TABLE_PROBES, pageNameWord, computePageBounds, computeSpherePageBounds, type PageSlotName, type PageBounds };
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import { latticePage } from '../../../../../src/core/random/lattice.twin';
import { SUBSTANCES } from '../../../../../src/core/physics/matter/substances/index';
import { PAINT_UM } from '../../../../../src/core/physics/matter/substances/paint';
import { PAINTED } from '../../../../../src/makers/land/planet-sites/land/paint';
import type { Page } from '../../../../../src/makers/land/planet-sites/land/pack';
import { evalErosionFilter, type ErosionFilterRecord } from './erosion';

function sampleSubstanceBand(um: readonly number[], sent: readonly number[], target: number): number {
  if (target <= um[0]!) return sent[0]!;
  const last = um.length - 1;
  if (target >= um[last]!) return sent[last]!;
  for (let i = 1; i <= last; i++) {
    if (target <= um[i]!) {
      const span = um[i]! - um[i - 1]!;
      const t = span > 0 ? (target - um[i - 1]!) / span : 0;
      return sent[i - 1]! + t * (sent[i]! - sent[i - 1]!);
    }
  }
  return sent[last]!;
}

const SUBSTANCE_RGB_TABLE: readonly (readonly [number, number, number])[] = SUBSTANCES.map(s => [
  sampleSubstanceBand(s.um, s.sent, PAINT_UM[0]),
  sampleSubstanceBand(s.um, s.sent, PAINT_UM[1]),
  sampleSubstanceBand(s.um, s.sent, PAINT_UM[2]),
]);

export const HEAD_WORDS = 16;

export interface LocalSample {
  readonly heightM: number;
  readonly lostSlope2?: number;
  readonly scree?: number;
  readonly turf?: number;
  readonly snow?: number;
  readonly wet?: number;
  readonly rock?: number;
  readonly runoff?: number;
  readonly waterDepthM?: number;
  readonly rubble?: number;
  readonly albedoRgb?: readonly [number, number, number];
  readonly albedoWeight?: number;
  readonly extraRough?: number;
  readonly ice?: number;
  readonly skyAo?: number;
  readonly glowK?: number;
}

export interface PackedAtlas {
  readonly pageCount: number;
  readonly table: Uint32Array<ArrayBuffer>;
  readonly heads: Uint32Array<ArrayBuffer>;
  readonly blocks: Float32Array<ArrayBuffer>;
  readonly heights: Float32Array<ArrayBuffer>;
  readonly attrs: Uint32Array<ArrayBuffer>;
  readonly lowM: number;
  readonly highM: number;
  readonly maxSteep: number;
}

function packUnorm4(a: number, b: number, c: number, d: number): number {
  const q = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return (q(a) | (q(b) << 8) | (q(c) << 16) | (q(d) << 24)) >>> 0;
}

function packSampleAttrs(attrs: Uint32Array, index: number, s: LocalSample): void {
  const ao = index * 4;
  attrs[ao] = packUnorm4(s.scree ?? 0, s.turf ?? 0, s.snow ?? 0, s.wet ?? 0);
  attrs[ao + 1] = packUnorm4(s.rock ?? 0, s.runoff ?? 0, Math.min((s.waterDepthM ?? 0) / 10, 1), s.rubble ?? 0);
  const rgb = s.albedoRgb;
  const aw = s.albedoWeight ?? (rgb ? 1 : 0);
  attrs[ao + 2] = rgb
    ? packUnorm4(Math.sqrt(Math.max(0, rgb[0])), Math.sqrt(Math.max(0, rgb[1])), Math.sqrt(Math.max(0, rgb[2])), aw)
    : 0;
  const roughSqrt = Math.sqrt(Math.max(0, Math.min(1, s.extraRough ?? 0)));
  const glowNorm = s.glowK && s.glowK > 500 ? Math.min(1, (s.glowK - 500) / 1500) : 0;
  attrs[ao + 3] = packUnorm4(roughSqrt, s.ice ?? 0, s.skyAo ?? 1, glowNorm);
}

export interface SpherePageEntry {
  readonly name: PageSlotName;
  readonly page: Page;
}

export function packSphereAtlas(radiusM: number, entries: readonly SpherePageEntry[]): PackedAtlas {
  const count = Math.max(entries.length, 1);
  const table = new Uint32Array(PAGE_TABLE_ENTRIES);
  const heads = new Uint32Array(count * HEAD_WORDS);
  const headFloats = new Float32Array(heads.buffer);
  const blocks = new Float32Array(count * BLOCKS_PER_PAGE * 4);
  const heights = new Float32Array(count * TEXELS_PER_PAGE * 2);
  const attrs = new Uint32Array(count * TEXELS_PER_PAGE * 4);

  let lowM = Infinity;
  let highM = -Infinity;
  let maxSteep = 0;
  const mask = PAGE_TABLE_ENTRIES - 1;

  for (let slot = 0; slot < entries.length; slot++) {
    const { name, page } = entries[slot]!;
    const word = pageNameWord(name);
    const hash = latticePage(word, name.i, name.j, 0);
    for (let k = 0; k < PAGE_TABLE_PROBES; k++) {
      const at = (hash + k) & mask;
      if (!table[at]) {
        table[at] = ((hash & 0xffff0000) | (slot + 1)) >>> 0;
        break;
      }
    }
    const b = computeSpherePageBounds(page, radiusM, name.face, name.level, name.i, name.j);
    const widthM = texelM(radiusM, name.level);
    const hOff = slot * TEXELS_PER_PAGE;
    const bOff = slot * BLOCKS_PER_PAGE;
    const ho = slot * HEAD_WORDS;

    heads[ho] = word >>> 0;
    heads[ho + 1] = name.i >>> 0;
    heads[ho + 2] = name.j >>> 0;
    heads[ho + 3] = (name.level | (1 << 8)) >>> 0;
    headFloats[ho + 4] = page.midM;
    headFloats[ho + 5] = b.lowM;
    headFloats[ho + 6] = b.highM;
    headFloats[ho + 7] = b.maxSteep;
    headFloats[ho + 8] = radiusM;
    headFloats[ho + 9] = name.face;
    headFloats[ho + 10] = 32 * 2 ** name.level;
    headFloats[ho + 11] = widthM;
    heads[ho + 12] = hOff >>> 0;
    heads[ho + 13] = bOff >>> 0;
    heads[ho + 14] = hOff >>> 0;
    heads[ho + 15] = 0xffffffff;

    blocks.set(b.blocks, bOff * 4);
    heights.set(page.height, hOff * 2);
    const isPainted = page.names[0] === PAINTED;
    const hasSubstances = !isPainted && page.names.some(n => n > 0);
    for (let k = 0; k < TEXELS_PER_PAGE; k++) {
      const loose = page.state[4 * k]! / 255;
      const wet = isPainted ? 0 : page.state[4 * k + 1]! / 255;
      const water = page.state[4 * k + 2]! / 255;
      const pebbles = (page.cover[4 * k + 3]! / 255) ** 2;
      const rock = 1 - loose;
      const ao = (hOff + k) * 4;
      attrs[ao] = packUnorm4(loose * 0.5, 0, 0, wet);
      attrs[ao + 1] = packUnorm4(rock, 0, water, pebbles);
      if (isPainted) {
        const sr = page.share[4 * k]! / 255;
        const sg = page.share[4 * k + 1]! / 255;
        const sb = page.share[4 * k + 2]! / 255;
        const skyAo = 1 - page.state[4 * k + 3]! / 255;
        attrs[ao + 2] = packUnorm4(sr, sg, sb, 1);
        attrs[ao + 3] = packUnorm4(Math.sqrt(Math.min(Math.max(page.height[2 * k + 1]!, 0), 1)), 0, skyAo, 0);
      } else if (hasSubstances) {
        let r = 0, g = 0, b = 0, used = 0;
        for (let c = 0; c < 4; c++) {
          const id = page.names[c]!;
          const w = page.share[4 * k + c]! / 255;
          if (id > 0 && w > 0) {
            const rgb = SUBSTANCE_RGB_TABLE[id - 1];
            if (rgb) { r += w * rgb[0]; g += w * rgb[1]; b += w * rgb[2]; used += w; }
          }
        }
        const fifth = page.state[4 * k + 3]! / 255;
        const fifthId = page.names[4] ?? 0;
        if (fifthId > 0 && fifth > 0) {
          const rgb = SUBSTANCE_RGB_TABLE[fifthId - 1];
          if (rgb) { r += fifth * rgb[0]; g += fifth * rgb[1]; b += fifth * rgb[2]; used += fifth; }
        }
        const rem = Math.max(0, 1 - used);
        if (rem > 0 && page.rest.length > 0) {
          for (let q = 0; q < page.rest.length; q++) {
            const w = rem * page.rest[q]!;
            const rgb = SUBSTANCE_RGB_TABLE[q];
            if (rgb && w > 0) { r += w * rgb[0]; g += w * rgb[1]; b += w * rgb[2]; used += w; }
          }
        }
        attrs[ao + 2] = used > 0.01
          ? packUnorm4(Math.sqrt(Math.max(0, r)), Math.sqrt(Math.max(0, g)), Math.sqrt(Math.max(0, b)), 1)
          : 0;
        attrs[ao + 3] = packUnorm4(Math.sqrt(Math.min(Math.max(page.height[2 * k + 1]!, 0), 1)), 0, 1, 0);
      } else {
        attrs[ao + 2] = 0;
        attrs[ao + 3] = packUnorm4(0, 0, 1, 0);
      }
    }
    if (b.lowM < lowM) lowM = b.lowM;
    if (b.highM > highM) highM = b.highM;
    if (b.maxSteep > maxSteep) maxSteep = b.maxSteep;
  }

  if (!entries.length) {
    lowM = 0; highM = 0; maxSteep = 0;
  }
  return { pageCount: entries.length, table, heads, blocks, heights, attrs, lowM, highM, maxSteep };
}

export function buildProceduralSphereAtlas(
  radiusM: number,
  sampleDir: (dir: readonly [number, number, number], texelWidthM: number) => LocalSample,
  level = 0,
  sampleSpherePage?: (face: number, lv: number, i: number, j: number, widthM: number) => readonly LocalSample[],
): PackedAtlas {
  const across = 1 << level;
  const slots: { face: number; level: number; i: number; j: number }[] = [];
  for (let face = 0; face < 6; face++) {
    slots.push({ face, level: 0, i: 0, j: 0 });
    if (level > 0) {
      for (let j = 0; j < across; j++) {
        for (let i = 0; i < across; i++) slots.push({ face, level, i, j });
      }
    }
  }
  const count = slots.length;
  const table = new Uint32Array(PAGE_TABLE_ENTRIES);
  const heads = new Uint32Array(count * HEAD_WORDS);
  const headFloats = new Float32Array(heads.buffer);
  const blocks = new Float32Array(count * BLOCKS_PER_PAGE * 4);
  const heights = new Float32Array(count * TEXELS_PER_PAGE * 2);
  const attrs = new Uint32Array(count * TEXELS_PER_PAGE * 4);
  const mask = PAGE_TABLE_ENTRIES - 1;
  let lowM = Infinity, highM = -Infinity, maxSteep = 0;

  for (let slot = 0; slot < count; slot++) {
    const { face, level: lv, i, j } = slots[slot]!;
    const word = pageNameWord({ ball: 0, face, level: lv, i, j });
    const hash = latticePage(word, i, j, 0);
    for (let k = 0; k < PAGE_TABLE_PROBES; k++) {
      const at = (hash + k) & mask;
      if (!table[at]) {
        table[at] = ((hash & 0xffff0000) | (slot + 1)) >>> 0;
        break;
      }
    }
    const widthM = texelM(radiusM, lv);
    const rawH = new Float32Array(TEXELS_PER_PAGE);
    const rawLost = new Float32Array(TEXELS_PER_PAGE);
    const rawRock = new Float32Array(TEXELS_PER_PAGE);
    const hOff = slot * TEXELS_PER_PAGE;
    const bOff = slot * BLOCKS_PER_PAGE;
    let minH = Infinity, maxH = -Infinity;

    const pageGrid = sampleSpherePage ? sampleSpherePage(face, lv, i, j, widthM) : undefined;
    for (let sy = 0; sy < STORE; sy++) {
      for (let sx = 0; sx < STORE; sx++) {
        const k = sy * STORE + sx;
        const s = pageGrid
          ? pageGrid[k]!
          : sampleDir(direction(face, nodeAt(lv, i * CELLS + sx - 1), nodeAt(lv, j * CELLS + sy - 1)), widthM);
        rawH[k] = s.heightM;
        rawLost[k] = s.lostSlope2 ?? 0;
        rawRock[k] = s.rock ?? 0;
        if (s.heightM < minH) minH = s.heightM;
        if (s.heightM > maxH) maxH = s.heightM;
        packSampleAttrs(attrs, hOff + k, s);
      }
    }
    const midM = Math.fround((minH + maxH) * 0.5);
    const packedH = new Float32Array(TEXELS_PER_PAGE * 2);
    for (let k = 0; k < TEXELS_PER_PAGE; k++) {
      packedH[2 * k] = rawH[k]! - midM;
      packedH[2 * k + 1] = rawLost[k]!;
    }
    const b = computePageBounds(packedH, midM, 2, widthM, (sx, sy) => rawRock[sy * STORE + sx]!);
    const ho = slot * HEAD_WORDS;
    heads[ho] = word >>> 0;
    heads[ho + 1] = i >>> 0;
    heads[ho + 2] = j >>> 0;
    heads[ho + 3] = (lv | (1 << 8)) >>> 0;
    headFloats[ho + 4] = midM;
    headFloats[ho + 5] = b.lowM;
    headFloats[ho + 6] = b.highM;
    headFloats[ho + 7] = b.maxSteep;
    headFloats[ho + 8] = radiusM;
    headFloats[ho + 9] = face;
    headFloats[ho + 10] = 32 * 2 ** lv;
    headFloats[ho + 11] = widthM;
    heads[ho + 12] = hOff >>> 0;
    heads[ho + 13] = bOff >>> 0;
    heads[ho + 14] = hOff >>> 0;
    heads[ho + 15] = 0xffffffff;

    blocks.set(b.blocks, bOff * 4);
    heights.set(packedH, hOff * 2);
    if (b.lowM < lowM) lowM = b.lowM;
    if (b.highM > highM) highM = b.highM;
    if (b.maxSteep > maxSteep) maxSteep = b.maxSteep;
  }
  return { pageCount: count, table, heads, blocks, heights, attrs, lowM, highM, maxSteep };
}

export interface LocalLevelSpec {
  readonly originX: number;
  readonly originY: number;
  readonly spanM: number;
}

export interface LocalQuadtreeCamera {
  readonly eyeM: readonly [number, number, number];
  readonly forward: readonly [number, number, number];
  readonly right: readonly [number, number, number];
  readonly down: readonly [number, number, number];
  readonly focalPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export function buildLocalQuadtreeAtlas(
  originX: number,
  originY: number,
  worldSpanM: number,
  camera: LocalQuadtreeCamera,
  sampleAt: (xM: number, yM: number, texelWidthM: number) => LocalSample,
  options: {
    texelPx?: number;
    maxLevel?: number;
    maxPages?: number;
    erosion?: ErosionFilterRecord;
    samplePage?: (ox: number, oy: number, cellM: number) => readonly LocalSample[];
  } = {},
): PackedAtlas {
  const texelPx = options.texelPx ?? 2.0;
  const maxLevel = options.maxLevel ?? 11;
  const maxPages = options.maxPages ?? 180;
  const halfTanX = (0.58 * camera.widthPx) / Math.max(camera.focalPx, 1);
  const halfTanY = (0.58 * camera.heightPx) / Math.max(camera.focalPx, 1);

  interface Node { level: number; i: number; j: number; score: number }
  const chosen: Node[] = [{ level: 0, i: 0, j: 0, score: 1e9 }];
  const queue: Node[] = [{ level: 0, i: 0, j: 0, score: 1e9 }];

  const evaluateNode = (level: number, i: number, j: number): { visible: boolean; score: number } => {
    const span = worldSpanM / 2 ** level;
    const x0 = originX + i * span;
    const y0 = originY + j * span;
    const x1 = x0 + span;
    const y1 = y0 + span;
    const cx = x0 + 0.5 * span;
    const cy = y0 + 0.5 * span;
    const cellM = span / CELLS;
    const hc = sampleAt(cx, cy, cellM).heightM;
    let zLo = hc;
    let zHi = hc;
    if (level <= 5) {
      for (const py of [y0, y1]) {
        for (const px of [x0, x1]) {
          const h = sampleAt(px, py, cellM).heightM;
          if (h < zLo) zLo = h;
          if (h > zHi) zHi = h;
        }
      }
    }
    const zPad = Math.min(Math.max(span * 0.22, 48), 900);
    zLo -= zPad;
    zHi += zPad;

    const nearX = Math.max(x0, Math.min(x1, camera.eyeM[0])) - camera.eyeM[0];
    const nearY = Math.max(y0, Math.min(y1, camera.eyeM[1])) - camera.eyeM[1];
    const near2d = Math.hypot(nearX, nearY);
    const nearCamera = near2d < span * 0.55;
    if (!nearCamera) {
      let allBehind = true;
      let allLeft = true;
      let allRight = true;
      let allUp = true;
      let allDown = true;
      for (const cz of [zLo, zHi]) {
        for (const py of [y0, y1]) {
          for (const px of [x0, x1]) {
            const vx = px - camera.eyeM[0];
            const vy = py - camera.eyeM[1];
            const vz = cz - camera.eyeM[2];
            const zf = vx * camera.forward[0] + vy * camera.forward[1] + vz * camera.forward[2];
            const xs = vx * camera.right[0] + vy * camera.right[1] + vz * camera.right[2];
            const ys = vx * camera.down[0] + vy * camera.down[1] + vz * camera.down[2];
            const zv = Math.max(zf, 0);
            if (zf > 0.05) allBehind = false;
            if (xs >= -zv * halfTanX - 4) allLeft = false;
            if (xs <= zv * halfTanX + 4) allRight = false;
            if (ys >= -zv * halfTanY - 4) allUp = false;
            if (ys <= zv * halfTanY + 4) allDown = false;
          }
        }
      }
      if (allBehind || allLeft || allRight || allUp || allDown) {
        return { visible: false, score: -1 };
      }
    }
    if (level >= maxLevel) return { visible: true, score: -1 };
    const nearZ = Math.max(zLo, Math.min(zHi, camera.eyeM[2])) - camera.eyeM[2];
    const near = Math.max(Math.hypot(nearX, nearY, nearZ), 0.75);
    const projectedPx = (cellM * camera.focalPx) / near;
    if (projectedPx < texelPx) return { visible: true, score: -1 };
    return { visible: true, score: projectedPx };
  };

  while (queue.length && chosen.length < maxPages) {
    queue.sort((a, b) => b.score - a.score);
    const cur = queue.shift()!;
    if (cur.level === 0 && evaluateNode(0, 0, 0).score < 0) continue;
    const children: Node[] = [];
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const ci = cur.i * 2 + dx;
        const cj = cur.j * 2 + dy;
        const ev = evaluateNode(cur.level + 1, ci, cj);
        if (!ev.visible) continue;
        children.push({ level: cur.level + 1, i: ci, j: cj, score: ev.score });
      }
    }
    children.sort((a, b) => b.score - a.score);
    for (const child of children) {
      if (chosen.length >= maxPages) break;
      chosen.push(child);
      if (child.score > 0) queue.push(child);
    }
  }

  chosen.sort((a, b) => a.level - b.level || a.i - b.i || a.j - b.j);
  const maxActualLevel = chosen.reduce((m, n) => Math.max(m, n.level), 0);
  const count = Math.max(chosen.length, 1);
  const table = new Uint32Array(PAGE_TABLE_ENTRIES);
  const heads = new Uint32Array(count * HEAD_WORDS);
  const headFloats = new Float32Array(heads.buffer);
  const blocks = new Float32Array(count * BLOCKS_PER_PAGE * 4);
  const heights = new Float32Array(count * TEXELS_PER_PAGE * 2);
  const attrs = new Uint32Array(count * TEXELS_PER_PAGE * 4);

  let lowM = Infinity;
  let highM = -Infinity;
  let maxSteep = 0;
  const mask = PAGE_TABLE_ENTRIES - 1;
  const slotMap = new Map<string, number>();

  for (let slot = 0; slot < chosen.length; slot++) {
    const { level, i, j } = chosen[slot]!;
    slotMap.set(`${level}/${i}/${j}`, slot);
    const spanM = worldSpanM / 2 ** level;
    const ox = originX + i * spanM;
    const oy = originY + j * spanM;
    const cellM = spanM / CELLS;
    const word = (level << 11) >>> 0;
    const hash = latticePage(word, i, j, 0);
    for (let k = 0; k < PAGE_TABLE_PROBES; k++) {
      const at = (hash + k) & mask;
      if (!table[at]) {
        table[at] = ((hash & 0xffff0000) | (slot + 1)) >>> 0;
        break;
      }
    }

    const rawH = new Float32Array(TEXELS_PER_PAGE);
    const rawLost = new Float32Array(TEXELS_PER_PAGE);
    const rawRock = new Float32Array(TEXELS_PER_PAGE);
    const rawScree = new Float32Array(TEXELS_PER_PAGE);
    const rawTurf = new Float32Array(TEXELS_PER_PAGE);
    const rawSnow = new Float32Array(TEXELS_PER_PAGE);
    const rawWet = new Float32Array(TEXELS_PER_PAGE);
    const rawRunoff = new Float32Array(TEXELS_PER_PAGE);
    const rawWater = new Float32Array(TEXELS_PER_PAGE);
    const rawRubble = new Float32Array(TEXELS_PER_PAGE);
    const hOff = slot * TEXELS_PER_PAGE;
    const bOff = slot * BLOCKS_PER_PAGE;

    const haloW = STORE + 2;
    const baseH = options.erosion ? new Float32Array(haloW * haloW) : undefined;
    if (baseH) {
      for (let hy = 0; hy < haloW; hy++) {
        const yM = oy + (hy - 2) * cellM;
        for (let hx = 0; hx < haloW; hx++) {
          const xM = ox + (hx - 2) * cellM;
          baseH[hy * haloW + hx] = sampleAt(xM, yM, cellM).heightM;
        }
      }
    }

    let minH = Infinity;
    let maxH = -Infinity;
    const pageGrid = options.samplePage ? options.samplePage(ox, oy, cellM) : undefined;
    for (let sy = 0; sy < STORE; sy++) {
      const yM = oy + (sy - 1) * cellM;
      for (let sx = 0; sx < STORE; sx++) {
        const xM = ox + (sx - 1) * cellM;
        const k = sy * STORE + sx;
        const s = pageGrid ? pageGrid[k]! : sampleAt(xM, yM, cellM);
        let hVal = s.heightM;
        let lostVal = s.lostSlope2 ?? 0;
        let rockVal = s.rock ?? 0;
        let snowVal = s.snow ?? 0;
        let screeVal = s.scree ?? 0;
        let turfVal = s.turf ?? 0;
        let runoffVal = s.runoff ?? 0;

        if (options.erosion && baseH) {
          const ho = (sy + 1) * haloW + (sx + 1);
          const gx = (baseH[ho + 1]! - baseH[ho - 1]!) / Math.max(2 * cellM, 1e-4);
          const gy = (baseH[ho + haloW]! - baseH[ho - haloW]!) / Math.max(2 * cellM, 1e-4);
          const eroded = evalErosionFilter(xM, yM, gx, gy, cellM, options.erosion);
          const waterMask = (s.waterDepthM ?? 0) > 0.05 ? 0 : 1;
          hVal += eroded.deltaM * waterMask;
          lostVal += eroded.lostSlope2 * waterMask;
          if (eroded.ridgeMask > 0.15) {
            const ridgeW = Math.min(1, (eroded.ridgeMask - 0.15) / 0.65) * waterMask;
            rockVal = Math.min(1, rockVal + ridgeW * 0.35 * Math.min(1, Math.hypot(gx, gy) * 1.4));
            snowVal = Math.max(0, snowVal - ridgeW * 0.32 * Math.min(1, Math.hypot(gx, gy) * 1.2));
          } else if (eroded.ridgeMask < -0.15) {
            const gullyW = Math.min(1, (-eroded.ridgeMask - 0.15) / 0.65) * waterMask;
            runoffVal = Math.min(1, runoffVal + gullyW * 0.35);
            screeVal = Math.min(1, screeVal + gullyW * 0.18 * (1 - turfVal));
          }
        }

        rawH[k] = hVal;
        rawLost[k] = lostVal;
        rawRock[k] = rockVal;
        rawScree[k] = screeVal;
        rawTurf[k] = turfVal;
        rawSnow[k] = snowVal;
        rawWet[k] = s.wet ?? 0;
        rawRunoff[k] = runoffVal;
        rawWater[k] = Math.min((s.waterDepthM ?? 0) / 10, 1);
        rawRubble[k] = s.rubble ?? 0;
        if (hVal < minH) minH = hVal;
        if (hVal > maxH) maxH = hVal;
        packSampleAttrs(attrs, hOff + k, {
          ...s,
          scree: rawScree[k]!,
          turf: rawTurf[k]!,
          snow: rawSnow[k]!,
          wet: rawWet[k]!,
          rock: rawRock[k]!,
          runoff: rawRunoff[k]!,
          waterDepthM: rawWater[k]! * 10,
          rubble: rawRubble[k]!,
        });
      }
    }

    const midM = Math.fround((minH + maxH) * 0.5);
    const packedH = new Float32Array(TEXELS_PER_PAGE * 2);
    for (let k = 0; k < TEXELS_PER_PAGE; k++) {
      packedH[2 * k] = rawH[k]! - midM;
      packedH[2 * k + 1] = rawLost[k]!;
    }
    const b = computePageBounds(packedH, midM, 2, cellM, (sx, sy) => rawRock[sy * STORE + sx]!);
    const parentSlot = level > 0 ? (slotMap.get(`${level - 1}/${i >> 1}/${j >> 1}`) ?? 0xffffffff) : 0xffffffff;

    const ho = slot * HEAD_WORDS;
    heads[ho] = word;
    heads[ho + 1] = i >>> 0;
    heads[ho + 2] = j >>> 0;
    heads[ho + 3] = (level | (2 << 8) | (maxActualLevel << 16)) >>> 0;
    headFloats[ho + 4] = midM;
    headFloats[ho + 5] = b.lowM;
    headFloats[ho + 6] = b.highM;
    headFloats[ho + 7] = b.maxSteep;
    headFloats[ho + 8] = ox;
    headFloats[ho + 9] = oy;
    headFloats[ho + 10] = spanM;
    headFloats[ho + 11] = cellM;
    heads[ho + 12] = hOff >>> 0;
    heads[ho + 13] = bOff >>> 0;
    heads[ho + 14] = hOff >>> 0;
    heads[ho + 15] = parentSlot >>> 0;

    blocks.set(b.blocks, bOff * 4);
    heights.set(packedH, hOff * 2);
    if (b.lowM < lowM) lowM = b.lowM;
    if (b.highM > highM) highM = b.highM;
    if (b.maxSteep > maxSteep) maxSteep = b.maxSteep;
  }

  for (let slot = chosen.length - 1; slot >= 1; slot--) {
    const ho = slot * HEAD_WORDS;
    const pSlot = heads[ho + 15]!;
    if (pSlot === 0xffffffff || pSlot >= chosen.length) continue;
    const pho = pSlot * HEAD_WORDS;
    includeChildBounds(headFloats.subarray(pho + 5), blocks.subarray(4 * heads[pho + 13]!),
      headFloats.subarray(ho + 5), blocks.subarray(4 * heads[ho + 13]!), chosen[slot]!.i, chosen[slot]!.j);
  }

  return { pageCount: chosen.length, table, heads, blocks, heights, attrs, lowM, highM, maxSteep };
}

export function buildLocalAtlas(
  levels: readonly LocalLevelSpec[],
  sampleAt: (xM: number, yM: number, texelWidthM: number) => LocalSample,
): PackedAtlas {
  const count = Math.max(levels.length, 1);
  const table = new Uint32Array(PAGE_TABLE_ENTRIES);
  const heads = new Uint32Array(count * HEAD_WORDS);
  const headFloats = new Float32Array(heads.buffer);
  const blocks = new Float32Array(count * BLOCKS_PER_PAGE * 4);
  const heights = new Float32Array(count * TEXELS_PER_PAGE * 2);
  const attrs = new Uint32Array(count * TEXELS_PER_PAGE * 4);

  let lowM = Infinity;
  let highM = -Infinity;
  let maxSteep = 0;

  for (let slot = 0; slot < levels.length; slot++) {
    const spec = levels[slot]!;
    const cellM = spec.spanM / CELLS;
    const rawH = new Float32Array(TEXELS_PER_PAGE);
    const rawLost = new Float32Array(TEXELS_PER_PAGE);
    const rawRock = new Float32Array(TEXELS_PER_PAGE);
    const hOff = slot * TEXELS_PER_PAGE;
    const bOff = slot * BLOCKS_PER_PAGE;

    let minH = Infinity;
    let maxH = -Infinity;
    for (let sy = 0; sy < STORE; sy++) {
      const yM = spec.originY + (sy - 1) * cellM;
      for (let sx = 0; sx < STORE; sx++) {
        const xM = spec.originX + (sx - 1) * cellM;
        const k = sy * STORE + sx;
        const s = sampleAt(xM, yM, cellM);
        rawH[k] = s.heightM;
        rawLost[k] = s.lostSlope2 ?? 0;
        rawRock[k] = s.rock ?? 0;
        if (s.heightM < minH) minH = s.heightM;
        if (s.heightM > maxH) maxH = s.heightM;
        packSampleAttrs(attrs, hOff + k, s);
      }
    }

    const midM = Math.fround((minH + maxH) * 0.5);
    const packedH = new Float32Array(TEXELS_PER_PAGE * 2);
    for (let k = 0; k < TEXELS_PER_PAGE; k++) {
      packedH[2 * k] = rawH[k]! - midM;
      packedH[2 * k + 1] = rawLost[k]!;
    }
    const b = computePageBounds(packedH, midM, 2, cellM, (sx, sy) => rawRock[sy * STORE + sx]!);

    const ho = slot * HEAD_WORDS;
    heads[ho] = slot >>> 0;
    heads[ho + 1] = 0;
    heads[ho + 2] = 0;
    heads[ho + 3] = slot >>> 0;
    headFloats[ho + 4] = midM;
    headFloats[ho + 5] = b.lowM;
    headFloats[ho + 6] = b.highM;
    headFloats[ho + 7] = b.maxSteep;
    headFloats[ho + 8] = spec.originX;
    headFloats[ho + 9] = spec.originY;
    headFloats[ho + 10] = spec.spanM;
    headFloats[ho + 11] = cellM;
    heads[ho + 12] = hOff >>> 0;
    heads[ho + 13] = bOff >>> 0;
    heads[ho + 14] = hOff >>> 0;
    heads[ho + 15] = slot + 1 < levels.length ? (slot + 1) >>> 0 : 0xffffffff;

    blocks.set(b.blocks, bOff * 4);
    heights.set(packedH, hOff * 2);
    if (b.lowM < lowM) lowM = b.lowM;
    if (b.highM > highM) highM = b.highM;
    if (b.maxSteep > maxSteep) maxSteep = b.maxSteep;
  }

  if (!levels.length) {
    lowM = 0; highM = 0; maxSteep = 0;
  }
  return { pageCount: levels.length, table, heads, blocks, heights, attrs, lowM, highM, maxSteep };
}

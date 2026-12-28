import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { DEEPEST } from '../../../universe/catalogue/hosts';
import { lightBits, EMERGE_SHAPE_BIT } from '../../run/level/growth';
import { haloStrength, packFormColour, lightStrength, mixFormColour } from './colour';
import { Shape } from '../debug-picture/scene';
import type { WebNode, WebTree } from './tree';
import { mpcToMetres } from '../../simulate/web/entries';
import { KIND_COUNT, type Moments, addGalaxyMoment, emptyMoments, subMomentsOf } from '../../simulate/web/moments';

export const MARK_STRIDE = 12;
export const DIRECT_LEAF_MAX = 24;
// source: flat.wgsl Mark.shape bit 3 (8u) flags emerging web marks; bits 0..2 hold Shape

interface SummaryMark {
  readonly subIdx: number;
  readonly count: number;
  readonly middleMpc: Vec3;
  readonly spreadMpc: number;
  readonly summedLightSun: number;
  readonly colour: number;
  readonly sizePx: number;
}

export interface BuiltMarks {
  readonly words: Uint32Array<ArrayBuffer>;
  readonly markCount: number;
  readonly standsFor: number;
  readonly summedLightSun: number;
  readonly counts: Uint32Array;
  readonly summaries: readonly SummaryMark[];
  spaceIndex: number;
}

export function membersOf(node: WebNode): number[] {
  const indices: number[] = [], stack: WebNode[] = [node];
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur.level === DEEPEST) for (const g of cur.own!) indices.push(g);
    else for (const c of cur.children) stack.push(c);
  }
  return indices;
}

export class CellMarks {
  constructor(
    private readonly tree: WebTree,
    private readonly writeGrowth: (floats: Float32Array, words: Uint32Array, at: number, g: number) => void,
  ) {}

  private ensureParentPlaces(node: WebNode) {
    const { parent } = node;
    if (!parent || parent.moments.count <= DIRECT_LEAF_MAX) return;
    if (!parent.subPlaces) this.buildClosedMarks(parent, 0);
  }

  private parentOriginForGalaxy(node: WebNode, g: number, resolved: boolean): [number, number, number, number] {
    if (resolved) {
      if (!node.subPlaces) this.buildClosedMarks(node, 0);
      if (node.topSet?.has(g)) return [this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, 0];
      const s = this.tree.sub12[g]!, places = node.subPlaces!;
      if (places && places[4 * s + 3]! > 0) {
        return [places[4 * s]!, places[4 * s + 1]!, places[4 * s + 2]!, mpcToMetres(node.errorMpc)];
      }
      return [this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, 0];
    }
    const { parent } = node;
    if (!parent || parent.moments.count <= DIRECT_LEAF_MAX) return [this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, 0];
    this.ensureParentPlaces(node);
    if (parent.topSet?.has(g)) return [this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, 0];
    const ps = this.tree.subIndexIn(parent, g), places = parent.subPlaces;
    if (places && places[4 * ps + 3]! > 0) {
      return [places[4 * ps]!, places[4 * ps + 1]!, places[4 * ps + 2]!, mpcToMetres(parent.errorMpc)];
    }
    return [this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, 0];
  }

  private parentOriginForSub(node: WebNode, subIdx: number, ownMpc: Vec3): [number, number, number, number] {
    const { parent } = node;
    if (!parent || parent.moments.count <= DIRECT_LEAF_MAX) return [ownMpc[0], ownMpc[1], ownMpc[2], 0];
    this.ensureParentPlaces(node);
    const childOctX = (node.cell[0] & 1) * 2 + (((subIdx >> 4) & 3) >> 1);
    const childOctY = (node.cell[1] & 1) * 2 + (((subIdx >> 2) & 3) >> 1);
    const childOctZ = (node.cell[2] & 1) * 2 + ((subIdx & 3) >> 1);
    const ps = (childOctX << 4) | (childOctY << 2) | childOctZ;
    const places = parent.subPlaces;
    if (places && places[4 * ps + 3]! > 0) {
      return [places[4 * ps]!, places[4 * ps + 1]!, places[4 * ps + 2]!, mpcToMetres(parent.errorMpc)];
    }
    return [ownMpc[0], ownMpc[1], ownMpc[2], 0];
  }

  private writeMark(
    floats: Float32Array, words: Uint32Array, at: number, spaceIndex: number,
    xMpc: number, yMpc: number, zMpc: number, colour: number, sizePx: number, leastPx: number,
    shape: number, lightSun: number, parentX: number, parentY: number, parentZ: number, parentErrorM: number,
  ) {
    const scale = 1 / this.tree.unitMpc, light = this.tree.style === 'neighbours' ? 0 : lightBits(lightSun);
    const x = xMpc * scale, y = yMpc * scale, z = zMpc * scale;
    const hx = Math.fround(x), hy = Math.fround(y), hz = Math.fround(z);
    floats[at] = hx; floats[at + 1] = hy; floats[at + 2] = hz;
    words[at + 3] = colour >>> 0;
    if (parentErrorM > 0 && (parentX !== xMpc || parentY !== yMpc || parentZ !== zMpc)) {
      floats[at + 4] = Math.fround(parentX * scale - hx);
      floats[at + 5] = Math.fround(parentY * scale - hy);
      floats[at + 6] = Math.fround(parentZ * scale - hz);
      words[at + 7] = spaceIndex;
      floats[at + 8] = sizePx;
      floats[at + 9] = leastPx;
      words[at + 10] = (shape | light | EMERGE_SHAPE_BIT) >>> 0;
      floats[at + 11] = parentErrorM;
    } else {
      floats[at + 4] = Math.fround(x - hx);
      floats[at + 5] = Math.fround(y - hy);
      floats[at + 6] = Math.fround(z - hz);
      words[at + 7] = spaceIndex;
      floats[at + 8] = sizePx;
      floats[at + 9] = leastPx;
      words[at + 10] = (shape | light) >>> 0;
      floats[at + 11] = 0;
    }
  }

  private singleGalaxyStyle(g: number): [number, number, number, number] {
    if (this.tree.style === 'neighbours') return [0xff84d6ff, 4, 2, Shape.diamond];
    const strength = haloStrength(this.tree.haloMassSun[g]!);
    const px = 1 + 1.2 * strength;
    return [packFormColour(this.tree.form[g]!, strength), px, px, Shape.square];
  }

  buildDirectMarks(node: WebNode, spaceIndex: number, resolved: boolean): BuiltMarks {
    const indices = membersOf(node);
    const markCount = indices.length;
    const words = new Uint32Array(markCount * MARK_STRIDE);
    const floats = new Float32Array(words.buffer);
    const counts = new Uint32Array(markCount).fill(1);
    let summedLightSun = 0;
    for (let i = 0; i < markCount; i++) {
      const g = indices[i]!;
      summedLightSun += this.tree.lightSun[g]!;
      const [colour, sizePx, leastPx, shape] = this.singleGalaxyStyle(g);
      const [px, py, pz, pErr] = this.parentOriginForGalaxy(node, g, resolved);
      this.writeMark(floats, words, i * MARK_STRIDE, spaceIndex,
        this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, colour, sizePx, leastPx, shape, this.tree.lightSun[g]!, px, py, pz, pErr);
      this.writeGrowth(floats, words, i * MARK_STRIDE, g);
    }
    return { words, markCount, standsFor: markCount, summedLightSun, counts, summaries: [], spaceIndex };
  }

  buildClosedMarks(node: WebNode, spaceIndex: number): BuiltMarks {
    if (node.moments.count <= DIRECT_LEAF_MAX) {
      return node.closedMarks = this.buildDirectMarks(node, spaceIndex, false);
    }
    const topSet = node.topSet ??= new Set<number>(node.top);
    const grid = subMomentsOf(node);
    const subTop = new Map<number, Moments>();
    for (let i = 0; i < node.top.length; i++) {
      const g = node.top[i]!, s = this.tree.subIndexIn(node, g);
      let acc = subTop.get(s);
      if (!acc) subTop.set(s, acc = emptyMoments());
      addGalaxyMoment(acc, this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, this.tree.lightSun[g]!, this.tree.form[g]!);
    }

    const subPlaces = new Float64Array(64 * 4);
    const summaries: SummaryMark[] = [];
    const restForms = new Float64Array(KIND_COUNT);

    for (let s = 0; s < 64; s++) {
      const m = grid[s];
      if (!m || !m.count) continue;
      const sub = subTop.get(s);
      const restCount = m.count - (sub?.count ?? 0);
      if (restCount <= 0) continue;
      const restLight = Math.max(1e-9, m.light - (sub?.light ?? 0));
      const mx = (m.lx - (sub?.lx ?? 0)) / restLight;
      const my = (m.ly - (sub?.ly ?? 0)) / restLight;
      const mz = (m.lz - (sub?.lz ?? 0)) / restLight;
      const meanSq = (m.lSq - (sub?.lSq ?? 0)) / restLight;
      const spreadMpc = restCount > 1 ? Math.sqrt(Math.max(0, (meanSq - (mx * mx + my * my + mz * mz)) / 3)) : 0;
      let formSum = 0;
      for (let f = 0; f < KIND_COUNT; f++) {
        const v = Math.max(0, m.forms[f]! - (sub?.forms[f] ?? 0));
        restForms[f] = v;
        formSum += v;
      }
      const strength = lightStrength(restLight);
      const colour = this.tree.style === 'neighbours' ? 0xff84d6ff : mixFormColour(restForms, formSum, strength);
      // source: flight-marks.ts single-mark range [1..2.2 px], growing gently by log count up to 3.2 px without solid blocks
      const sizePx = this.tree.style === 'neighbours' ? 4 : Math.min(3.2, 1 + 1.2 * strength + 0.18 * Math.log2(restCount));
      subPlaces[4 * s] = mx;
      subPlaces[4 * s + 1] = my;
      subPlaces[4 * s + 2] = mz;
      subPlaces[4 * s + 3] = restCount;
      summaries.push({
        subIdx: s, count: restCount, middleMpc: [mx, my, mz], spreadMpc,
        summedLightSun: restLight, colour, sizePx,
      });
    }
    node.subPlaces = subPlaces;

    const markCount = node.top.length + summaries.length;
    const words = new Uint32Array(markCount * MARK_STRIDE);
    const floats = new Float32Array(words.buffer);
    const counts = new Uint32Array(markCount);
    let standsFor = 0, summedLightSun = 0, idx = 0;

    for (let i = 0; i < node.top.length; i++, idx++) {
      const g = node.top[i]!;
      counts[idx] = 1;
      standsFor += 1;
      summedLightSun += this.tree.lightSun[g]!;
      const [colour, sizePx, leastPx, shape] = this.singleGalaxyStyle(g);
      const [px, py, pz, pErr] = this.parentOriginForGalaxy(node, g, false);
      this.writeMark(floats, words, idx * MARK_STRIDE, spaceIndex,
        this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, colour, sizePx, leastPx, shape, this.tree.lightSun[g]!, px, py, pz, pErr);
      this.writeGrowth(floats, words, idx * MARK_STRIDE, g);
    }

    const shape = this.tree.style === 'neighbours' ? Shape.diamond : Shape.square;
    for (const s of summaries) {
      counts[idx] = s.count;
      standsFor += s.count;
      summedLightSun += s.summedLightSun;
      const leastPx = this.tree.style === 'neighbours' ? 2 : s.sizePx;
      const [px, py, pz, pErr] = this.parentOriginForSub(node, s.subIdx, s.middleMpc);
      this.writeMark(floats, words, idx * MARK_STRIDE, spaceIndex,
        s.middleMpc[0], s.middleMpc[1], s.middleMpc[2], s.colour, s.sizePx, leastPx, shape, s.summedLightSun, px, py, pz, pErr);
      idx++;
    }
    void topSet;
    return node.closedMarks = { words, markCount, standsFor, summedLightSun, counts, summaries, spaceIndex };
  }

}

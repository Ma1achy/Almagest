import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { DEEPEST } from '../../../universe/catalogue/hosts';
import { lightBits } from '../../run/level/growth';
import { haloStrength, packFormColour, lightStrength, mixFormColour } from './colour';
import { Shape } from '../debug-picture/scene';
import type { WebNode, WebTree } from './tree';
import { KIND_COUNT, type Moments, addGalaxyMoment, emptyMoments } from '../../simulate/web/moments';

export const MARK_STRIDE = 12;
export const DIRECT_LEAF_MAX = 24;

export interface CellLight {
  readonly subIdx: number;
  readonly count: number;
  readonly middleMpc: Vec3;
  readonly spreadMpc: number;
  readonly summedLightSun: number;
}

const LIGHT_ROW = 7;
export class CellLights implements Iterable<CellLight> {
  constructor(private readonly rows: Float64Array) {}
  get length() { return this.rows.length / LIGHT_ROW; }
  at(i: number): CellLight {
    const row = (k: number) => this.rows[LIGHT_ROW * i + k]!;
    return { subIdx: row(0), count: row(1), middleMpc: [row(2), row(3), row(4)], spreadMpc: row(5), summedLightSun: row(6) };
  }
  *[Symbol.iterator]() { for (let i = 0; i < this.length; i++) yield this.at(i); }
}
const NO_LIGHTS = new CellLights(new Float64Array(0));

export interface BuiltMarks {
  readonly words: Uint32Array<ArrayBuffer>;
  readonly markCount: number;
  readonly standsFor: number;
  readonly summedLightSun: number;
  readonly counts: Uint32Array;
  readonly summaries: CellLights;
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
  constructor(private readonly tree: WebTree) {}

  private writeMark(
    floats: Float32Array, words: Uint32Array, at: number, spaceIndex: number,
    xMpc: number, yMpc: number, zMpc: number, colour: number, sizePx: number, leastPx: number,
    shape: number, lightSun: number,
  ) {
    const scale = 1 / this.tree.unitMpc, light = this.tree.style === 'neighbours' ? 0 : lightBits(lightSun);
    const x = xMpc * scale, y = yMpc * scale, z = zMpc * scale;
    const hx = Math.fround(x), hy = Math.fround(y), hz = Math.fround(z);
    floats[at] = hx; floats[at + 1] = hy; floats[at + 2] = hz;
    words[at + 3] = colour >>> 0;
    floats[at + 4] = Math.fround(x - hx);
    floats[at + 5] = Math.fround(y - hy);
    floats[at + 6] = Math.fround(z - hz);
    words[at + 7] = spaceIndex;
    floats[at + 8] = sizePx;
    floats[at + 9] = leastPx;
    words[at + 10] = (shape | light) >>> 0;
    floats[at + 11] = 0;
  }

  private singleGalaxyStyle(g: number): [number, number, number, number] {
    if (this.tree.style === 'neighbours') return [0xff84d6ff, 4, 2, Shape.diamond];
    const strength = haloStrength(this.tree.haloMassSun[g]!);
    const px = 1 + 1.2 * strength;
    return [packFormColour(this.tree.form[g]!, strength), px, px, Shape.square];
  }

  buildDirectMarks(node: WebNode, spaceIndex: number): BuiltMarks {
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
      this.writeMark(floats, words, i * MARK_STRIDE, spaceIndex,
        this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, colour, sizePx, leastPx, shape, this.tree.lightSun[g]!);
    }
    return { words, markCount, standsFor: markCount, summedLightSun, counts, summaries: NO_LIGHTS, spaceIndex };
  }

  lightIn(node: WebNode): CellLights { return node.closedMarks?.summaries ?? this.lightsOf(node).lights; }

  private lightsOf(node: WebNode) {
    const grid = this.tree.partsOf(node);
    const subTop = new Map<number, Moments>();
    for (let i = 0; i < node.top.length; i++) {
      const g = node.top[i]!, s = this.tree.subIndexIn(node, g);
      let acc = subTop.get(s);
      if (!acc) subTop.set(s, acc = emptyMoments());
      addGalaxyMoment(acc, this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, this.tree.lightSun[g]!, this.tree.form[g]!);
    }

    const rows: number[] = [], forms: Float64Array[] = [];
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
      const rest = new Float64Array(KIND_COUNT);
      for (let f = 0; f < KIND_COUNT; f++) rest[f] = Math.max(0, m.forms[f]! - (sub?.forms[f] ?? 0));
      forms.push(rest);
      rows.push(s, restCount, mx, my, mz, spreadMpc, restLight);
    }
    return { lights: new CellLights(Float64Array.from(rows)), forms };
  }

  buildClosedMarks(node: WebNode, spaceIndex: number): BuiltMarks {
    if (node.moments.count <= DIRECT_LEAF_MAX) return node.closedMarks = this.buildDirectMarks(node, spaceIndex);
    const { lights: summaries, forms } = this.lightsOf(node);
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
      this.writeMark(floats, words, idx * MARK_STRIDE, spaceIndex,
        this.tree.xMpc[g]!, this.tree.yMpc[g]!, this.tree.zMpc[g]!, colour, sizePx, leastPx, shape, this.tree.lightSun[g]!);
    }

    const shape = this.tree.style === 'neighbours' ? Shape.diamond : Shape.square;
    for (let i = 0; i < summaries.length; i++) {
      const s = summaries.at(i), rest = forms[i]!;
      counts[idx] = s.count;
      standsFor += s.count;
      summedLightSun += s.summedLightSun;
      const strength = lightStrength(s.summedLightSun), total = rest.reduce((sum, light) => sum + light, 0);
      const colour = this.tree.style === 'neighbours' ? 0xff84d6ff : mixFormColour(rest, total, strength);
      // source: flight-marks.ts single-mark range [1..2.2 px], growing gently by log count up to 3.2 px without solid blocks
      const sizePx = this.tree.style === 'neighbours' ? 4 : Math.min(3.2, 1 + 1.2 * strength + 0.18 * Math.log2(s.count));
      const leastPx = this.tree.style === 'neighbours' ? 2 : sizePx;
      this.writeMark(floats, words, idx * MARK_STRIDE, spaceIndex,
        s.middleMpc[0], s.middleMpc[1], s.middleMpc[2], colour, sizePx, leastPx, shape, s.summedLightSun);
      idx++;
    }
    return node.closedMarks = { words, markCount, standsFor, summedLightSun, counts, summaries, spaceIndex };
  }
}

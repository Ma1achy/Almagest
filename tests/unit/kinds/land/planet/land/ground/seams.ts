import { CELLS, STORE, axisOf, direction, faceOf, nodeAt, onFace, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { len } from '../../../../../../../src/core/math/vec';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { BOUNDS_WORDS, pageRelief } from '../../../../../../../src/engine/render/ground/relief';
import { COVERED_AT } from '../../../../../../../src/engine/render/matter/surface/soil';
import { SIDE } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import type { PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import type { FlatGround } from '../../../../../../../src/session/things/ground';

// source: OURS, hills of a few kilometres, each finer level adds its own, and the ground of an early stage lies at six tenths of them
export function heightM(R: number, d: Vec3, level: number, stage: number) {
  let h = 0;
  for (let k = 2; k <= level; k++) {
    const wide = 2 ** (2 - k) * 4e5;
    h += .03 * wide * Math.sin((d[0] * 7 + d[1] * 3) * R / wide + k) * Math.cos((d[2] * 5 - d[1] * 4) * R / wide + 2 * k);
  }
  return h * (stage ? 1 : .6);
}

export function pageOf(R: number, { face, level, i, j }: Omit<PageName, 'ball'>, texels: boolean, stage: number) {
  const at = (x: number, y: number) => heightM(R, direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)), level, stage);
  const nodes = Float64Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => at(n % (SIDE + 1) * CELLS / SIDE, Math.floor(n / (SIDE + 1)) * CELLS / SIDE));
  const lowM = Math.min(...nodes), highM = Math.max(...nodes), middleM = (lowM + highM) / 2, height = new Float32Array(2 * STORE * STORE);
  if (texels) for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) height[2 * (y * STORE + x)] = at(x - 1, y - 1) - middleM;
  return { heightM: nodes, lowM, highM, names: ['dust'], shares: new Float32Array(nodes.length).fill(1), waters: new Float32Array(nodes.length),
    ...!stage && { stage: 'coarse' as const }, ...texels && { relief: pageRelief({ height }, SIDE, texelM(R, level)) } };
}

/** How far the ground of two pages lies apart on each line between them, in texels, and where one of them has none. */
export function seamsOf(ground: FlatGround, patches: ReturnType<FlatGround['select']>, R: number, looksAt: (n: number) => boolean = () => true) {
  let looked = 0, worst = 0, where = '', facets = 0, gaps = 0;
  const levels = new Set<number>();
  const drawn = new Map(patches.map(patch => {
    const page = ground.page(patch)!, relief = page.relief!, corner = len(page.pointsM[0]!) - R - relief[BOUNDS_WORDS + STORE + 1]!;
    page.pointsM.forEach((p, n) => { facets = Math.max(facets, Math.abs(len(p) - R - corner - relief[BOUNDS_WORDS + (Math.floor(n / (SIDE + 1)) * CELLS / SIDE + 1) * STORE + n % (SIDE + 1) * CELLS / SIDE + 1]!) / texelM(R, patch.name.level)); });
    const { face, level, i, j } = patch.name;
    levels.add(level);
    return [[face, level, i, j].join('/'), { corner, heights: relief.subarray(BOUNDS_WORDS), gone: patch.edges >> COVERED_AT & 15 }] as const;
  }));
  const on = (d: Vec3) => {
    const { face, u, v } = faceOf(d);
    for (let level = 0; level < 20; level++) {
      const wide = 2 ** level, x = (u + 1) / 2 * wide, y = (v + 1) / 2 * wide, i = Math.min(wide - 1, Math.max(0, Math.floor(x))), j = Math.min(wide - 1, Math.max(0, Math.floor(y)));
      const page = drawn.get([face, level, i, j].join('/')), s = Math.min(1, Math.max(0, x - i)), t = Math.min(1, Math.max(0, y - j));
      if (!page || page.gone >> Number(s >= .5) + 2 * Number(t >= .5) & 1) continue;
      const a = Math.min(CELLS - 1, Math.floor(s * CELLS)), b = Math.min(CELLS - 1, Math.floor(t * CELLS)), p = s * CELLS - a, q = t * CELLS - b, o = (b + 1) * STORE + a + 1, h = page.heights;
      return { h: page.corner + (1 - q) * ((1 - p) * h[o]! + p * h[o + 1]!) + q * ((1 - p) * h[o + STORE]! + p * h[o + STORE + 1]!), level };
    }
    return undefined;
  };
  for (const [n, { name: { face, level, i, j }, edges }] of patches.entries()) {
    if ((edges >> COVERED_AT & 15) === 15 || !looksAt(n)) continue;
    const wide = 2 ** level;
    for (let k = 0; k < 6; k++) for (const [x, y, dx, dy] of [[0, (k + .37) / 6, -1, 0], [1, (k + .37) / 6, 1, 0], [(k + .37) / 6, 0, 0, -1], [(k + .37) / 6, 1, 0, 1]] as const) {
      const near = (sign: number) => { const d = onFace(face, 2 * (i + x) / wide - 1 + sign * 1e-10 * dx, 2 * (j + y) / wide - 1 + sign * 1e-10 * dy); return on(d.map(c => c / Math.abs(d[axisOf(face)]!)) as Vec3); };
      const mine = near(-1), other = near(1);
      if (!mine || !other) { gaps++; continue; }
      looked++;
      const step = Math.abs(mine.h - other.h) / texelM(R, Math.min(mine.level, other.level));
      if (step > worst) { worst = step; where = [face, mine.level, other.level].join(' '); }
    }
  }
  return { looked, worst, where, facets, gaps, levels, on };
}

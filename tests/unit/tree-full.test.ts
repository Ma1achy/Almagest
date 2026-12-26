import { describe, expect, it } from 'vitest';
import { VT_ROOT_MOST, vtCellSize, vtRootLevel } from '../../src/photometric/volume/lattice';
import { VT_EMPTY, VtNodeWord, VT_NODE_WORDS } from '../../src/photometric/volume/layout';
import { VtResidency, type V3, type VtContent } from '../../src/photometric/volume/residency';
import { sumNodes, type SumRegion } from '../../src/photometric/volume/hii-sum';
import { partRegions } from '../../src/photometric/volume/box';
import { uploadNodes } from '../../src/photometric/volume/scene-upload';
import { MAX_NODES, VtTree } from '../../src/photometric/volume/tree';

const box = (half: number, up = half) => ({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0] as V3, aabbLo: [-half, -half, -up] as V3, aabbHi: [half, half, up] as V3,
  rootLevel: vtRootLevel(half, up), maxLevel: 10, kpcPerUnit: 4.7, tableRow: 0, eyeRow: 0 });
/** A disc that wants the finest cells everywhere on its plane. */
const disc: VtContent = { level: () => 8, holds: (lo, e) => lo[2] <= .01 && lo[2] + e >= -.01, full: () => false };
const pool = () => { let n = 0; return { alloc: () => ({ slot: n++, sub: 0, flat: true }), free() { /* Counted nowhere. */ } } as never; };
/** Every place is in a node of the tree whose parents are all there, and each node is whole. */
function sound(t: VtTree) {
  const { first, dims } = t.roots[0]!, seen = new Set<number>(), stack = Array.from({ length: dims[0] * dims[1] * dims[2] }, (_, i) => first + i);
  for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
    expect(seen.has(n)).toBe(false); seen.add(n); expect(n).toBeLessThan(t.room);
    const c = t.word(n, VtNodeWord.child);
    if (c) for (let o = 0; o < 8; o++) { expect(t.level(c + o)).toBe(t.level(n) + 1); stack.push(c + o); }
  }
}

describe('a tree with no room left', () => {
  it('keeps its coarse nodes for all of the picture, leaves the finest out and says how many', () => {
    const look = (room?: number) => {
      const t = new VtTree(room), r = new VtResidency(t, pool(), 10); t.addSystem(box(4));
      const jobs = r.select(0, disc, [{ eye: [0, 0, .5], pix: 1e-3 }]);
      return { t, r, jobs };
    };
    const whole = look(1 << 20), small = look(4000);
    console.log(`wanted ${whole.t.count} nodes, in ${small.t.room}: ${small.t.count}, ${small.t.refused} cells coarse, level ${small.r.stats.maxLevel} of ${whole.r.stats.maxLevel}`);
    expect(whole.t.count).toBeGreaterThan(4000); expect(whole.t.refused).toBe(0);
    expect(small.t.count).toBeLessThanOrEqual(4000); expect(small.t.refused).toBeGreaterThan(0);
    sound(small.t);
    // Coarse before fine: all that the smaller tree holds the larger one holds too, and every place with dust has a brick at some level.
    for (let x = -3.9; x < 4; x += .37) for (let y = -3.9; y < 4; y += .37) {
      const { first, dims, lo, level } = small.t.roots[0]!, e = vtCellSize(level), at = [x, y, 0].map((v, a) => Math.floor(v / e) - lo[a]!);
      let n = first + at[0]! + dims[0] * (at[1]! + dims[1] * at[2]!), held = false;
      for (;;) {
        held ||= !!small.r.slotOf(n);
        const c = small.t.word(n, VtNodeWord.child);
        if (!c) break;
        const b = small.t.box(n), h = b.edge / 2;
        n = c + [x, y, 0].reduce((s, v, a) => s + (v >= b.lo[a]! + h ? 1 << a : 0), 0);
      }
      expect(held).toBe(true);
    }
    // The same view again asks for no more, and what is sent to the card fits.
    const before = small.t.count; small.r.select(0, disc, [{ eye: [0, 0, .5], pix: 1e-3 }]); expect(small.t.count).toBe(before);
    const sent: number[] = [];
    uploadNodes({ writeBuffer: (_: unknown, at: number, __: unknown, ___: number, n: number) => { sent.push(at / 4 + n); } } as never, {} as never, small.t);
    expect(Math.max(...sent)).toBeLessThanOrEqual(4000 * VT_NODE_WORDS);
  });

  it('is no fault to whoever else parts its nodes', () => {
    const t = new VtTree(80); t.addSystem(box(4));
    const regions = Array.from({ length: 40 }, (_, i) => ({ row: i, centre: [Math.cos(i), Math.sin(i), 0] as V3, pc: 4700, system: 0, front: 20, lit: 60, own: 40, giantAt: [0, 0, 0] as V3, giant: 0, giantScale: 1, light: 1, map: 0 })) satisfies SumRegion[];
    const cells = sumNodes(t, regions, () => 4);
    expect(new Set([...cells.values()].flat()).size).toBe(40);
    partRegions(t, 0, disc, regions.map(({ centre: c }) => ({ lo: c.map(x => x - .01) as V3, hi: c.map(x => x + .01) as V3 })));
    expect(t.count).toBeLessThanOrEqual(80); expect(t.refused).toBeGreaterThan(0); sound(t);
    for (let n = 0; n < t.count; n++) if (t.word(n, VtNodeWord.dust) & VT_EMPTY) expect(t.word(n, VtNodeWord.child)).toBe(0);
  });

  it('has a root grid of few cells however tall a box is, and refuses one that has none', () => {
    for (const [half, up] of [[4, 2], [4, 1e6], [4, 1e9], [.5, 300]] as const) {
      const t = new VtTree(); t.addSystem(box(half, up));
      expect(t.count, `${half} by ${up}`).toBeLessThanOrEqual(VT_ROOT_MOST);
    }
    expect(vtRootLevel(4, 2)).toBe(vtRootLevel(4));
    expect(() => new VtTree().addSystem({ ...box(4, 1e6), rootLevel: 0 })).toThrow(/root grid is \d+ by \d+ by \d{5,}/);
    expect(MAX_NODES).toBe(65536);
  });
});

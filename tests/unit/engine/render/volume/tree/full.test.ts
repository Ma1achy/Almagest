import { describe, expect, it } from 'vitest';
import { VT_ROOT_MOST, vtRootLevel } from '../../../../../../src/universe/web/lattice';
import { MAX_NODES, VtTree } from '../../../../../../src/engine/render/volume/tree/index';

type V3 = [number, number, number];
const box = (half: number, up = half) => ({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0] as V3, aabbLo: [-half, -half, -up] as V3, aabbHi: [half, half, up] as V3,
  rootLevel: vtRootLevel(half, up), maxLevel: 10, kpcPerUnit: 4.7, tableRow: 0, eyeRow: 0 });

describe('a tree with no room left', () => {
  it('has a root grid of few cells however tall a box is, and refuses one that has none', () => {
    for (const [half, up] of [[4, 2], [4, 1e6], [4, 1e9], [.5, 300]] as const) {
      const t = new VtTree(); t.addSystem(box(half, up));
      expect(t.count, `${half} by ${up}`).toBeLessThanOrEqual(VT_ROOT_MOST);
    }
    expect(vtRootLevel(4, 2)).toBe(vtRootLevel(4));
    expect(new VtTree().addSystem({ ...box(4, 1e6), rootLevel: 0 })).toMatchObject({ ok: false, error: { kind: 'room', message: expect.stringMatching(/root grid is \d+ by \d+ by \d{5,}/) } });
    expect(MAX_NODES).toBe(65536);
  });
});

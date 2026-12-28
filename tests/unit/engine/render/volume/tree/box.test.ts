import { valueOf } from '../../../../names/value';
import { describe, expect, it } from 'vitest';
import { carriedReach, discReach, partRegions, pointReach, reachOf, together } from '../../../../../../src/engine/render/volume/tree/box';
import { VT_EMPTY, VtNodeWord } from '../../../../../../src/engine/render/volume/layout';
import { VtTree } from '../../../../../../src/engine/render/volume/tree/index';

describe('the box of a galaxy that the march follows a ray through', () => {
  it('takes the farthest of all that is marched, on both sides of the plane', () => {
    expect(together([])).toEqual({ across: 0, up: 0 });
    expect(together([{ across: 5, up: 1.15 }, reachOf([{ lo: [-7, 0, -3], hi: [1, 2, 1] }]), carriedReach({ lo: [-1, -9, 0], hi: [1, 1, 2] })])).toEqual({ across: 9, up: 3 });
    expect(discReach(4, [-1.5, .2], .4)).toEqual({ across: 4, up: 1.9 });
    expect(pointReach([1, -6, 2, 0, 0, 0, -4, 0], 2, 4, .5)).toEqual({ across: 6.5, up: 4.5 });
  });
  it('parts the cells that hold many regions, and marks the new ones without dust', () => {
    const tree = new VtTree(), size = 100, sys = valueOf(tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-size, -size, -size], aabbHi: [size, size, size], rootLevel: -3, maxLevel: 10, kpcPerUnit: 5, tableRow: 0, eyeRow: 0 }));
    const before = tree.count, e = tree.box(0).edge, dusty = (lo: readonly number[], edge: number) => [0, 1, 2].every(a => lo[a]! < 5 && lo[a]! + edge > -5);
    const at = (x: number, y: number, z: number) => ({ lo: [x - .1, y - .1, z - .1] as [number, number, number], hi: [x + .1, y + .1, z + .1] as [number, number, number] });
    const few = Array.from({ length: 4 }, (_, i) => at(.6 * e + i, .6 * e, .6 * e)); partRegions(tree, sys, { holds: dusty }, few); expect(tree.count).toBe(before);
    const many = Array.from({ length: 200 }, (_, i) => at(e * (1.05 + .9 * ((i * .618034) % 1)), e * (.05 + .9 * ((i * .7548777) % 1)), e * (.05 + .9 * ((i * .5698403) % 1)))); partRegions(tree, sys, { holds: dusty }, many); expect(tree.count).toBeGreaterThan(before);
    let most = 0; for (let n = 0; n < tree.count; n++) { const b = tree.box(n); if (n >= before) expect(!!(tree.word(n, VtNodeWord.dust) & VT_EMPTY)).toBe(!dusty(b.lo, b.edge)); if (!tree.word(n, VtNodeWord.child)) most = Math.max(most, many.filter(p => [0, 1, 2].every(a => p.lo[a]! < b.lo[a]! + b.edge && p.hi[a]! > b.lo[a]!)).length); }
    expect(most).toBeLessThanOrEqual(6);
  });
});

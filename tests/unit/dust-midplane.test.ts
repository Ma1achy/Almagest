// The dust pattern belongs to the disc: the same place in the disc (radius,
// azimuth, height above its midplane) keeps its density when the warp changes.
import { expect, test } from 'vitest';
import { VtTwin, VT_DUST, VT_GAMER, type VtSpan, type V3 } from '../../src/photometric/volume/sample-twin';
import { VT_FRAME_ROWS, VtNodeWord } from '../../src/photometric/volume/layout';
import { buildFixture, gasTexel, lcg } from './vt-fixture';

/** The fixture's tilted disc with its pattern on, no prims, and an extra warp (local units) on the midplane. */
function disc(warp: (j: number) => number) {
  const { twin, tree } = buildFixture();
  for (let n = 0; n < tree.count; n++) tree.setWord(n, VtNodeWord.prims, 0);
  const row = 4 * (VT_FRAME_ROWS + 1);
  twin.tables.set([1, 0.2, 10, 1], row);
  return new VtTwin({ ...twin, nodes: tree.nodeBuffer().slice(), gas: { ...twin.gas, texel: (layer, lod, i, j) => {
    const t = gasTexel(layer, lod, i, j);
    return layer % 2 ? [t[0] + warp(j * 2 ** lod), t[1], t[2], t[3]] : t;
  } } });
}

test('a change of warp carries the dust pattern with the disc', () => {
  const flat = disc(() => 0), bent = disc(j => .11 + .06 * Math.sin(2 * Math.PI * j / 64));
  const rnd = lcg(5), phis: number[] = [];
  let fixed = 0;
  for (let i = 0; i < 200; i++) {
    const r = .5 + 1.5 * rnd(), a = 2 * Math.PI * rnd(), height = .08 * (rnd() - .5);
    const x = r * Math.cos(a), y = r * Math.sin(a);
    const at = (t: VtTwin, z: number) => {
      const o = t.toLocal(0, [0, 0, 0]), pl: V3 = [x, y, z];
      const world = t.dirToView(0, [x - o[0], y - o[1], z - o[2]]);
      expect(t.toLocal(0, world)[2]).toBeCloseTo(z, 5);
      const n = t.locate(0, t.rootNode(0, pl), pl, 0);
      return t.vtSample({ n: 1, sys: [0], node: [n] } as unknown as VtSpan, world, 1e-3, VT_DUST | VT_GAMER);
    };
    const mid = (t: VtTwin) => -t.gasDirect(0, [x, y, 0], 1e-3).d;
    const A = at(flat, mid(flat) + height), B = at(bent, mid(bent) + height), C = at(bent, mid(flat) + height);
    phis.push(A.phi[1]!);
    expect(B.phi[1]! / A.phi[1]!).toBeCloseTo(1, 3);
    for (let k = 0; k < 4; k++) expect(B.kappa[k]! / A.kappa[k]!).toBeCloseTo(1, 3);
    if (Math.abs(C.phi[1]! / A.phi[1]! - 1) < .01) fixed++;
  }
  // The pattern is really on, and a fixed point in space does see other gas pass.
  expect(Math.max(...phis) / Math.min(...phis)).toBeGreaterThan(3);
  expect(fixed).toBeLessThan(20);
});

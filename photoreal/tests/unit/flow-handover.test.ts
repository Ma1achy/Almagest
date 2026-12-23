// Between the string of points and the volume (volume/flow.ts flowWeight).
import { expect, it } from 'vitest';
import { FLOW_FAR, FLOW_NEAR, flowWeight, placeFlow } from '../../src/photometric/volume/flow';
import { loadPiece, spec } from './flow-fixture';

it('moves from points to volume without a gap', async () => {
  const { head } = await loadPiece();
  const p = placeFlow(spec, head, 4), length = p.cell * head.dims[0], at = (px: number) => flowWeight(p, head.dims, [p.centre[0] + length * 1000 / px, p.centre[1], p.centre[2]], 1000);
  expect(at(FLOW_FAR * .99).weight).toBe(0);
  expect(at(FLOW_NEAR * 1.01).weight).toBe(1);
  expect(at(50).weight).toBeCloseTo(.5, 6);
  expect(at(50).px).toBeCloseTo(50, 6);
});

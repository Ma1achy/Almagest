/** The jets of a galaxy's nucleus as places: what they say of a piece is what its file says, and the camera's line is the one the piece was lit for. */
import fs from 'node:fs';
import { expect, it } from 'vitest';
import { flowDirection, FLOW_PIECES, placeFlow, readFlow } from '../../src/photometric/volume/flow';
import { FLOW_PLACES, JETS, PLACES } from '../../src/ui/places';
it.each(FLOW_PLACES.flatMap(p => [p.flow.piece, ...(p.also ? [p.also.piece] : [])].map(piece => [p.id, piece, p] as const)))('%s matches its file %s', async (_, piece, p) => {
  expect(Object.keys(FLOW_PIECES)).toContain(piece);
  const b = fs.readFileSync(new URL(`../../src/photometric/physics/data/flow-${piece}.flow`, import.meta.url)), { head } = await readFlow(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  expect(head.dims).toEqual(p.dims); expect(head.cellPc * head.dims[0]).toBeCloseTo(p.flow.lengthPc, 0);
  (head as unknown as { seen: number[] }).seen.forEach((x, i) => expect(x).toBeCloseTo(p.seen[i]!, 5));
  // Back in the frame of the box, also for a mirrored piece, the view runs along `seen`.
  const placed = placeFlow({ ...p.flow, centre: [0, 0, 0] }, p, 10), w = flowDirection(placed, p.seen);
  placed.rows.forEach((r, i) => expect(r[0] * w[0] + r[1] * w[1] + r[2] * w[2]).toBeCloseTo(p.seen[i]!, 5));
}, 60000);
it('has no id twice', () => { const ids = [...PLACES, JETS, ...FLOW_PLACES].map(p => p.id); expect(new Set(ids).size).toBe(ids.length); });

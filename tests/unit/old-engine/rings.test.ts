import { describe, expect, it } from 'vitest';
import { bodyTraceCode } from '../../../src/engine/body/pass';
import { ACROSS, FINE, ringPart, ROOM, RUNGS_HELD, SHEETS, TILTS, WINDOW } from '../../../src/kinds/ring/ring';
import { heights, nearest, rungsFor } from '../../../src/kinds/ring/view';
import { RingBook } from '../../../src/kinds/ring/book';
import { EDGE, HOURS, RADII } from '../../../src/kinds/ring/shade';
import { TILT_ROWS } from '../../../src/kinds/ring/tilted';
import { LOOK, rung, RUNGS } from '../../../src/kinds/ring/table';
import { LAYER_TEXELS } from '../../../src/engine/body/tables';
import { atOnce } from '../../../src/makers/galaxy/slices';
import type { V3 } from '../../../src/core/sunlight';

describe('their rows in the tables of the trace', () => {
  it('lie one after another and are read where they lie', () => {
    const code = bodyTraceCode([ringPart]); ROOM.forEach((r, i) => { expect(r.looks[1] + RUNGS_HELD[1] * r.each).toBe(r.end); expect(r.each * LAYER_TEXELS).toBeGreaterThanOrEqual(4 * ACROSS[i]!); if (i) expect(r.own).toBe(ROOM[i - 1]!.end); });
    expect(WINDOW.common).toBe(ROOM[SHEETS - 1]!.end); expect(WINDOW.each * LAYER_TEXELS).toBeGreaterThanOrEqual(4 * FINE); expect(ringPart.tables).toBe(WINDOW.end + Math.ceil(TILTS * TILT_ROWS * 3 / LAYER_TEXELS)); expect(code).toContain(`array<Tilt, ${TILTS}>`); expect(code).toContain(`array<RingHit, ${SHEETS + 8}>`); expect(ringPart.tables!).toBeLessThanOrEqual(256 - 33);
    expect(code).toContain(`RING_RUNGS = ${RUNGS - 1}.0`); expect(code).toContain(`RING_LOW = ${rung(0)}`); expect(code).toContain(`/ 100.0 * ${EDGE - 1}.0`); expect(code).toContain(`* ${HOURS - 1 - .001}`); expect(code).toContain(`select(${RADII * HOURS}u, 0u, north)`);
    expect(code).toContain(`array<Ring, ${SHEETS}>`);
  });
  it('are finer near the eye, and the same light', async () => {
    const bands = { channels: [[[.6, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, book = await RingBook.make({ inner: 7e7, outer: 1.4e8, depth: 1, ice: 1, seed: 1, like: 'saturn' }, 6.0268e7, { sines: [.3], bands, kelvin: 5772, inv: 1.1, sends: () => [.3, .3, .3] }, [ACROSS[0], ACROSS[1]]);
    const each = 65536 / ACROSS[0], f = atOnce(book.finer(each * 5000, FINE, FINE, [{ face: 0, rung: 20, each: 1, held: 2 }])), whole = book.look(0, 0, 0, 21), S = book.sheets[0]!.sheet;
    expect(f.r0).toBeCloseTo(S.r0 - .5 * S.dr + 5000 * each * S.dr, 9); expect(f.looks[0]).toHaveLength(2);
    for (let k = 0; k < FINE / each; k++) for (let c = 0; c < LOOK; c++) { let m = 0; for (let i = 0; i < each; i++) m += f.looks[0]![1]![(k * each + i) * LOOK + c]! / each; expect(Math.abs(m - whole[(5000 + k) * LOOK + c]!)).toBeLessThan(1e-5); }
  });
  it('are looked for where the eye is near', () => {
    const f = { width: 1000, height: 800, focal: 1000 }, pole: V3 = [0, 0, 1], s = nearest(f, pole, [2, 0, .01], 1.2, 2.3, 1e-3)!;
    expect(s.best).toBeCloseTo(2, 1); expect(s.width).toBeCloseTo(1e-5, 6); expect(s.from).toBeGreaterThan(1.99); expect(s.to).toBeLessThan(2.01); expect(nearest(f, pole, [2, 0, 5], 1.2, 2.3, 1e-3)).toBeNull(); expect(nearest(f, pole, [2, 0, -.01], 1.2, 2.3, 1)).toBeNull();
  });
  it('hold the rungs that the picture needs, and change them no sooner', () => {
    const near = rungsFor(.2, .28, 6); expect(rung(near.rung)).toBeLessThanOrEqual(.2); expect(rung(near.rung + 5 * near.each)).toBeGreaterThanOrEqual(.28); expect(near.each).toBe(1);
    expect(rungsFor(.21, .29, 6, near)).toBe(near); const wide = rungsFor(.004, 1, 6); expect(wide.rung).toBe(0); expect(wide.rung + 5 * wide.each).toBeGreaterThanOrEqual(RUNGS - 1);
    const f = { width: 1600, height: 1000, focal: 4400 }, [low, high] = heights(f, [0, Math.cos(.35), -Math.sin(.35)] as unknown as V3); expect(low).toBeLessThan(Math.sin(.35)); expect(high).toBeGreaterThan(Math.sin(.35)); expect(heights(f, [0, 1, 0])[0]).toBe(.004);
  });
});

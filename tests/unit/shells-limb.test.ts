/**
 * The limb of one view (ADR 0127, `dynAuto`): a shell's overlay windows take their alpha from the
 * camera, and the ink peaks where a meridian crosses the great circle perpendicular to the line of
 * sight.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import {
  LIMB_A_MAX,
  LIMB_WIN_STARTS,
  limbAlphas,
  shellCurves,
  shellParamsOf,
  type LimbGroup,
  type ShellArc,
} from '../../src/sim/shells';
import { rotInv, rotationOf, type Camera } from '../../src/view/camera';

const arcs: ShellArc[] = [{ R: 3, side: 1, open: 1.2 }];
const p = shellParamsOf(presetParams('Shell galaxy', 7, { dynAuto: 1 }));
const groups: LimbGroup[] = [];
const curves = shellCurves(arcs, p, undefined, undefined, true, groups);

const los = (incl: number, az: number) => {
  const cam: Camera = { incl, az, pa: 0, winding: 1, zoom: 1 };
  return rotInv([0, 0, 1], rotationOf(cam));
};
/** the alpha-weighted centre of the lit windows, in points along the meridian */
const centre = (a: number[]) => {
  const w = a.reduce((x, y) => x + y, 0);
  return a.reduce((x, y, q) => x + y * ((LIMB_WIN_STARTS[q] ?? 0) + 10), 0) / Math.max(1e-9, w);
};

describe('the shell limb by view', () => {
  it('draws a stroke and three windows a meridian, the windows 21 points long', () => {
    expect(groups.length).toBe(2);
    expect(curves.length).toBe(8);
    for (const g of groups) {
      expect(curves[g.first - 1]?.pts.length).toBe(41);
      for (let q = 0; q < 3; q++) expect(curves[g.first + q]?.pts.length).toBe(21);
    }
  });

  it('peaks where the meridian is seen edge-on, and moves with the camera', () => {
    const g = groups[0] as LimbGroup;
    const seen = [0, 20, 40, 60, 80].map((az) => centre(limbAlphas(g.pts, los(70, az))));
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(5);
    for (const a of [0, 40, 90, 150].map((az) => limbAlphas(g.pts, los(70, az))))
      for (const x of a) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(LIMB_A_MAX + 1e-9);
      }
  });

  it('is a full-strength limb where the line of sight grazes the meridian, and fainter where it does not', () => {
    const g = groups[0] as LimbGroup;
    // looking along a meridian's point: n·los = 1 there, 0 on the great circle round it
    let best = 0;
    let worst = 1;
    for (let az = 0; az < 360; az += 15)
      for (let incl = 0; incl <= 90; incl += 15) {
        const t = Math.max(...limbAlphas(g.pts, los(incl, az)));
        best = Math.max(best, t);
        worst = Math.min(worst, t);
      }
    expect(best).toBeGreaterThan(0.7 * LIMB_A_MAX);
    expect(worst).toBeLessThan(0.7 * best);
  });
});

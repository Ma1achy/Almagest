import { describe, expect, it } from 'vitest';
import { cameraFocalPx, cameraRotationMatrix, defaultCamera, toUnifiedPinholeCamera } from '../../src/rosse-core/camera';
import { buildFrames, CLOSURE_DEFAULTS, closureAge, extrapolateCamera, pageJoins, sceneReach } from '../../src/photometric/volume/closure';

const at = (n: number) => { const c = defaultCamera(1200, 800); c.azDeg += n * 0.5; c.zoom *= 1.003 ** n; c.panGal[0] += n * 0.01; return c; };
const near = (a: ArrayLike<number>, b: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) expect(a[i]).toBeCloseTo(b[i]!, 6); };

describe('closure pages', () => {
  it('predicts a steady orbit, zoom and pan exactly', () => {
    const p = extrapolateCamera(at(0), at(4), 5), q = at(24);
    near(cameraRotationMatrix(p), cameraRotationMatrix(q));
    near(p.panGal, q.panGal);
    expect(cameraFocalPx(p) / cameraFocalPx(q)).toBeCloseTo(1, 6);
  });
  it('takes the short way round north', () => {
    const a = at(0), b = at(0); a.azDeg = 359; b.azDeg = 1;
    expect(extrapolateCamera(a, b, 1).azDeg % 360).toBeCloseTo(3, 9);
  });
  it('predicts a steady turn of a free camera', () => {
    const turn = (deg: number) => { const c = toUnifiedPinholeCamera(at(0)), h = deg * Math.PI / 360; c.flyQuat = [0, Math.sin(h), 0, Math.cos(h)]; return c; };
    near(cameraRotationMatrix(extrapolateCamera(turn(0), turn(2), 10)), cameraRotationMatrix(turn(22)));
  });
  it('ages faster for a disc seen edge on', () => {
    const o = CLOSURE_DEFAULTS, a = at(0), b = at(2), r = cameraRotationMatrix(a);
    const face = closureAge(a, b, o, [[r[6]!, r[7]!, r[8]!]]), edge = closureAge(a, b, o, [[r[0]!, r[1]!, r[2]!]]);
    expect(closureAge(a, a, o)).toBe(0);
    expect(edge).toBeGreaterThanOrEqual(face);
  });
  it('joins its segments along a disc, or facing the camera when the disc is edge-on', () => {
    const c = at(0), r = [...cameraRotationMatrix(c)], disc = (n: number[], centre = [0, 0, 0]) => ({ rotation: [1, 0, 0, 0, 1, 0, ...n], scale: 1, centre });
    const view = r.slice(6, 9), side = r.slice(0, 3), tip = view.map((x, i) => (x + side[i]!) * Math.SQRT1_2);
    const j = pageJoins(c, [disc(tip.map(x => -x))], 0.1);
    near(j.plane, tip); // turned towards the camera
    expect(j.cuts[0]! - j.cuts[2]!).toBeCloseTo(0.2, 9);
    near(pageJoins(c, [disc(side)], 0.1).plane, view);
    near(pageJoins(c, [disc(tip), disc(tip, view)], 0.1).plane, view); // two discs apart
  });
  it('reaches the light of every disc of a scene', () => {
    const c = at(0); c.panGal = [0, 0, 0];
    const disc = (x: number, scale: number) => ({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale, centre: [x, 0, 0] });
    expect(sceneReach(c, [disc(0, 1), disc(3, 0.5)])).toBeCloseTo(8 * Math.sqrt(3), 6);
    expect(sceneReach(c, [disc(20, 1)])).toBeGreaterThanOrEqual(28);
  });
  it('spreads a page over what is left of the one shown', () => {
    const o = CLOSURE_DEFAULTS, span = Math.floor(1 / closureAge(at(0), at(1), o));
    // Shown from half a span before its camera: a whole span fits.
    expect(buildFrames(span, at(span / 2), n => at(n), o)).toBe(span);
    // Shown at its own camera, then turning twice as fast as before.
    const n = buildFrames(span, at(0), i => at(2 * i), o);
    expect(n).toBeLessThan(span);
    expect(closureAge(at(0), at(2 * n), o)).toBeLessThanOrEqual(1);
    expect(buildFrames(span, at(0), n => at(1000 * n), o)).toBe(1);
  });
  it('is on for distant cameras only', () => { expect(CLOSURE_DEFAULTS.on).toBe(true); expect(CLOSURE_DEFAULTS.inside).toBe(false); });
});

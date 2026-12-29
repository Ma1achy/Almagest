import { describe, expect, it } from 'vitest';
import { cameraFocalPx, cameraRotationMatrix, defaultCamera, toUnifiedPinholeCamera } from '../../src/rosse-core/camera';
import { Atlas, buildFrames, chord, CLOSURE_DEFAULTS, closureAge, closureOptions, extrapolateCamera, framePlan, handOver, moveStart, pageJoins, pairStep, sceneReach } from '../../src/photometric/volume/closure';

const at = (n: number) => { const c = defaultCamera(1200, 800); c.azDeg += n * 0.5; c.zoom *= 1.003 ** n; c.panGal[0] += n * 0.01; return c; };
const near = (a: ArrayLike<number>, b: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) expect(a[i]).toBeCloseTo(b[i]!, 6); };

describe('closure pages', () => {
  it('keeps the defaults for a malformed query', () => {
    for (const q of [null, '', '{', '{"on":', 'yes', 'null', '[1]', '7']) expect(closureOptions(q)).toEqual({});
    expect(closureOptions('0')).toEqual({ on: false });
    expect(closureOptions('1')).toEqual({ on: true });
    expect(closureOptions('{"on":true,"share":0.1}')).toEqual({ on: true, share: 0.1 });
    expect(closureOptions('{"on":"no","margin":-4,"share":1e999,"other":1,"slab":0.1}')).toEqual({ slab: 0.1 });
  });
  it('always has room for the next full page, whatever the heights of those before, and for strips of entering rays', () => {
    // The sizes that once failed, then any others: the page shown, the next one, then the first goes.
    const sizes = [[1538, 970], [1702, 1136], [1702, 1136], [1233, 780]], atlas = new Atlas(1824, 2432, 1704);
    for (let i = 0; i < 200; i++) sizes.push([1704 - (i * 397) % 1300, 1137 - (i * 211) % 900]);
    let shown = atlas.take(1538, 970, 4)!;
    for (const [w, h] of sizes) {
      const side = atlas.take(60, 1137, 4)!, below = atlas.take(1704, 60, 4)!, next = atlas.take(w!, h!, 4)!;
      expect(side && below && next).toBeTruthy();
      for (const b of [shown, side, below]) atlas.free(b);
      shown = next;
    }
  });
  it('predicts a steady orbit, zoom and pan exactly', () => {
    const p = extrapolateCamera(at(0), at(4), 5), q = at(24);
    near(cameraRotationMatrix(p), cameraRotationMatrix(q));
    near(p.panGal, q.panGal);
    expect(cameraFocalPx(p) / cameraFocalPx(q)).toBeCloseTo(1, 6);
  });
  it('leaves still frames out of the speed of a move', () => {
    expect(moveStart([at(0), at(0), at(0)])).toBe(2);
    expect(moveStart([at(0), at(0), at(1), at(2)])).toBe(1);
    expect(moveStart([at(0), at(1), at(2)])).toBe(0);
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
    const j = pageJoins(c, [disc(tip.map(x => -x))], { ...CLOSURE_DEFAULTS, slab: 0.1 });
    near(j.plane, tip); // turned towards the camera
    expect(j.cuts[0]! - j.cuts[2]!).toBeCloseTo(0.2, 9);
    near(pageJoins(c, [disc(side)], { ...CLOSURE_DEFAULTS, slab: 0.1 }).plane, view);
    near(pageJoins(c, [disc(tip), disc(tip, view)], { ...CLOSURE_DEFAULTS, slab: 0.1 }).plane, view); // two discs apart
  });
  it('reaches the light of every disc of a scene', () => {
    const c = at(0); c.panGal = [0, 0, 0];
    const disc = (x: number, scale: number) => ({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale, centre: [x, 0, 0] });
    expect(sceneReach(c, [disc(0, 1), disc(3, 0.5)])).toBeCloseTo(8 * Math.sqrt(3), 6);
    expect(sceneReach(c, [disc(20, 1)])).toBeGreaterThanOrEqual(28);
  });
  it('hands a galaxy over to the shells inside it sooner in a low view, and never far off', () => {
    const eye = (far: number, deg: number) => { const h = deg * Math.PI / 180, c = toUnifiedPinholeCamera(at(0)); c.flyPos = [far * Math.cos(h), 0, far * Math.sin(h)]; return c; };
    const share = (far: number, deg: number) => handOver(eye(far, deg), CLOSURE_DEFAULTS, [[0, 0, 1]]);
    for (const [deg, from, to] of [[35, 2.05, 1.55], [20, 2.8, 2.2], [8, 3.6, 2.7]] as const) { expect(share(from, deg), `${deg}`).toBe(0); expect(share(to, deg)).toBe(1); expect(share((from + to) / 2, deg)).toBeGreaterThan(0.05); }
    expect(share(20, 0)).toBe(0); expect(share(2.05, 90)).toBe(0); expect(share(0.3, 90)).toBe(1);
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
  it('marches every row pair once', () => {
    for (const n of [1, 2, 7, 472, 569]) expect(new Set(Array.from({ length: n }, (_, i) => i * pairStep(n) % n)).size).toBe(n);
  });
  it('gives every frame of a page the same work, whichever rows are costly', () => {
    // A disc edge on: a tenth of the rows cost ten times the rest.
    const n = 569, step = pairStep(n), costs = Array.from({ length: n }, (_, i) => Math.abs(i * step % n - 280) < 28 ? 10 : 1);
    for (const [frames, lead] of [[12, 2], [16, 0], [64, 6]] as const) {
      const p = framePlan(costs, frames, lead, 114), all = costs.reduce((a, b) => a + b, 0);
      expect(p).toHaveLength(frames);
      expect(p.at(-1)).toBe(n);
      expect(lead ? p[lead - 1]! : 0).toBeLessThanOrEqual(114);
      p.forEach((q, i) => {
        const from = p[i - 1] ?? 0, work = costs.slice(from, q).reduce((a, b) => a + b, 0);
        expect(Math.abs(work - all / frames)).toBeLessThanOrEqual(11);
      });
    }
  });
  it('measures the way through a disc', () => {
    const d = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 2, centre: [1, 0, 0] };
    expect(chord([1, 0, 9], [0, 0, -1], d)).toBeCloseTo(2.6, 9);
    expect(chord([-9, 0, 0], [2, 0, 0], d)).toBeCloseTo(31.6, 9);
    expect(chord([1, 0, 9], [0, 1, 0], d)).toBe(0);
  });
  it('is on for distant cameras only', () => { expect(CLOSURE_DEFAULTS.on).toBe(true); });
});

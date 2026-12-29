import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { cameraFocalPx, cameraFrame, cameraRotationMatrix, cameraEye, defaultCamera, toUnifiedPinholeCamera, type CameraState } from '../../src/core/camera';
import { motionUniform, MOTION_FLOATS, viewPose, type ViewPose } from '../../src/photometric/reconstruct/motion';
import { reconOptions, RECON_DEFAULTS } from '../../src/photometric/reconstruct/options';
import { heldShare, historyKey, TaaClock, type TaaView } from '../../src/photometric/reconstruct/taa';
import type { ObsState } from '../../src/photometric/types';
import motion from '../../src/shaders/photometric/picture-motion.wgsl?raw';

const orbit = (n: number): CameraState => { const c = defaultCamera(1200, 800); c.azDeg += 0.3 * n; c.inclDeg += 0.1 * n; c.zoom *= 1.01 ** n; return c; };
const inside = (n: number): CameraState => {
  const c = toUnifiedPinholeCamera(defaultCamera(1200, 800)), h = 0.004 * n;
  c.flyPos = [0.9 + 0.01 * n, 0.2, 0.01]; c.flyQuat = [0, Math.sin(h), 0, Math.cos(h)]; c.panGal = [0, 0, 0]; c.sensorShortMm = undefined; c.fovYDeg = 55; return c;
};
/** The shader's own functions on one point: past pixel by depth, and of the far sky. */
function ask(now: ViewPose, past: ViewPose, p: [number, number], t: number, km = 0) {
  const { data, balls } = motionUniform(now, past), out = new Float32Array(6);
  const code = `${motion}\n@group(0) @binding(0) var<storage, read> m: RcMotion;\n@group(0) @binding(1) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main() {
      let p = vec2f(${p.map(x => x.toFixed(3)).join()});
      let a = rc_at(m, p, ${t.toFixed(6)}); let b = rc_far(m, p);
      result[0] = a.x; result[1] = a.y; result[2] = b.x; result[3] = b.y;
      ${km ? `let c = rc_body(m, ${balls}u, p, ${km.toFixed(6)}); result[4] = c.x; result[5] = c.y;` : ''}
    }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [data, out] });
  return [...out];
}
/** The point at axial depth t past the camera's origin on pixel p's ray, in double precision, and where another camera sees a point. */
function point(c: CameraState, p: readonly number[], t: number): number[] {
  const r = cameraRotationMatrix(c), f = cameraFrame(c), a = cameraFocalPx(c), x = (p[0]! - c.width / 2) / a, y = (p[1]! - c.height / 2) / a;
  return [0, 1, 2].map(i => cameraEye(c)[i]! + (t + f.shift) * (r[i]! * x + r[3 + i]! * y - r[6 + i]!));
}
function pixel(c: CameraState, at: readonly number[], far = false): number[] {
  const r = cameraRotationMatrix(c), e = cameraEye(c), d = at.map((x, i) => far ? x : x - e[i]!), a = cameraFocalPx(c);
  const dot = (k: number) => d[0]! * r[k]! + d[1]! * r[k + 1]! + d[2]! * r[k + 2]!;
  return [c.width / 2 + a * dot(0) / -dot(6), c.height / 2 + a * dot(3) / -dot(6)];
}

describe('motion', () => {
  it.each([['from outside', orbit, [-2, 0, 3]], ['from inside', inside, [0.05, 1, 6]]] as const)('finds a point again %s', (_, cam, depths) => {
    const a = cam(0), b = cam(1);
    for (const p of [[600.5, 400.5], [100.5, 700.5]] as [number, number][]) for (const t of depths) {
      const got = ask(viewPose(b), viewPose(a), p, t), want = pixel(a, point(b, p, t));
      expect(Math.hypot(got[0]! - want[0]!, got[1]! - want[1]!)).toBeLessThan(0.003);
      const e = cameraEye(b), ray = point(b, p, t).map((x, i) => x - e[i]!), sky = pixel(a, ray, true);
      expect(Math.hypot(got[2]! - sky[0]!, got[3]! - sky[1]!)).toBeLessThan(0.003);
    }
  });
  it('is nothing for a camera that stands still', () => {
    for (const c of [orbit(3), inside(3)]) ask(viewPose(c), viewPose(c), [77.5, 300.5], 1.5).slice(0, 4).forEach((x, i) => expect(x).toBeCloseTo(i % 2 ? 300.5 : 77.5, 3));
  });
  it('takes a sphere along as it moves and turns, and a step from its ground too', () => {
    const cam = inside(0), axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [number, number, number][], h = 1e-3;
    const turned = [[Math.cos(h), 0, Math.sin(h)], [0, 1, 0], [-Math.sin(h), 0, Math.cos(h)]] as typeof axes;
    for (const [far, km] of [[1e4, 6620], [3389.502, 0.002]] as const) {
      const now: ViewPose = { camera: cam, balls: new Map([['w', { radiusKm: 3389.5, centre: [0, 0, -far], axes: turned }]]) };
      const past: ViewPose = { camera: cam, balls: new Map([['w', { radiusKm: 3389.5, centre: [km * 0.02, 0, -far], axes }]]) };
      const got = ask(now, past, [610.5, 390.5], 1, km), f = cameraFocalPx(cam);
      const q = [10.5 / f, -9.5 / f, -1], n = Math.hypot(...q), x = q.map(v => v * km / n), r = [x[0]!, x[1]!, x[2]! + far];
      const g = [0, 1, 2].map(k => turned.reduce((s, a, i) => s + a[k]! * r[i]!, 0)), y = [g[0]! + km * 0.02, g[1]!, g[2]! - far];
      const want = [600 - f * y[0]! / y[2]!, 400 - f * y[1]! / y[2]!];
      if (y[2]! < 0) expect(Math.hypot(got[4]! - want[0]!, got[5]! - want[1]!)).toBeLessThan(0.01 + 1e-4 * Math.hypot(want[0]!, want[1]!));
    }
    const gone = ask({ camera: cam, balls: new Map([['new', { radiusKm: 1, centre: [0, 0, -5], axes }]]) }, viewPose(cam), [600.5, 400.5], 1, 4);
    expect(gone[4]).toBeLessThan(0);
  });
  it('has the size the shader reads', () => expect(MOTION_FLOATS * 4).toBe(5 * 16 + 8 * 64));
});

describe('which part a frame has', () => {
  const view = (n: number, more: Partial<TaaView> = {}): TaaView => ({ pose: viewPose(orbit(n)), view: String(n), key: 'k', samples: 1, all: 16, starts: n, area: 1, ...more });
  it('stands alone at first, after a cut, a resize and another scene, not after a step', () => {
    const c = new TaaClock();
    expect(c.step(view(0), 8).least).toBe(1);
    expect(c.step(view(1), 8).least).toBe(0.5);
    expect(c.step(view(2), 8).least).toBeCloseTo(1 / 3);
    for (let i = 3; i < 20; i++) c.step(view(i), 8);
    expect(c.step(view(20), 8).least).toBe(1 / 8);
    expect(c.step(view(21, { key: 'other' }), 8).least).toBe(1);
    expect(c.step(view(500), 8).least).toBe(1);
    const big = orbit(500); big.width = 900;
    expect(c.step(view(500, { pose: viewPose(big), view: 'big' }), 8).least).toBe(1);
  });
  it('goes over to the mean of a stopped view without a jump, and ends in it alone', () => {
    const c = new TaaClock();
    for (let i = 0; i < 20; i++) c.step(view(i), 8);
    let history = 1, before = 1; // the share of what was gathered in motion
    for (const samples of [1, 1, 1, 2, 3, 4, 6, 8, 11, 14, 15, 16]) {
      const s = c.step(view(19, { samples }), 8);
      if (samples === 1) expect(s.hold).toBe(true);
      if (!s.hold) history *= 1 - s.least;
      expect(history).toBeCloseTo(heldShare(samples, 16, 15), 9);
      expect(before - history).toBeLessThan(0.3); before = history;
    }
    expect(history).toBe(0);
  });
  it('takes finer dust under a still camera as new', () => {
    const c = new TaaClock();
    for (let i = 0; i < 9; i++) c.step(view(i), 8);
    c.step(view(8, { samples: 9 }), 8);
    expect(c.step(view(8, { starts: 99 }), 8)).toEqual({ least: 1 / 8, hold: false });
  });
  it('keeps its history through exposure and tone, not through bands', () => {
    const a = { exposureTimeSec: 1, bandIds: ['x'], look: 'a' } as unknown as ObsState;
    expect(historyKey('s', { ...a, exposureTimeSec: 9, look: undefined, stackCount: 3 } as ObsState)).toBe(historyKey('s', { ...a, stackCount: 1 }));
    expect(historyKey('s', { ...a, bandIds: ['y'] } as unknown as ObsState)).not.toBe(historyKey('s', a));
  });
  it('reads its options and keeps the defaults for what is wrong', () => {
    expect(RECON_DEFAULTS.taa).toBe(false);
    expect(reconOptions('1').taa).toBe(true);
    for (const q of [null, '0', '{', '[1]', '7', '{"frames":-1,"box":"a","other":1}']) expect(reconOptions(q)).toEqual(RECON_DEFAULTS);
    expect(reconOptions('{"taa":true,"frames":12}')).toEqual({ ...RECON_DEFAULTS, taa: true, frames: 12 });
  });
});

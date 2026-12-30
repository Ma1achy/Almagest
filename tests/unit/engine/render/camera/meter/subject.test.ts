import { expect, it } from 'vitest';
import { discArea, meterSubject, SUBJECT_SHARE, subjectOf, type Thing } from '../../../../../../src/engine/render/camera/meter/subject';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { mat3ToQuat } from '../../../../../../src/core/physics/frames/rotation';

const W = 3024, H = 1890, F = 1600;
const share = (s: ReturnType<typeof meterSubject>) => { const a = discArea(s[0], s[1], s[2], W, H), on = a * s[3]; return on / (W * H - a + on); };
const ball = (px: number, right = 0, more: Partial<Thing> = {}): Thing => ({ at: [right / F * 1e5, 0, -1e5], radius: px / F * 1e5, ...more });

it('measures the part of a disc that is in the picture', () => {
  expect(discArea(1500, 900, 100, W, H) / (Math.PI * 1e4)).toBeCloseTo(1, 2);
  expect(discArea(0, 900, 100, W, H) / (Math.PI * 5e3)).toBeCloseTo(1, 2);
  expect(discArea(-200, 900, 100, W, H)).toBe(0);
});
it('gives what the camera is aimed at a third of the reading, however small, and changes nothing when it is large', () => {
  for (const r of [8, 30, 120, 300]) expect(share(meterSubject([ball(r)], W, H, F))).toBeCloseTo(SUBJECT_SHARE / (1 + SUBJECT_SHARE), 1);
  expect(meterSubject([ball(1000)], W, H, F)[3]).toBe(1);
});
it('never steps while a ball comes nearer or leaves the middle', () => {
  for (const path of [(t: number) => ball(2 ** (-1 + 11 * t)), (t: number) => ball(40, 1500 * t)]) {
    let last = share(meterSubject([path(0)], W, H, F));
    for (let i = 1; i <= 8000; i++) { const now = share(meterSubject([path(i / 8000)], W, H, F)); expect(Math.abs(now - last)).toBeLessThan(0.002); last = now; }
  }
});
it('leaves out a sun in a landscape, unless the camera is locked on it, and what is far from the middle', () => {
  expect(meterSubject([ball(20, 0, { sun: true })], W, H, F)[3]).toBe(1);
  expect(meterSubject([ball(20, 0, { sun: true, chosen: true })], W, H, F)[3]).toBeGreaterThan(100);
  expect(meterSubject([ball(20, 1300)], W, H, F)[3]).toBe(1);
  expect(meterSubject([ball(20, 1300, { chosen: true })], W, H, F)[3]).toBeGreaterThan(100);
});
it('finds a far galaxy, and the ball the camera is locked on', () => {
  const camera = { ...defaultCamera(W, H), mode: 'fly' as const, flyPos: [0, 0, 400] as [number, number, number], flyQuat: mat3ToQuat([1, 0, 0, 0, 1, 0, 0, 0, 1]), fovYDeg: 60 };
  const far = subjectOf(camera, [], 1);
  expect(far[0]).toBeCloseTo(W / 2); expect(far[2]).toBeGreaterThan(8); expect(far[3]).toBeGreaterThan(100);
  const b = { eyeKm: [30, 0, -60] as const, radiusKm: 1, shines: false };
  expect(subjectOf({ ...camera, aim: [-30, 0, 340] }, [b], 1)[0]).toBeGreaterThan(W * 0.7);
  expect(subjectOf({ ...camera, aim: [30, 0, 340] }, [b], 1)[0]).toBeCloseTo(W / 2);
});

import { expect, it } from 'vitest';
import { flownScene, LAND_VIEWS } from '../../src/photometric/body/land/views';
import { flightAt, flightKm, placeAt, type Flight } from '../../src/weather/flight';

const v = LAND_VIEWS.find(x => x.id === 'among-towers')!, f = v.flight!, R = 6371, dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0), angle = (a: readonly number[], b: readonly number[]) => Math.acos(Math.min(1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b))) * 180 / Math.PI;
it('the flight goes evenly, without a jerk, and stays upright', () => {
  const at = Array.from({ length: f.seconds * 30 + 1 }, (_, i) => flightAt(f, i / 30, R)), even = 1e3 * flightKm(f) / f.seconds / 30;
  at.forEach((c, i) => {
    expect(Math.abs(dot(c.fwd, c.up))).toBeLessThan(1e-9); expect(Math.hypot(...c.up)).toBeCloseTo(1, 9); expect(angle(c.up, c.eye)).toBeLessThan(35); const h = Math.hypot(...c.eye) / 1e3 - R; expect(h).toBeGreaterThan(3.8); expect(h).toBeLessThan(6.5);
    if (!i) return; const b = at[i - 1]!, step = Math.hypot(...c.eye.map((x, k) => x - b.eye[k]!)); expect(step / even).toBeGreaterThan(0.97); expect(step / even).toBeLessThan(1.03); expect(angle(c.fwd, b.fwd)).toBeLessThan(1.5); expect(angle(c.up, b.up)).toBeLessThan(1.5);
  });
});
it('passes every point of its record, and a scene has its camera', () => {
  const near = f.points.map(() => 99); for (let k = 0; k <= 4000; k++) { const p = placeAt(f, flightKm(f) * k / 4000); f.points.forEach((q, i) => { near[i] = Math.min(near[i]!, Math.hypot(...p.map((x, a) => x - q[a]!))); }); } expect(Math.max(...near)).toBeLessThan(0.02);
  const a = flownScene('among-towers', 0)!, b = flownScene('among-towers', 20)!; expect(Math.hypot(...a.look!.eye.map((x, i) => x - b.look!.eye[i]!))).toBeGreaterThan(5000); expect([a.grow, a.shine, a.hours]).toEqual([b.grow, b.shine, b.hours]); expect(flownScene('mars-day', 3)).toBeNull();
});
it('leans to the side it turns to', () => { const turn: Flight = { about: [1, 0, 0], seconds: 10, points: [[0, 0, 4], [4, 0, 4], [7, 3, 4], [7, 7, 4]] }, c = flightAt(turn, 5, R), left = [c.eye[1] * c.fwd[2] - c.eye[2] * c.fwd[1], c.eye[2] * c.fwd[0] - c.eye[0] * c.fwd[2], c.eye[0] * c.fwd[1] - c.eye[1] * c.fwd[0]]; expect(dot(c.up, left)).toBeGreaterThan(0); });

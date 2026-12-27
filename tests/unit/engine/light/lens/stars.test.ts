import { describe, expect, it } from 'vitest';
import { starsMoved } from '../../../../../src/engine/light/lens/star-bend';
import { paths } from '../../../../../src/engine/light/lens/path/paths';
import { RayTable } from '../../../../../src/engine/light/lens/mass/table';

const f = { focal: 1000, width: 1600, height: 900 }, table = (r: number) => new RayTable(Float32Array.from(paths(r, 256, 128).all), r);
type V = [number, number, number];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V) => { const l = Math.hypot(...a); return a.map(x => x / l) as V; };
/** Direction a far star is seen in, or null where the hole leaves it alone. */
const seen = (star: V, hole: V, rays: RayTable, r: number): V => { const c = dot(star, hole), round = Math.acos(Math.max(-1, Math.min(1, -c))), turn = rays.images(round)[0].turn * rays.r0 / r, side = unit(star.map((x, i) => x - c * hole[i]!) as V); return hole.map((x, i) => Math.cos(turn) * x + Math.sin(turn) * side[i]!) as V; };
const within = (d: V) => d[2] < 0 && Math.abs(d[0] / d[2]) * f.focal <= f.width / 2 && Math.abs(d[1] / d[2]) * f.focal <= f.height / 2;

describe('single stars behind a hole, in the pass that places them', () => {
  it('are looked for as far past the edge as light can bring them in', () => {
    for (const r of [20, 75, 1000, 1e5]) { const rays = table(r); for (const x of [-1.4, -.9, -.82, -.7]) for (const y of [0, .3, .6]) {
      const hole = unit([x, y, -1]), bend = starsMoved(hole.map(v => v * 1e6), r, rays, f); if (!bend) continue;
      let came = 0; for (let i = 0; i < 4000; i++) { const u = 2 * ((i * .6180339887) % 1) - 1, t = 2 * Math.PI * i / 4000 * 61, s = Math.sqrt(1 - u * u), star: V = [s * Math.cos(t), s * Math.sin(t), u]; if (within(star)) continue; const d = seen(star, hole, rays, r); if (!within(d)) continue; came++;
        // The straight place is no farther past the edge, on either axis, than what is searched. Past 1.5 rad the search holds everything in front.
        const over = (a: number, half: number) => (star[2] < 0 ? Math.atan(Math.abs(a / star[2])) : Math.PI / 2) - Math.atan(half / f.focal);
        expect(Math.max(over(star[0], f.width / 2), over(star[1], f.height / 2)), `${r} ${x} ${y}`).toBeLessThanOrEqual(bend.past + 1e-6); }
      if (r === 20 && x === -.9 && y === 0) expect(came).toBeGreaterThan(0);
    } }
  });
  it('are left alone by a hole that moves nothing by a pixel, and none come in with the hole in the picture', () => {
    expect(starsMoved([0, 0, -1e6], 75, table(75), f)!.past).toBe(0);
    expect(starsMoved([1e6, 0, 0], 1e6, table(1e6), f)).toBeNull();
  });
});

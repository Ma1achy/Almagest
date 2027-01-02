import { describe, expect, it } from 'vitest';
import { bends, Course, type CoursePoint } from '../../../../../../src/makers/land/waters/channel/course';
import { braids, hydraulicsOf, movedStoneM } from '../../../../../../src/makers/land/waters/channel/hydraulics';
import { driftMS, groundM, levelM, turf, type Stretch } from '../../../../../../src/makers/land/waters/channel/section';
import old from './course.reference.json';

const largest: Record<string, number> = {};
const near = (name: string, now: number, was: number, floor = 1) => { largest[name] = Math.max(largest[name] ?? 0, Math.abs(now - was) / Math.max(Math.abs(was), floor)); };

describe('the channel against cloud/rivers-lakes, its numbers written by the Rust of local-ground/rivers', () => {
  it('has the same width, depth, speed, stones and kind of bed', () => {
    for (const row of old.hydraulics) {
      const [q, s, d84, g, w, d, u, fr, moved, braided, bed] = row as [number, number, number, number, number, number, number, number, number, boolean, string];
      const h = hydraulicsOf(q, s, d84, g);
      near('width', h.widthM, w, 1e-9); near('depth', h.depthM, d, 1e-9); near('speed', h.speedMS, u, 1e-9);
      near('froude', h.froude, fr, 1e-9); near('moved', movedStoneM(h, 1.65), moved, 1e-9);
      expect(braids(h)).toBe(braided);
      expect(h.bed.replace('-', '')).toBe(bed.toLowerCase());
    }
    for (const k of ['width', 'depth', 'speed', 'froude', 'moved']) expect(largest[k], k).toBeLessThan(1e-5);
  });

  it('grows the same bends and cuts off the same loops', () => {
    const base: CoursePoint[] = Array.from({ length: 200 }, (_, i) => [i * 20, 0, 0, 25]);
    const grown = bends(base, 20, 60, 0.3, () => 1, 5);
    expect(grown.line.length).toBe(old.bends.points);
    expect(grown.cutOff.length).toBe(old.bends.cutOff);
    old.bends.line.forEach(([x, y], i) => { near('bendX', grown.line[5 * i]![0], x!); near('bendY', grown.line[5 * i]![1], y!); });
    expect(Math.max(largest.bendX!, largest.bendY!)).toBeLessThan(2e-3);
  });

  it('has the same level, bed, turf and drift at a hundred and twenty places', () => {
    const points: CoursePoint[] = Array.from({ length: 80 }, (_, i) => [i * 6, 25 * Math.sin(i * 6 / 70), 10 - 0.004 * i * 6, 9]);
    const course = new Course(points, (q, s) => hydraulicsOf(q, s, 0.11, 9.81));
    const s: Stretch = {
      course, lakes: [], seed: 33, gravityMS2: 9.81, plain: 3, reachM: 1e5, stageM: 0,
      banks: { bankM: 1.3, bar: 0.6, riffle: 0.3, steps: [0.85, 1.1], green: 0.9, hillsM: 0.5 },
      landM: (x, y) => 14 - 0.004 * x + 0.02 * Math.abs(y),
    };
    for (const [x, y, along, across, w, level, bed, green, du, dv, share] of old.places as number[][]) {
      const a = course.near(x!, y!, 1e5)!, d = driftMS(s, x!, y!);
      near('along', a.s, along!); near('across', a.n, across!); near('wide', a.v.w, w!);
      near('level', levelM(s, x!, y!)!, level!); near('ground', groundM(s, x!, y!), bed!); near('turf', turf(s, x!, y!), green!);
      near('driftE', d[0], du!); near('driftN', d[1], dv!); near('share', course.share(x!, y!, 3), share!);
    }
    console.log(JSON.stringify(largest));
    for (const k of ['along', 'across', 'wide', 'level', 'ground', 'turf', 'driftE', 'driftN', 'share']) expect(largest[k], k).toBeLessThan(2e-3);
  });
});

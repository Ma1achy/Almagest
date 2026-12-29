import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/photometric/procedural';
import { buildGalaxyScene, groupMembers, isGroup } from '../../src/photometric/scene/galaxy-spec';
import { newMapSample } from '../../src/photometric/scene/deformation';
import { MyrTimeline } from '../../src/photometric/sim/merger-time';
import { steps } from '../../src/universe/clock';
import { groupCores, groupFlow, groupPaths, type GroupMember } from '../../src/photometric/sim/group-sim';

const four: GroupMember[] = [{ mass: 1, type: 'spiral', bulge: .2 }, { mass: .6, type: 'spiral', bulge: .2 }, { mass: .4, type: 'elliptical', bulge: .8 }, { mass: .2, type: 'spiral', bulge: .1 }];
describe('a group under gravity', () => {
  it('keeps its middle where it is, and draws together', () => {
    const p = groupPaths(four, 5), weigh = (t: number) => { const c = groupCores(p, t), m = p.frames.map(g => g.mass + g.mHalo), all = m.reduce((a, b) => a + b, 0); return [0, 1, 2].map(k => c.reduce((s, x, i) => s + m[i]! * x[k]! / all, 0)); };
    for (const t of [0, 3, 11, 30]) expect(Math.hypot(...weigh(t))).toBeLessThan(1e-9);
    const size = (t: number) => { const c = groupCores(p, t); return Math.max(...c.flatMap((a, i) => c.slice(0, i).map(b => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])))); };
    expect(size(34)).toBeLessThan(size(0));
  });
  it('is one path from a seed, read alike at any moment', () => {
    const a = groupPaths(four, 5), b = groupPaths(four, 5), c = groupPaths(four, 6);
    expect(a.track).toEqual(b.track);
    expect(a.track).not.toEqual(c.track);
    const [x, y, z] = [6.2, 6.2005, 6.201].map(t => groupCores(a, t)[1]!);
    expect(Math.hypot(...x!.map((v, k) => v + z![k]! - 2 * y![k]!))).toBeLessThan(1e-5);
  });
  it('leaves a disc whole that has no neighbour near', () => {
    // Neighbours of no mass: the lattice must say that nothing has moved.
    const p = groupPaths([four[0]!, { ...four[1]!, mass: 1e-9 }, { ...four[1]!, mass: 1e-9 }], 3), f = groupFlow(p, 0, 5)!;
    expect(Math.max(...f.disp.map(Math.abs))).toBeLessThan(.02);
    expect(Math.max(...f.psi.map(Math.abs))).toBeLessThan(1e-6);
    expect(groupFlow(groupPaths(four, 5), 2, 4)).toBeNull();
  });
  it('makes a scene of three or four ordinary galaxies that share its light, and none below three', () => {
    const p = { ...PRESETS.spiral, groupMembers: 4, groupTimeMyr: 500 }, scene = buildGalaxyScene(p);
    expect(scene.galaxies).toHaveLength(4);
    expect(scene.galaxies.reduce((t, g) => t + g.spec.params.intrinsicLum1e6LsunR, 0)).toBeCloseTo(p.intrinsicLum1e6LsunR, 6);
    expect(groupMembers(p)[0]!.mass).toBe(1);
    const at = newMapSample();
    for (const g of scene.galaxies) { g.map!.map(.4, .3, 0, false, at, true); expect(at.x.every(Number.isFinite)).toBe(true); expect(isGroup(g.spec.params)).toBe(false); }
    expect(buildGalaxyScene({ ...p, groupMembers: 2 }).galaxies).toHaveLength(1);
  });
});

it('plays by the universe\'s clock: the same moment however it was reached, and round again after the last', () => {
  const myr = steps(1e6 * 31557600), a = new MyrTimeline(), b = new MyrTimeline();
  let now = 7n * myr, at = 100;
  for (let i = 0; i < 5; i++) { at = a.play(now, now + 10n * myr, at, 500); now += 10n * myr; }
  expect(at).toBeCloseTo(150, 2);
  expect(b.play(7n * myr, 57n * myr, 100, 500)).toBeCloseTo(150, 2);
  expect(new MyrTimeline().play(0n, 450n * myr, 100, 500)).toBeCloseTo(50, 2);
});

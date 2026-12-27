import { describe, expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../src/makers/galaxy/presets/procedural/index';
import { buildGalaxyScene, groupMembers, groupTides, isComposed, isGroup, takeTides } from '../../../../src/makers/galaxy/scene/galaxy-spec';
import { newMapSample } from '../../../../src/makers/galaxy/scene/deformation';
import { MyrTimeline } from '../../../../src/makers/galaxy/sim/merger/time';
import { CameraStarfieldRefiner, generateBaseStars, starInputs } from '../../../../src/makers/galaxy/subsystems/stars/camera-starfield';
import { steps } from '../../../../src/universe/time/clock';
import { groupCores, groupFlow, groupPaths, type GroupMember } from '../../../../src/makers/galaxy/sim/group';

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
  it('goes on from a moment it has worked out, and comes to the same', () => {
    const at = 13.337;
    let reads = 0;
    const path = () => {
      const p = groupPaths(four, 5), track = p.track;
      return { ...p, get track() { reads++; return track; } };
    };
    const whole = groupFlow(path(), 0, at)!, cold = reads, p = path();
    for (const t of [2, 7.1, 13.2, 4]) groupFlow(p, 0, t);
    reads = 0;
    expect(groupFlow(p, 0, at)).toEqual(whole);
    expect(reads).toBeLessThan(.5 * cold);
  });
  it('is handed over whole: a page that has the tides makes the same scene without working them out', () => {
    const p = { ...PRESETS.spiral, seed: 77, groupMembers: 3, groupTimeMyr: 900 }, first = buildGalaxyScene(p), tides = structuredClone(groupTides(p))!;
    takeTides({ ...tides, flows: tides.flows.map(f => f && { ...f, disp: f.disp.map(x => x + 1) }) });
    const again = buildGalaxyScene({ ...p, nStellar: p.nStellar + 1 }), at = (s: typeof first) => { const o = newMapSample(); s.galaxies[0]!.map!.map(1, .3, 0, false, o, true); return o.x[0]; };
    expect(at(again)).not.toBeCloseTo(at(first), 3);   // it took what it was given
  });
  it('takes the stars near the eye from the whole scene, for groups, rings, polar rings and jellyfish', () => {
    for (const p of [{ ...PRESETS.spiral, groupMembers: 3 }, PRESETS.cartwheel_ring, PRESETS.polar_ring, PRESETS.jellyfish_rps, PRESETS.antennae_merger]) {
      expect(isComposed(p)).toBe(true);
      expect(JSON.parse(starInputs(p, true)).nDustEmit).toBe(p.nDustEmit);   // every input counts, as for a merger
    }
    expect(isComposed(PRESETS.spiral)).toBe(false);
    const p = { ...PRESETS.cartwheel_ring, nStellar: 2500 }, data = generateProceduralSplats(p), refiner = new CameraStarfieldRefiner();
    const { baseStars, baseCount } = refiner.setModel('ring', data.structureCtx, data.resolvedStarLum1e6LsunR);
    // The ring at 170 Myr stands past three units, where the disc at rest has next to no stars.
    const out = (f: Float32Array, n: number) => { let k = 0; for (let i = 0; i < n; i++) if (Math.hypot(f[16 * i]!, f[16 * i + 1]!) > 3 && Math.hypot(f[16 * i]!, f[16 * i + 1]!) < 4) k++; return k / n; };
    const rest = generateBaseStars(data.structureCtx, data.resolvedStarLum1e6LsunR, p.nStellar, 1);
    expect(baseCount).toBeGreaterThan(100);
    expect(out(baseStars, baseCount)).toBeGreaterThan(1.3 * out(rest.buf, rest.count));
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

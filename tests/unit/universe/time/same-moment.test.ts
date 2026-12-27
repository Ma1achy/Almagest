import { describe, expect, it } from 'vitest';
import { phase, rate, SECOND, steps, turns, UniverseClock, window } from '../../../../src/universe/time/clock';
import { MOMENTS, sameMoment } from './same-moment';
import { findScenario } from '../../../../src/makers/galaxy/presets/index';
import { evaluateMergerCores } from '../../../../src/makers/galaxy/sim/merger/sim';
import { MergerTimeline, stageAt, STAGE_SECONDS, stageStart } from '../../../../src/makers/galaxy/sim/merger/time';
import { systemFrames, twoSuns } from '../../../../src/engine/worlds/scene';

describe('the same moment is the same, however it was reached', () => {
  it('phases and windows', () => sameMoment(() => { const r = rate(5025.7), l = steps(31.7); return { at: t => [phase(t, r), turns(t, r), window(t, l)] }; }, 1 / 60));
  it('a merger: its stage and where its cores are', () => {
    const params = { ...findScenario('antennae_merger')!.params }, start = stageStart(0n, 10);
    // Two frames a second of play at the panel's pace are far coarser than any screen's.
    sameMoment(() => ({ at: t => { const mTime = stageAt(t, start); return [mTime, evaluateMergerCores({ ...params, mTime })]; } }), 0.01 * STAGE_SECONDS, 60);
  });
  it('a star system: the frames of its bodies and their ground', () => {
    const scene = twoSuns();
    sameMoment(() => ({ at: t => systemFrames({ ...scene, time: t }).solid.map(s => s.frame) }), 1 / 60, 60);
  });
  it('turns the ground as finely a billion years off as today', () => {
    const scene = twoSuns(), world = scene.spheres.find(s => s.id === 'world')!, turn = (time: bigint) => systemFrames({ ...scene, time }).solid.find(s => s.frame.id.endsWith('/world'))!.ground.rotation!;
    const moved = (t: bigint) => { const a = turn(t), b = turn(t + SECOND / 60n); return Math.hypot(...a.map((x, i) => x - b[i]!)) / Math.SQRT2; };
    // One frame's turn, in radians.
    for (const t of MOMENTS) expect(moved(t) / (2 * Math.PI / 60 / world.spin!.periodS)).toBeCloseTo(1, 4);
  });
});

describe('a merger that plays', () => {
  const run = (frames: number[]) => { const c = new UniverseClock(MOMENTS[2]!), m = new MergerTimeline(); let stage = 10; for (const s of frames) { const from = c.now; c.pass(s, 2.1 * STAGE_SECONDS); stage = m.play(from, c.now, stage); } return [stage, c.now] as const; };
  it('stands where the time says, at any frame rate', () => {
    const a = run(Array<number>(120).fill(1 / 64)), b = run(Array<number>(15).fill(1 / 8)), c = run([1, 0.5, 0.375]);
    expect(a[0]).toBe(b[0]); expect(a[0]).toBe(c[0]); expect(Math.abs(a[0] - (10 + 2.1 * 1.875))).toBeLessThan(6e-4);
  });
  it('begins again after the last stage, and goes on from a stage set by hand', () => {
    expect(run([8])[0]).toBeCloseTo((10 + 16.8) % 24, 3);
    const m = new MergerTimeline(), u = steps(STAGE_SECONDS);
    expect(m.play(0n, u, 3)).toBe(4); expect(m.play(u, 2n * u, 4)).toBe(5); expect(m.play(2n * u, 3n * u, 12)).toBe(13);
  });
});

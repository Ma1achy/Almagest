/** A photo with the flash (observe/flash-photo.ts): when it fires, for how long the shutter is open, how far it shows anything, and that the live picture is left as it was. */
import { expect, it } from 'vitest';
import { FLASH, carriedLamps } from '../../src/engine/light/carried-lamps';
import type { BodyScene } from '../../src/photometric/body/scene';
import { SMALL, flashSeconds, leastWhite, metered, sceneLux } from '../../src/photometric/observe/flash-photo';
import { RendererSession, defaultSessionState } from '../../src/session/renderer-session';
import meter from '../../src/shaders/photometric/auto-exposure-hist.wgsl?raw';
import renderer from '../../src/photometric/renderer.ts?raw';

/** Numbers of the meter under so much light, lux, on an exposure program that would open the shutter for `t` s. */
const plan = (lux: number, t: number) => [t, 2.8, lux * .18 / Math.PI, 100, 1, 0, 1, 1], AUTO = { exposureProgram: 'Auto' as const };
it('knows the light on the scene by what the meter read', () => {
  expect(sceneLux(plan(500, 1), AUTO)).toBeCloseTo(500, 6); expect(sceneLux([1, 1, 0, 0, 1, 0, 0, 0], AUTO)).toBeNull();
  // Without a program, by the white: a card of 9 hundredths of it in the mean.
  expect(sceneLux([1, 1, .24, 0, 1, 0, 1e6, 1], {})).toBeCloseTo(.09 * 108 * Math.PI / .18, 6);
});
it('fires in the dark on automatic, always when it is on, and never when it is not set', () => {
  expect(flashSeconds({ ...AUTO }, plan(.001, 100))).toBeNull(); expect(flashSeconds({ ...AUTO, flash: 'auto' }, plan(1e5, 1e-3))).toBeNull(); expect(flashSeconds({ ...AUTO, flash: 'auto' }, plan(5, 2))).toBe(SMALL.meets);
  expect(flashSeconds({ ...AUTO, flash: 'on' }, plan(1e5, 1e-3))).toBe(1e-3); expect(flashSeconds({ ...AUTO, flash: 'slow' }, plan(5, 2))).toBe(2); expect(flashSeconds({ ...AUTO, flash: 'slow' }, plan(.001, 1200))).toBe(SMALL.longest);
  // No reading yet: automatic does not guess.
  expect(flashSeconds({ ...AUTO, flash: 'auto' }, [0, 0, 0, 0, 0, 0, 0, 0])).toBeNull(); expect(flashSeconds({ ...AUTO, flash: 'on' }, [0, 0, 0, 0, 0, 0, 0, 0])).toBe(SMALL.meets);
});
it('reaches some tens of metres and no farther', () => {
  // A grey face so far off gives cd/m2; it is middle grey at the least white.
  const grey = (m: number, s: number) => .18 * FLASH.candelaS / s / m ** 2 / Math.PI, least = (s: number) => .18 * leastWhite(s) * 1.08e-4;
  expect(grey(10, SMALL.meets)).toBeGreaterThan(least(SMALL.meets)); expect(grey(40, SMALL.meets)).toBeLessThan(least(SMALL.meets)); expect(grey(1000, SMALL.meets)).toBeLessThan(least(SMALL.meets) / 1000);
  // The longer the shutter is open, the more of the scene's own light there is beside the same flash.
  expect(least(1)).toBeCloseTo(least(SMALL.meets) / 60, 9); expect(leastWhite(null)).toBe(0); expect(carriedLamps(undefined, null, '')).toEqual([]);
  for (const line of ['if (u_ae.lit.z > 0.) { aim[6] = max(aim[6],u_ae.lit.z); }', 'if (u_ae.lit.z > 0.) { aim_world.y = max(aim_world.y,u_ae.lit.z); }']) expect(meter).toContain(line); expect(renderer).toContain('= leastWhite(this.flashS);');
});
it('is metered by the picture where an old one had a fixed light', () => {
  const s = { spheres: [], exposed: 2, greyAt: 1 } as unknown as BodyScene; expect(metered(s, null)).toBe(s); expect(metered(null, 1)).toBeNull(); expect(metered(s, 1)).toEqual({ spheres: [], exposed: undefined, greyAt: undefined }); const plain = { spheres: [] } as unknown as BodyScene; expect(metered(plain, 1)).toBe(plain);
});
it('lights the kept frame alone, exposed at once, and the live picture goes back to its own light at once', () => {
  const drawn: { flash: number | null; share: number; snapshot: boolean }[] = [], r = { gpu: {}, flashS: null as number | null, lightShare: 0, frameSeconds: 0, fail: false, isGpuQueueSaturated: () => false,
    render: (...a: unknown[]) => { if (r.fail) throw Error('lost'); drawn.push({ flash: r.flashS, share: r.lightShare, snapshot: !!a[8] }); return { hierarchy: { spawnsThisFrame: 0 }, starfield: { baseStarCount: 0 }, dustAccumulating: false }; } };
  const s: RendererSession = new (RendererSession as unknown as new (r: unknown, b: string, i: ReturnType<typeof defaultSessionState>) => RendererSession)(r, 'webgpu', defaultSessionState(64, 48, 'spiral'));
  let now = 1000; for (let k = 0; k < 20; k++) s.frame(now += 16); drawn.length = 0;
  expect(s.pictureFrame(now += 16, now, 1 / 60).keep).toBe(true); expect(drawn).toEqual([{ flash: 1 / 60, share: 1, snapshot: true }]); expect(r.flashS).toBeNull();
  s.frame(now += 16); expect(drawn[1]).toEqual({ flash: null, share: 1, snapshot: false });
  // A frame that fails leaves no flash behind either.
  r.fail = true; expect(() => s.pictureFrame(now += 16, now, 1 / 60)).toThrow('lost'); expect(r.flashS).toBeNull();
});

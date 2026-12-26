/** Light that is kept: the exposure and the levels stay where they were read, however far the eye goes. */
import { expect, it } from 'vitest';
import { fakeSession } from './interface/rig';

type Shares = { lightShare(now: number, snapshot: boolean): number };
function goesOut(keep: boolean) {
  const s = fakeSession('milky-way'), share = (s as unknown as Shares).lightShare.bind(s); let now = 1000; s.keepLight = keep; const out: number[] = [];
  for (let i = 0; i < 120; i++) { now += 1000 / 30; s.markDirty(); out.push(share(now, false)); } for (let i = 0; i < 60; i++) { now += 1000 / 30; s.camera.orbitDistance = (s.camera.orbitDistance ?? 10) * 1.1; s.markDirty(); out.push(share(now, false)); }
  return { s, share, out, now };
}
it('is read first and then held while the eye goes out', () => { const { out } = goesOut(true); expect(Math.max(...out.slice(0, 20))).toBeGreaterThan(0); expect(out.slice(120).every(x => x === 0)).toBe(true); });
it('is read again after a setting has changed, and followed again when let go', () => {
  const { s, share, now } = goesOut(true); s.setObs({ displayGainMult: 1.5 }); expect(share(now + 33, false)).toBeGreaterThan(0); for (let i = 0; i < 60; i++) { s.markDirty(); share(now + 33 * (i + 2), false); } s.markDirty(); expect(share(now + 33 * 63, false)).toBe(0);
  s.keepLight = false; s.markDirty(); expect(share(now + 33 * 64, false)).toBeGreaterThan(0);
});
it('is followed everywhere else', () => { expect(goesOut(false).out.slice(120).every(x => x > 0)).toBe(true); });

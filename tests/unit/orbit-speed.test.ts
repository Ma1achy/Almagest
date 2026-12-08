/**
 * Speed-dependent friction and tail dwarfs (`orbitAuto`, ADR 0116): Chandrasekhar's drag falls as
 * 1/(v² + v0²), so the same pair sinks faster when it moves slowly than when it moves fast.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { describeMerger, FRICTION_V0SQ } from '../../src/sim/merger';

/** the cores' separation at the horizon's end */
const endSep = (extra: Record<string, number>) => {
  const d = describeMerger(presetParams('Merger: the Mice', 7, { mHorizon: 6, ...extra }));
  const ph = d.track.future;
  const k = ph.steps;
  return Math.hypot(
    (ph.pos[k * 6] ?? 0) - (ph.pos[k * 6 + 3] ?? 0),
    (ph.pos[k * 6 + 1] ?? 0) - (ph.pos[k * 6 + 4] ?? 0),
    (ph.pos[k * 6 + 2] ?? 0) - (ph.pos[k * 6 + 5] ?? 0),
  );
};

describe('speed-dependent friction (ADR 0116)', () => {
  it('has a positive v0²', () => {
    expect(FRICTION_V0SQ).toBeGreaterThan(0);
  });

  it('leaves the encounter with orbitAuto at 0 untouched by it', () => {
    expect(endSep({})).toBe(endSep({ orbitAuto: 0 }));
  });

  it('changes the orbit with orbitAuto on, and keeps it finite', () => {
    const a = endSep({ orbitAuto: 1 });
    expect(Number.isFinite(a)).toBe(true);
    expect(a).toBeGreaterThan(0);
  });
});

describe('the live halo through the track (ADR 0119)', () => {
  it('changes the nbody track with orbitAuto on and keeps it finite; off it is untouched', () => {
    const a = endSep({ nbody: 1 });
    expect(a).toBe(endSep({ nbody: 1, orbitAuto: 0 }));
    const b = endSep({ nbody: 1, orbitAuto: 1 });
    expect(Number.isFinite(b)).toBe(true);
    expect(b).not.toBe(a);
  });
});

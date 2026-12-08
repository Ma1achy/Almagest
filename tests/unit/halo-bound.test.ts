/**
 * The test stars' halo follows the live halo's stripping (`orbitAuto` with `nbody`, ADR 0124): the
 * track carries the share of each galaxy's halo still within its disc extent, and the table the
 * kernels read holds it in the w of each core entry. Without the live halo it is exactly 1.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { describeMerger } from '../../src/sim/merger';

const desc = (extra: Record<string, number>) =>
  describeMerger(
    presetParams('Merger: minor, a stream', 4, { mHorizon: 4, mergeAuto: 1, ...extra }),
  );

describe('the halo share in the core table', () => {
  it('is 1 everywhere for the rigid halo, with no track of it', () => {
    const d = desc({ orbitAuto: 1 });
    expect(d.track.chosen.bound).toBeUndefined();
    for (let i = 3; i < d.cores.length; i += 4) expect(d.cores[i]).toBe(1);
  });

  it('is 1 with orbitAuto at 0 even with the N-body', () => {
    const d = desc({ nbody: 1 });
    expect(d.track.chosen.bound).toBeUndefined();
    for (let i = 3; i < d.cores.length; i += 4) expect(d.cores[i]).toBe(1);
  });

  it('falls as the live halo is stripped, most for the satellite', () => {
    const d = desc({ orbitAuto: 1, nbody: 1 });
    const b = d.track.future.bound;
    expect(b).toBeDefined();
    if (!b) return;
    const k = d.track.future.steps;
    expect(b[0]).toBe(1);
    for (const x of b) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1);
    }
    const end0 = b[k * 2] as number;
    const end1 = b[k * 2 + 1] as number;
    // a minor merger's satellite loses almost all the halo within its disc (measured: 0.03–0.1)
    expect(end1).toBeLessThan(0.5);
    expect(end1).toBeLessThan(end0);
    // the table the kernels read carries it
    expect(d.cores[(d.off.pos2 + k * 2 + 1) * 4 + 3]).toBeCloseTo(end1, 6);
  });
});

/**
 * `dynAuto` shells (ADR 0123): the satellite's start radii spread over a range, so the phase-wrap
 * ladder (R_k where the wraps t/T(R) are k + ½) has more rungs filled, and the infall axis lies
 * along the host's major axis.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { CpuShells } from '../../src/fallback/kernels/shells';
import { SHELL_AUTO_ENVELOPE, SHELL_AUTO_MID, shellKey, shellParamsOf } from '../../src/sim/shells';

/** the rungs: peaks of the radial histogram (0.1 bins from 1 to 5) of one side's stars */
function rungs(sim: CpuShells): number[] {
  const out: number[] = [];
  for (const side of [1, -1]) {
    const h = new Array<number>(40).fill(0);
    for (let i = 0; i < sim.n; i++) {
      const x = sim.xs[i * 4] as number;
      const r = Math.hypot(x, sim.xs[i * 4 + 1] as number, sim.xs[i * 4 + 2] as number);
      const k = Math.floor((r - 1) / 0.1);
      if (x * side > 0 && r >= 1 && r < 5) h[k] = (h[k] ?? 0) + 1;
    }
    for (let b = 2; b < 38; b++) {
      const lo = Math.min(h[b - 2] ?? 0, h[b - 1] ?? 0, h[b + 1] ?? 0, h[b + 2] ?? 0);
      if (
        (h[b] ?? 0) >= (h[b - 1] ?? 0) &&
        (h[b] ?? 0) > (h[b + 1] ?? 0) &&
        (h[b] ?? 0) > 1.8 * lo + 3
      )
        out.push(1.05 + b * 0.1);
    }
  }
  return out.sort((a, b) => a - b);
}

describe('dynAuto shells', () => {
  it('is v21 at 0: the same parameters, key and start', () => {
    const P = presetParams('Shell galaxy', 7, {});
    const p = shellParamsOf(P);
    expect(p.auto).toBeUndefined();
    expect(p.shellAxis).toBe(P.shellAxis);
    expect(shellKey(p)).toBe('7|70|6000');
  });

  it(
    "gives the satellite an envelope that reaches past v21's edge, and keeps its rungs",
    { timeout: 120000 },
    () => {
      const run = (dynAuto: number) => {
        const sim = new CpuShells(shellParamsOf(presetParams('Shell galaxy', 7, { dynAuto })));
        sim.run();
        return sim;
      };
      const init = new CpuShells(shellParamsOf(presetParams('Shell galaxy', 7, { dynAuto: 1 })));
      init.init();
      const x0 = Array.from({ length: init.n }, (_, i) => init.xs[i * 4] as number);
      // the envelope: more than v21's 3% of stars further than 1.1 from the middle, fewer than its share
      const far = x0.filter((x) => Math.abs(x - SHELL_AUTO_MID) > 1.1).length / init.n;
      expect(far).toBeGreaterThan(0.05);
      expect(far).toBeLessThan(SHELL_AUTO_ENVELOPE);
      const beyond = (sim: CpuShells) => {
        let n = 0;
        for (let i = 0; i < sim.n; i++) {
          const r = Math.hypot(
            sim.xs[i * 4] as number,
            sim.xs[i * 4 + 1] as number,
            sim.xs[i * 4 + 2] as number,
          );
          if (r > 3.5 && r < 4.6) n++;
        }
        return n;
      };
      const old = run(0);
      const next = run(1);
      // more stars out past the shells' old edge, as an envelope puts them
      expect(beyond(next)).toBeGreaterThan(beyond(old) * 1.25);
      // and the crisp rungs of the core are still there
      expect(rungs(next).length).toBeGreaterThanOrEqual(rungs(old).length - 1);
    },
  );

  it('puts the infall axis along the host, moved by shellAxis from its default', () => {
    const at = (extra: Record<string, number>) =>
      shellParamsOf(presetParams('Shell galaxy', 3, { dynAuto: 1, ...extra })).shellAxis;
    // v21's flat image does not follow pa, so it is added there; the scene's camera turns by it
    expect(at({ shellAuto: 0, pa: 50, shellAxis: 30 })).toBe(50);
    expect(at({ shellAuto: 0, pa: 50, shellAxis: 40 })).toBe(60);
    expect(at({ shellAuto: 1, pa: 50, shellAxis: 30 })).toBe(0);
    expect(at({ shellAuto: 1, pa: 50, shellAxis: 55 })).toBe(25);
  });
});

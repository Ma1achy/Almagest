import { describe, expect, it, vi } from 'vitest';
import { findScenario } from '../../../../../../src/makers/galaxy/presets/index';

type Sim = typeof import('../../../../../../src/makers/galaxy/sim/merger/sim');

// Each import after resetModules gets its own simulation cache.
async function freshSim(): Promise<Sim> {
  vi.resetModules();
  return import('../../../../../../src/makers/galaxy/sim/merger/sim');
}

function digest(state: ReturnType<Sim['evaluateDynamicalMerger']>) {
  return {
    cores: [state.core0, state.core1, state.sep, state.gasFraction, state.timeSinceCoalescence],
    flows: state.flows.map((f) => f && { disp: Array.from(f.disp), stretch: Array.from(f.stretch), relax: f.relax && Array.from(f.relax) }),
  };
}

describe('idle-time prewarm of the merger timeline', () => {
  it('resumes the integration exactly: prewarmed slices give the same timeline as one pass', async () => {
    const params = { ...structuredClone(findScenario('merger_coalescing').params) };
    const late = { ...params, mTime: 23 };
    const reference = digest((await freshSim()).evaluateDynamicalMerger(late));
    const sim = await freshSim();
    // Tiny budgets stop the integration between snapshots, often mid-way.
    let slices = 0;
    while (!sim.prewarmMerger({ ...params, mTime: 1 }, 0.05)) slices++;
    expect(slices).toBeGreaterThan(20);
    expect(digest(sim.evaluateDynamicalMerger(late))).toEqual(reference);
  }, 120000);
});

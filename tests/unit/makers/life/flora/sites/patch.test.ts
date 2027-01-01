import { expect, it } from 'vitest';
import { TALL_GRASSES, wantOf } from '../../../../../../src/makers/life/flora/herbs/grasses';
import { patchMean, patchShare } from '../../../../../../src/makers/life/flora/sites/patch';

const wants = Object.entries(TALL_GRASSES).map(([name, grass]) => [name, wantOf(grass)] as const), SIDE = 80, STEP_M = 1.7;
const field = (want: ReturnType<typeof wantOf>, q: number) => Array.from({ length: SIDE ** 2 }, (_, i) => patchShare(want, q, STEP_M * (i % SIDE), STEP_M * Math.floor(i / SIDE), 23));

it('gives a meadow the covers of the plots, the bare ones and the full ones too, not only their mean', () => {
  for (const [q, [name, want]] of wants.entries()) {
    const all = field(want, q).sort((a, b) => a - b), plots = want.plots!;
    expect(Math.abs(all.reduce((a, b) => a + b) / all.length - patchMean(want)), name + ' mean').toBeLessThan(0.08);
    for (const share of [0.25, 0.5, 0.75]) expect(Math.abs(all[Math.floor(share * all.length)]! - plots[Math.round(share * (plots.length - 1))]!), `${name} at ${share}`).toBeLessThan(0.2);
  }
});

it('lets other kinds lead in other places', () => {
  const fields = wants.map(([, want], q) => field(want, q).map(share => share * want.n)), leads = wants.map(() => 0);
  for (let i = 0; i < SIDE ** 2; i++) { const best = fields.reduce((a, f, q) => f[i]! > fields[a]![i]! ? q : a, 0); leads[best]!++; }
  expect(leads.filter(count => count > 0.02 * SIDE ** 2).length).toBeGreaterThanOrEqual(3);
});

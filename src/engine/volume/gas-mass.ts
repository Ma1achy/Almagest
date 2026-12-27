import type { AnalyticDiscGas } from '../../makers/galaxy/physics/gas/gas-field';

export function gasMass(gas: AnalyticDiscGas): number {
  const { profiles, maxR } = gas.tables, n = 256;
  let m = 0;
  for (let i = 0; i < n; i++) {
    const r = maxR * (i + .5) / n;
    m += (profiles.sigmaHI(r) + profiles.sigmaH2(r)) * r;
  }
  return m * 2 * Math.PI * 1e6 * maxR / n;
}

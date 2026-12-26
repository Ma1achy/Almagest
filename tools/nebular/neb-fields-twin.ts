// Prints the brick-volume field tables and their twin values at fixed
// probe states as JSON, for tests/neb-fields.spec.ts (Node's loader cannot
// import the JSON data the twin uses; vite-node can).
import { DIG_AGE_YR, DIG_LOG_U, compDust, compSample, compositionTable, nebBandTable, nebWeight } from '../../src/makers/galaxy/physics/nebular/fields';

const n = 256;
const comp = compositionTable(), neb = nebBandTable(['hst.acs.f814w', 'hst.acs.f658n', 'hst.acs.f435w']);
const pts: number[] = [], want: number[] = [];
for (let i = 0; i < n; i++) {
  const r = (k: number) => ((Math.sin(12.9898 * (i + 1) * (k + 1)) * 43758.5453) % 1 + 1) % 1;
  const p = [7 + 2.4 * r(0), r(1), 10 ** (5.7 + 1.6 * r(2)), -4 + 3 * r(3)];
  pts.push(...p);
  const d = compDust(comp, p[0]!, p[1]!, 0.2);
  want.push(...compSample(comp, p[0]!, p[1]!), ...nebWeight(neb, p[0]!, p[2]!, p[3]!), d.dustToGas, d.silicate);
}
process.stdout.write(JSON.stringify({ n, comp: Array.from(comp), neb: Array.from(neb), pts, want,
  frame: [1e15, 0, 0, 0], hii: [-3, 3e6, DIG_LOG_U, DIG_AGE_YR] }));

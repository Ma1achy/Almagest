// Write the measured inputs and the engine observables of every real-galaxy
// preset as JSON, for compare.py. Run from the root:
//   npx vite-node tools/real-galaxies/dump.ts <out.json>
import { writeFileSync } from 'node:fs';
import { findScenario } from '../../src/makers/galaxy/presets';
import { INEXPRESSIBLE, REAL_GALAXIES, skyOffsetArcsec } from '../../src/makers/galaxy/real-galaxies';
import { emittedObservables, engineGas, engineSfr } from './observables';

const rows = REAL_GALAXIES.map(g => {
  const p = findScenario(g.id).params;
  return {
    measured: g,
    satellitesArcsec: g.satellites.map(s => ({ name: s.name, offset: skyOffsetArcsec(g, s.raDeg, s.decDeg) })),
    params: p,
    engine: { sfr: engineSfr(p), ...engineGas(p), ...emittedObservables(p) },
    inexpressible: INEXPRESSIBLE[g.id],
  };
});
writeFileSync(process.argv[2]!, JSON.stringify(rows, null, 1));

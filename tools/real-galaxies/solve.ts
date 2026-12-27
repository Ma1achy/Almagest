// Re-solve the engine constants in src/makers/galaxy/catalogue/real-galaxies.ts (SOLVED):
// the pitch request, gas fraction, star-formation activity (knots) and dust
// scale that make the engine reproduce each galaxy's measured pitch, gas
// mass, SFR and dust mass. Run from the root:
//   npx vite-node tools/real-galaxies/solve.ts
// Paste the printed table into SOLVED; real-galaxies.test.ts locks it.
import { findScenario } from '../../src/makers/galaxy/presets';
import { REAL_GALAXIES, HELIUM_FACTOR, withMeasuredMass } from '../../src/makers/galaxy/catalogue/real-galaxies';
import { params as physics } from '../../src/makers/galaxy/physics/data/params';
import type { ProceduralGalaxyParams } from '../../src/makers/galaxy/types';

const DUST_REF = physics.dustRef as number;
import { engineGas, engineSfr } from './observables';

// Bisection, or the better end of the bracket when the target is out of reach.
function bisect(lo: number, hi: number, f: (x: number) => number, steps = 30) {
  let flo = f(lo);
  const fhi = f(hi);
  if (Math.sign(flo) === Math.sign(fhi)) return Math.abs(flo) < Math.abs(fhi) ? lo : hi;
  for (let i = 0; i < steps; i++) {
    const mid = (lo + hi) / 2, fm = f(mid);
    if (Math.sign(fm) === Math.sign(flo)) { lo = mid; flo = fm; } else hi = mid;
  }
  return (lo + hi) / 2;
}

const out: Record<string, object> = {};
for (const g of REAL_GALAXIES) {
  let p: ProceduralGalaxyParams = { ...findScenario(g.id).params };
  // The r-band luminosity that gives the measured mass depends on knots.
  const at = (patch: Partial<ProceduralGalaxyParams>) => withMeasuredMass({ ...p, ...patch }, g.stellarMassMsun);
  const gas = HELIUM_FACTOR * g.hydrogenMassMsun;
  for (let pass = 0; pass < 3; pass++) {
    p = at({ pitchDeg: bisect(1, 60, x => engineGas(at({ pitchDeg: x })).pitchDeg - g.pitchDeg, 20) });
    p = at({ gasFraction: bisect(1e-4, .95, x => engineSfr(at({ gasFraction: x })) - g.sfrMsunPerYr, 24) });
    const dust = g.dustMassMsun;
    p = at({ dust: dust === null ? DUST_REF : bisect(0, 1.6, x => engineGas(at({ dust: x })).dustMassMsun - dust, 24) });
  }
  const e = engineGas(p);
  out[g.id] = {
    pitchRequestDeg: +p.pitchDeg.toFixed(3), gasFraction: +p.gasFraction!.toFixed(5),
    dust: +p.dust.toFixed(4),
    check: { pitchDeg: e.pitchDeg, gasMsun: e.mHI + e.mH2, measuredGasMsun: gas, mH2: e.mH2, sfr: engineSfr(p), dustMsun: e.dustMassMsun },
  };
}
console.log(JSON.stringify(out, null, 1));

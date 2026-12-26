// Run with node_modules/.bin/vite-node tools/g1-dump.ts | python -I tools/g1-sheet.py output.png
import { GalaxyPotential } from '../src/makers/galaxy/physics/potential';
import { btfr, milkyWay, sequence } from '../tests/unit/g1-sample';

function curve(p: GalaxyPotential) {
  return {
    rd: p.rd, mass: p.stars.mass + p.bulge.mass, halo: p.halo.m200,
    rows: Array.from({ length: 320 }, (_, i) => {
      const r = i / 319 * 9 * p.rd;
      return [r, p.circularSpeed(r), p.halo.circularSpeed(r), Math.sqrt(p.stars.speedSquared(r)),
        Math.sqrt(p.gas.speedSquared(r)), p.bulge.circularSpeed(r)];
    }),
  };
}

const spiral = sequence('spiral');
const mw = new GalaxyPotential(milkyWay);
const batch = () => {
  const start = performance.now();
  let check = 0;
  for (let seed = 0; seed < 1000; seed++) {
    const p = new GalaxyPotential({ stellarMass: 5.5e10, gasMass: 1e10, seed });
    check += p.table.vc[200]!;
  }
  if (!Number.isFinite(check)) throw new Error('Non-finite speed');
  return (performance.now() - start) / 1000;
};
batch();
console.error('Median ms/build over five warm batches of 1000', Array.from({ length: 5 }, batch).sort()[2]);
console.log(JSON.stringify({
  curves: [spiral[0]!, mw, spiral[30]!].map(curve),
  spiral: spiral.map(btfr), moster: sequence('moster').map(btfr), mw: btfr(mw),
}));

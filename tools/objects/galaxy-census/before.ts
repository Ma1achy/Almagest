// The rules in use today, measured the same way: Surprise, and the deep field.
import { writeFileSync } from 'node:fs';
import { generateSurpriseGalaxy } from '../../../src/makers/galaxy/surprise';
import { galaxyInput, stellarBudget } from '../../../src/makers/galaxy/physics/galaxy-model';
import { galaxyScale } from '../../../src/makers/galaxy/scene/units';
import { fieldPopulation } from '../../../src/makers/galaxy/deep-field';
let s = 12345;
const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
const near: number[][] = [];
for (let i = 0; i < 6000; i++) {
  const { params: p } = generateSurpriseGalaxy(r, false);
  if (p.subjectMode === 'star') continue;
  const f = galaxyInput(p, true), g = f.phases;
  near.push([f.stellarMass, g ? g.mHI : 0, g ? g.mH2 : 0, g ? g.mH2 / g.depletion : 0, p.bulge, p.bar, p.arms, p.mergerActive ? 1 : 0, p.ring > 0 ? 1 : 0, galaxyScale(p)]);
}
writeFileSync(process.argv[2]!, JSON.stringify({ near, far: fieldPopulation.map(g => [g.z, g.mass, +g.passive, +g.irregular, g.radius]) }));

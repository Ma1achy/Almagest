import { writeFileSync } from 'node:fs';
import { drawBunches } from '../../../src/engine/simulate/surface/bunches';
import { library } from '../../../src/kinds/life/herb/library';
import { PLANT, type PlantId } from '../../../src/makers/life/flora/herbs/records';
import { OFF_M } from '../../../src/makers/life/flora/herbs/slots';
import '../../../src/makers/life/flora/trees/all';

const boundsM = Object.fromEntries(Object.keys(PLANT).sort().map(name => {
  let reachM = 0;
  for (const level of OFF_M) {
    drawBunches(library(name as PlantId, level), ({ p }) => {
      for (let i = 0; i < p.length; i += 3) reachM = Math.max(reachM, Math.hypot(p[i]!, p[i + 1]!, p[i + 2]!));
    });
  }
  return [name, reachM];
}));

writeFileSync(process.argv[2] ?? 'src/kinds/life/herb/bounds.json', JSON.stringify(boundsM, null, 2) + '\n');

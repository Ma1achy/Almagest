// npx vite-node tools/build/tables/herb-bounds.ts [FILE [PLANT...]]: how far each small plant reaches from its foot, by its meshes and by its strokes (after herb-strokes.ts); with names, those alone, laid into the file as it is
import { readFileSync, writeFileSync } from 'node:fs';
import { drawBunches } from '../../../src/engine/simulate/surface/bunches';
import { library } from '../../../src/kinds/life/herb/library';
import { heldStrokes } from '../../../src/kinds/life/herb/pack';
import { strokesReachM } from '../../measure/herbs/reach';
import { PLANT, type PlantId } from '../../../src/makers/life/flora/herbs/records';
import { OFF_M } from '../../../src/makers/life/flora/herbs/slots';
import '../../../src/makers/life/flora/trees/all';

const FILE = process.argv[2] ?? 'src/kinds/life/herb/bounds.json', only = process.argv.slice(3), kept: Record<string, number> = only.length ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
const measured = Object.fromEntries((only.length ? only : Object.keys(PLANT)).map(name => {
  let reachM = 0;
  for (const level of OFF_M) {
    drawBunches(library(name as PlantId, level), ({ p }) => {
      for (let i = 0; i < p.length; i += 3) reachM = Math.max(reachM, Math.hypot(p[i]!, p[i + 1]!, p[i + 2]!));
    });
  }
  return [name, Math.max(reachM, ...strokesReachM(heldStrokes(name as PlantId)))];
}));

const boundsM = Object.fromEntries(Object.entries({ ...kept, ...measured }).sort(([a], [b]) => a < b ? -1 : 1));
writeFileSync(FILE, JSON.stringify(boundsM, null, 2) + '\n');

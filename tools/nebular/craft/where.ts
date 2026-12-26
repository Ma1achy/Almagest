// Scene places of unpicked regions, for a camera: node run.mjs where.ts [count]
import { hasCrafted } from '../../../src/makers/galaxy/physics/nebular/crafted';
import { region, scene, unpicked } from './region';
import { YoungKind } from '../../../src/makers/galaxy/physics/nebular/young';
const s = scene(), out = unpicked(s, Number(process.argv[2] ?? 24)).map((c, i) => {
  const g = region(s, c, true, 16), jet = g.young!.bodies.find(b => b.kind === YoungKind.JET);
  return { i, id: c.id, live: hasCrafted(s.seed, c.key, c.ageMyr), centre: c.centre, pc: s.pc, kept: s.kept, used: g.map.absorbed.reduce((a, x, k) => a + x * g.map.solid[k]!, 0), meanR: g.map.meanR, trunk: g.craft!.pieces.find(p => p.kind === 'pillar')?.centre, jet: jet && { at: jet.at, size: jet.size } };
});
console.log(JSON.stringify(out));

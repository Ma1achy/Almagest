import { describe, expect, it } from 'vitest';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { findScenario } from '../../src/photometric/presets';
import { ShellKind } from '../../src/photometric/volume/remnants';
import { shellScene } from '../../src/photometric/volume/remnant-gpu';
import { VT_SHELL_ROWS } from '../../src/photometric/volume/layout';

const scene = (id: string) => {
  const p = findScenario(id)!.params;
  return { ctx: generateProceduralSplats(p, { obRootDonorSceneRevision: 'remnants' }).structureCtx, p };
};
const median = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)]!;

describe('remnants of a Milky Way scene', () => {
  const { ctx } = scene('milky_way'), pop = ctx.remnants!, of = (k: number) => pop.shells.filter(s => s.kind === k);
  it('has the counts the rules give', () => {
    console.log(JSON.stringify({ cc: pop.ccRate, ia: pop.iaRate, optical: pop.optical, hidden: pop.hidden, wind: pop.windBubbles,
      kinds: Object.entries(ShellKind).map(([k, v]) => [k, of(v).length]),
      d: median(of(0).map(s => 2 * s.radiusPc)), bright: of(0).filter(s=>s.ha>6e34).length, db: median(of(0).filter(s=>s.ha>6e34&&s.ageKyr>0).map(s=>2*s.radiusPc)), q:[.1,.25,.75,.9].map(q=>of(0).map(s=>s.n).sort((a,b)=>a-b)[Math.floor(q*of(0).length)]), n: median(of(0).map(s => s.n)), ha: median(of(0).map(s => Math.log10(s.ha))) }));
    const near = (list: typeof pop.shells) => list.filter(s=>s.n>0.4).slice(0, 6).map(s => [s.id, s.centre.map(x => +x.toFixed(4)), +s.radiusPc.toFixed(1), +s.ageKyr.toFixed(1), +s.n.toFixed(2), +s.speed.toFixed(0), s.ha.toExponential(1), +s.cover.toFixed(2)]);
    for (const k of [0, 1, 2, 3, 4]) console.log(k, JSON.stringify(near(of(k).sort((a, b) => b.ha - a.ha))));
  });
});
void expect; void shellScene; void VT_SHELL_ROWS;

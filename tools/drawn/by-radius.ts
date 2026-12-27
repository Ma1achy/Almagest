/**
 * Dots by distance from the middle: how many of each hundred lie in each half scale length, on the first engine's page and in this engine's two ways of laying them, with what the galaxy's stars and its light would ask for.
 * node tools/drawn/run.mjs tools/drawn/by-radius.ts SCENARIO...
 */
import { readFileSync } from 'node:fs';
import { drawnScene } from '../../src/engine/drawn/placement/anchors';
import { firstDots } from '../../src/engine/drawn/lines/dots';
import { openedAs, pageAsk } from '../../src/engine/drawn/lines/page/index';
import { PagePicture } from '../../src/engine/drawn/lines/page/picture';
import { FIRST } from '../../src/engine/drawn/lines/dots';
import type { FirstSheets } from '../../src/engine/drawn/lines/galaxy/scene';
import { DRAWN } from '../../src/engine/drawn/paint/stage';
import { findScenario } from '../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../src/makers/galaxy/presets/procedural/index';
import type { ObsState } from '../../src/makers/galaxy/types';
import { ensureParamDefaults } from '../../src/session/defaults';

const json = (n: string) => JSON.parse(readFileSync(`public/drawn/${n}.json`, 'utf8')), sheets = { strokes: json('strokes'), penlines: json('penlines'), dots: firstDots(json('dots')), cores: json('cores'), sketches: json('sketches') } as FirstSheets, eye = { incl: 0, az: 0, pa: 0, winding: 1, zoom: 1 };
for (const id of process.argv.slice(2)) {
  const s = findScenario(id), params = ensureParamDefaults(structuredClone(s.params)), of = (r: Iterable<number>) => { const n = new Array<number>(9).fill(0); let all = 0; for (const v of r) { n[Math.min(8, Math.floor(2 * v))]!++; all++; } return `${String(all).padStart(7)}  ${n.map(v => (100 * v / all).toFixed(1).padStart(5)).join(' ')}`; };
  const ask = pageAsk(params, { redshiftZ: 0, ...s.obsPatch, drawn: openedAs({ mode: 'ink' }, s.id) } as ObsState)!, { layers } = new PagePicture(ask, sheets, [], eye).layers(eye, 1), theirs = layers.flatMap(l => l.kind === 'sprites' && l.atlas === 'dots' && l.pop ? l.instances.map(q => Math.hypot(q.x - 400, q.y - 400) / 84) : []);
  const g = generateProceduralSplats(params), d = drawnScene(g, DRAWN.anchors, 256, 160, sheets), A = d.anchors, r = Array.from({ length: A.n }, (_, i) => Math.hypot(A.x[i]!, A.y[i]!));
  console.log(`${id}\n                  dots  0-.5  .5-1 1-1.5 1.5-2 2-2.5 2.5-3 3-3.5 3.5-4  more\nfirst engine   ${of(theirs)}\nours, 'first'  ${of(r.filter((_, i) => d.laid![2 * i + 1]! % 1 * A.n < FIRST.marks))}\nall places     ${of(r)}\nold stars only ${of(r.filter((_, i) => A.part[i] === 4))}\nits star field ${of(r.filter((_, i) => A.stands?.[i]))}`);
}

/** Every mix of the body trace's optional parts that a scene can have (a hole with its disc, bent light, a star's corona and a nova's shell never stand in one, body/pass.ts), for the parser (tools/kinds/naga.mjs) and for tests/unit/body-parts.test.ts. */
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import type { TracePart } from '../../../src/photometric/body/parts';
import { birthPart } from '../../../src/photometric/body/birth/layer';
import { holePart } from '../../../src/photometric/body/hole/layer';
import { livingPart } from '../../../src/photometric/body/living/compose';
import { ringPart } from '../../../src/photometric/body/ring';
import { closePart } from '../../../src/photometric/body/land/close';
import { smallPart } from '../../../src/photometric/body/small';
import { starPart } from '../../../src/photometric/body/star';
import { neutronPart } from '../../../src/photometric/body/neutron';
import { feedingPart } from '../../../src/photometric/body/feeding';
import { gasPart } from '../../../src/photometric/body/gas-star';
import { coronaPart } from '../../../src/photometric/body/corona';
import { shellPart } from '../../../src/photometric/body/nova-shell';
import { giantPart } from '../../../src/photometric/body/giant';
import { matNearPart } from '../../../src/photometric/body/mat-near';
import { cellsPart } from '../../../src/photometric/body/cells';
import { quarryPart } from '../../../src/photometric/body/quarry';
import { matPart } from '../../../src/photometric/body/mat';
import { sunPart } from '../../../src/photometric/body/sun';
import { thrownPart } from '../../../src/photometric/body/thrown';
import { sunviewPart } from '../../../src/photometric/body/sunview';
import { townsPart } from '../../../src/photometric/body/lamps';
import { fumePart } from '../../../src/photometric/body/fume';
import { thingSunPart } from '../../../src/photometric/body/thingsun';
import { zodiacPart } from '../../../src/photometric/body/zodiac';
import { bentPart } from '../../../src/photometric/lens/view';

export const parts: readonly TracePart[] = [smallPart, cellsPart, birthPart, quarryPart, livingPart, sunPart, giantPart, starPart, ringPart, holePart, closePart, sunviewPart, townsPart, thingSunPart, zodiacPart, thrownPart, neutronPart, feedingPart, gasPart, coronaPart, shellPart, matNearPart, matPart, bentPart];
/** The one place for a texture of whole numbers: no two of these stand in one scene (body/pass.ts). */
const one = [bentPart, holePart, coronaPart, shellPart, matNearPart, cellsPart, quarryPart];
/** Those that came one by one: each alone, beside every other one, and all together. Of the rest every mix. The text is a sum of the parts' texts, so what two of them do to each other shows in a pair. */
const later = [smallPart, cellsPart, birthPart, quarryPart, sunviewPart, townsPart, thingSunPart, neutronPart, feedingPart, gasPart, coronaPart, shellPart, matNearPart, matPart, bentPart], first = parts.filter(p => !later.includes(p));
/** Everything at once: with the hole, and with bent light in its place. */
export const whole = one.map(o => parts.filter(p => p === o || !one.includes(p)));
export const mixes = (): Record<string, string> => Object.fromEntries([...Array.from({ length: 1 << first.length }, (_, m) => first.filter((_, i) => m >> i & 1)), ...later.map(p => [p]), ...later.flatMap(p => parts.filter(q => parts.indexOf(q) > parts.indexOf(p) || first.includes(q)).map(q => parts.filter(x => x === p || x === q))), [sunPart, matPart], [sunPart, matPart, matNearPart], ...whole]
  // The growth over a star reads that star's rows: it never stands without the Sun's part (body/pass.ts).
  .filter(on => one.filter(p => on.includes(p)).length < 2 && (!on.includes(matPart) || on.includes(sunPart)) && (!on.includes(matNearPart) || on.includes(matPart))).map(on => [`trace${on.map(p => `-${p.id}`).join('')}`, bodyTraceCode(on)]));
/** With fire and smoke in the air: alone, on a living world, close to its ground, and with everything. */
export const smoky = (): Record<string, string> => Object.fromEntries([[], [livingPart], [livingPart, closePart], ...whole].map(on => [`trace-fume${on.map(p => `-${p.id}`).join('')}`, bodyTraceCode([...on, fumePart])]));

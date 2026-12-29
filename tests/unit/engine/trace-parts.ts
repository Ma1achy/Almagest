/** Every mix of the body trace's optional parts that a scene can have (a hole with its disc and bent light never stand in one, body/pass.ts), for the parser (tools/kinds/naga.mjs) and for tests/unit/body-parts.test.ts. */
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import type { TracePart } from '../../../src/photometric/body/parts';
import { birthPart } from '../../../src/photometric/body/birth/layer';
import { holePart } from '../../../src/photometric/body/hole/layer';
import { livingPart } from '../../../src/photometric/body/living/compose';
import { ringPart } from '../../../src/photometric/body/ring';
import { closePart } from '../../../src/photometric/body/land/close';
import { smallPart } from '../../../src/photometric/body/small';
import { starPart } from '../../../src/photometric/body/star';
import { giantPart } from '../../../src/photometric/body/giant';
import { sunPart } from '../../../src/photometric/body/sun';
import { thrownPart } from '../../../src/photometric/body/thrown';
import { sunviewPart } from '../../../src/photometric/body/sunview';
import { townsPart } from '../../../src/photometric/body/lamps';
import { fumePart } from '../../../src/photometric/body/fume';
import { thingSunPart } from '../../../src/photometric/body/thingsun';
import { auroraPart } from '../../../src/photometric/body/aurora';
import { miragePart } from '../../../src/photometric/body/mirage';
import { zodiacPart } from '../../../src/photometric/body/zodiac';
import { bentPart } from '../../../src/photometric/lens/view';

export const parts: readonly TracePart[] = [smallPart, birthPart, livingPart, sunPart, giantPart, starPart, ringPart, holePart, closePart, sunviewPart, townsPart, thingSunPart, zodiacPart, thrownPart, bentPart, auroraPart, miragePart];
/** Those that came one by one: each alone, beside every other one, and all together. Of the rest every mix. The text is a sum of the parts' texts, so what two of them do to each other shows in a pair. */
const later = [smallPart, birthPart, sunviewPart, townsPart, thingSunPart, bentPart, auroraPart, miragePart], first = parts.filter(p => !later.includes(p));
/** Everything at once: with the hole, and with bent light in its place. */
export const whole = [bentPart, holePart].map(out => parts.filter(p => p !== out));
export const mixes = (): Record<string, string> => Object.fromEntries([...Array.from({ length: 1 << first.length }, (_, m) => first.filter((_, i) => m >> i & 1)), ...later.map(p => [p]), ...later.flatMap(p => parts.filter(q => parts.indexOf(q) > parts.indexOf(p) || first.includes(q)).map(q => parts.filter(x => x === p || x === q))), ...whole]
  .filter(on => !(on.includes(holePart) && on.includes(bentPart))).map(on => [`trace${on.map(p => `-${p.id}`).join('')}`, bodyTraceCode(on)]));
/** With fire and smoke in the air: alone, on a living world, close to its ground, and with everything. */
export const smoky = (): Record<string, string> => Object.fromEntries([[], [livingPart], [livingPart, closePart], ...whole].map(on => [`trace-fume${on.map(p => `-${p.id}`).join('')}`, bodyTraceCode([...on, fumePart])]));

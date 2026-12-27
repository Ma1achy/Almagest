/** Every mix of the body trace's optional parts that a scene can have (a hole with its disc, bent light, a star's corona and a nova's shell never stand in one, engine/body/pass.ts), for the parser (tools/kinds/naga.mjs) and for tests/unit/body-parts.test.ts. */
import { shortTrace, sortCode } from '../../../src/engine/body/tile-code';
import { bodyTraceCode, markedTrace } from '../../../src/engine/body/pass';
import type { TracePart } from '../../../src/engine/body/trace-part.gpu';
import { birthPart } from '../../../src/kinds/young-disc/layer';
import { holePart } from '../../../src/kinds/black-hole/layer';
import { livingPart } from '../../../src/kinds/planet/living/compose';
import { ringPart } from '../../../src/kinds/ring/ring';
import { closePart } from '../../../src/kinds/planet/land/close';
import { smallPart } from '../../../src/engine/body/small';
import { starPart } from '../../../src/kinds/star/star';
import { neutronPart } from '../../../src/kinds/star/neutron';
import { feedingPart } from '../../../src/kinds/star/feeding';
import { gasPart } from '../../../src/kinds/star/gas-star';
import { coronaPart } from '../../../src/kinds/star/corona';
import { shellPart } from '../../../src/kinds/star/nova-shell';
import { giantPart } from '../../../src/kinds/star/giant';
import { sunPart } from '../../../src/kinds/star/sun';
import { thrownPart } from '../../../src/engine/body/thrown';
import { sunviewPart } from '../../../src/engine/body/sunview';
import { townsPart } from '../../../src/engine/body/lamps';
import { mistPart } from '../../../src/engine/body/mist-part';
import { gasBallPart, ringFormsPart, tiltedPart } from '../../../src/engine/body/cut';
import { fumePart } from '../../../src/engine/body/fume';
import { thingSunPart } from '../../../src/engine/body/thingsun';
import { auroraPart } from '../../../src/engine/body/aurora';
import { miragePart } from '../../../src/engine/body/mirage';
import { zodiacPart } from '../../../src/engine/body/zodiac';
import { bentPart } from '../../../src/engine/light/lens/view';

export const parts: readonly TracePart[] = [smallPart, birthPart, livingPart, sunPart, giantPart, starPart, ringPart, holePart, closePart, sunviewPart, townsPart, thingSunPart, zodiacPart, thrownPart, neutronPart, feedingPart, gasPart, coronaPart, shellPart, bentPart, auroraPart, miragePart, gasBallPart, tiltedPart, ringFormsPart, mistPart];
/** The one place for a texture of whole numbers: no two of these stand in one scene (engine/body/pass.ts). */
const one = [bentPart, holePart, coronaPart, shellPart];
/** Those that came one by one: each alone, beside every other one, and all together. Of the rest every mix. The text is a sum of the parts' texts, so what two of them do to each other shows in a pair. */
const later = [smallPart, birthPart, sunviewPart, townsPart, thingSunPart, neutronPart, feedingPart, gasPart, coronaPart, shellPart, bentPart, auroraPart, miragePart, gasBallPart, tiltedPart, ringFormsPart, mistPart], first = parts.filter(p => !later.includes(p));
/** Everything at once: with the hole, and with bent light in its place. */
export const whole = one.map(o => parts.filter(p => p === o || !one.includes(p)));
export const mixes = (text = bodyTraceCode): Record<string, string> => Object.fromEntries([...Array.from({ length: 1 << first.length }, (_, m) => first.filter((_, i) => m >> i & 1)), ...later.map(p => [p]), ...later.flatMap(p => parts.filter(q => parts.indexOf(q) > parts.indexOf(p) || first.includes(q)).map(q => parts.filter(x => x === p || x === q))), ...whole]
  .filter(on => one.filter(p => on.includes(p)).length < 2).map(on => [`trace${on.map(p => `-${p.id}`).join('')}`, text(on)]));
/** With fire and smoke in the air: alone, on a living world, close to its ground, and with everything. */
export const smoky = (text = bodyTraceCode): Record<string, string> => Object.fromEntries([[], [livingPart], [livingPart, closePart], ...whole].map(on => [`trace-fume${on.map(p => `-${p.id}`).join('')}`, text([...on, fumePart])]));

export function* tileKernels(): Generator<[string, string]> {
  const bare = markedTrace();
  for (const kind of ['clear', 'points', 'faces'] as const) for (const mirror of [false, true]) yield [kind + (mirror ? '-mirror' : ''), shortTrace(bare, kind, mirror)];
  const bounds = [ringPart, zodiacPart, sunPart, giantPart];
  for (let mask = 0; mask < 1 << bounds.length; mask++) {
    const on = bounds.filter((_, i) => mask & (1 << i));
    yield ['sort-' + (on.map(p => p.id).join('+') || 'bare'), sortCode(bare, on)];
  }
}

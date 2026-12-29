/** Every mix of the body trace's optional parts, for the parser (tools/kinds/naga.mjs) and for tests/unit/body-parts.test.ts. */
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import type { TracePart } from '../../../src/photometric/body/parts';
import { holePart } from '../../../src/photometric/body/hole/layer';
import { livingPart } from '../../../src/photometric/body/living/compose';
import { ringPart } from '../../../src/photometric/body/ring';
import { closePart } from '../../../src/photometric/body/land/close';
import { starPart } from '../../../src/photometric/body/star';
import { giantPart } from '../../../src/photometric/body/giant';
import { sunPart } from '../../../src/photometric/body/sun';
import { thrownPart } from '../../../src/photometric/body/thrown';
import { fumePart } from '../../../src/photometric/body/fume';
import { zodiacPart } from '../../../src/photometric/body/zodiac';

export const parts: readonly TracePart[] = [livingPart, sunPart, giantPart, starPart, ringPart, holePart, closePart, zodiacPart, thrownPart];
export const mixes = (): Record<string, string> => Object.fromEntries(Array.from({ length: 1 << parts.length }, (_, m) => { const on = parts.filter((_, i) => m >> i & 1); return [`trace${on.map(p => `-${p.id}`).join('')}`, bodyTraceCode(on)]; }));
/** With fire and smoke in the air: alone, on a living world, close to its ground, and with everything. */
export const smoky = (): Record<string, string> => Object.fromEntries([[], [livingPart], [livingPart, closePart], [...parts]].map(on => [`trace-fume${on.map(p => `-${p.id}`).join('')}`, bodyTraceCode([...on, fumePart])]));

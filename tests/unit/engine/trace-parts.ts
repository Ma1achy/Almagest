/** Every mix of the body trace's optional parts, for the parser (tools/kinds/naga.mjs) and for tests/unit/body-parts.test.ts. */
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import type { TracePart } from '../../../src/photometric/body/parts';
import { holePart } from '../../../src/photometric/body/hole/layer';
import { ringPart } from '../../../src/photometric/body/ring';
import { closePart } from '../../../src/photometric/body/land/close';
import { starPart } from '../../../src/photometric/body/star';

/** Stands for the living planet until its port hangs on the places: it uses every name that place promises. */
export const livingStandIn: TracePart = { id: 'living', module: '@group(2) @binding(0) var<uniform> living_stand_in: vec4f;', at: {
  surface: `if (b.id == u32(living_stand_in.x) && r_px > LAND_PX) {
  light += through * f32(id.x) * cos_t * sin_t * inside * pixel * select(1.0, 2.0, narrow);
  through *= 0.5;
  if (dist == 0.0) { dist = b.dist; }
  continue;
}`,
  beam: 'beam *= living_stand_in.y * dot(hit.at, l.dir) * f32(k + body);' } };
export const parts: readonly TracePart[] = [livingStandIn, starPart, ringPart, holePart, closePart];
export const mixes = (): Record<string, string> => Object.fromEntries(Array.from({ length: 1 << parts.length }, (_, m) => { const on = parts.filter((_, i) => m >> i & 1); return [`trace${on.map(p => `-${p.id}`).join('')}`, bodyTraceCode(on)]; }));

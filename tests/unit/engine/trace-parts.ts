/** Every mix of the body trace's optional parts, for the parser (tools/kinds/naga.mjs) and for tests/unit/body-parts.test.ts. */
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import type { TracePart } from '../../../src/photometric/body/parts';
import { ringPart } from '../../../src/photometric/body/ring';

/** Stands for the living planet until its port hangs on the places: it uses every name that place promises. */
export const livingStandIn: TracePart = { id: 'living', module: '@group(2) @binding(0) var<uniform> living_stand_in: vec4f;', at: {
  surface: `if (b.id == u32(living_stand_in.x) && r_px > LAND_PX) {
  light += through * f32(id.x) * cos_t * sin_t * inside * pixel * select(1.0, 2.0, narrow);
  through *= 0.5;
  if (dist == 0.0) { dist = b.dist; }
  continue;
}`,
  beam: 'beam *= living_stand_in.y * dot(hit.at, l.dir) * f32(k + body);' } };
export const starStandIn: TracePart = { id: 'star', module: '@group(0) @binding(19) var<uniform> star_stand_in: vec4f;', at: {
  over: 'if (b.star > 0.5 && !airy) { light += through * star_stand_in.x * dot(eye, d); }',
  leaving: 'if (b.star > 0.5 && star_stand_in.y > 0.5) { return b.glow * mu * normal; }' } };
export const parts: readonly TracePart[] = [livingStandIn, starStandIn, ringPart];
export const mixes = (): Record<string, string> => Object.fromEntries(Array.from({ length: 1 << parts.length }, (_, m) => { const on = parts.filter((_, i) => m >> i & 1); return [`trace${on.map(p => `-${p.id}`).join('')}`, bodyTraceCode(on)]; }));

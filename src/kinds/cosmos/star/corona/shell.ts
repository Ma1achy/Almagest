import shellWgsl from './nova-shell.wgsl?raw';
import type { TracePart } from '../../../../engine/render/worlds/trace-part.gpu';

export const shellPart: TracePart = { id: 'novashell', module: shellWgsl, at: { end: 'light += through * nv_light(id.xy);' } };

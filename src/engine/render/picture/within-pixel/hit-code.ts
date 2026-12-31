import surfaceHit from '../../shaders/surface-hit.wgsl?raw';
import tight from '../../shaders/tight.wgsl?raw';
import lookHit from '../../shaders/look-hit.wgsl?raw';
import whole from '../../shaders/hit-whole.wgsl?raw';
import look from '../../shaders/hit-look.wgsl?raw';

export const HIT_KINDS = ['whole', 'look'] as const;
export type HitKind = typeof HIT_KINDS[number];

export const hitCode = (code: string, kind: HitKind): string => kind === 'whole'
  ? [surfaceHit, code.replace('// #place hits', () => whole)].join('\n')
  : [tight, surfaceHit, lookHit, code.replace('array<PictureHit>', 'array<vec4u>').replace('// #place hits', () => look)].join('\n');

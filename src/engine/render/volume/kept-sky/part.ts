import type { VolumeShaderPart } from '../../picture/contract';
import picture from './shaders/picture.wgsl?raw';
import read from './shaders/read.wgsl?raw';
import texel from './shaders/texel.wgsl?raw';

export const KEPT_SKY_HOOK = 12;

export const keptSkyPart: VolumeShaderPart = {
  id: 'kept-sky', space: 'deep', hookId: KEPT_SKY_HOOK, modules: [texel, read, picture],
  spanFn: 'keptSkySpan', goFn: 'keptSkyGo', beginFn: 'keptSkyBegin', readingFn: 'keptSkyReading',
};

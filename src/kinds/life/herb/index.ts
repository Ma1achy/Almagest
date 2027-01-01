export * from './world';
import { BARE, BLADES, herb as world } from './world';
import { EYES_AT, STROKE_SHARE } from '../../../engine/simulate/surface/strokes';
import { ALONE, STROKES, HEAD, LIES_WORDS, LONG, STROKE_WORDS, THIN_BITS } from './strokes';
import { NO_WIDER } from '../../../engine/simulate/surface/strokes';
import { drawnKind } from '../../../engine/run/things/kind';
import { leafDressWgsl } from '../../../engine/render/matter/dress/text';
import floraWgsl from '../../../engine/render/shaders/flora.wgsl?raw';
import skinWgsl from './skin.wgsl?raw';
import herbWgsl from './draw.wgsl?raw';

export const herb = drawnKind(world, { wgsl: `${floraWgsl}\n${leafDressWgsl}\nconst HERB_BLADES = array<u32, ${BLADES.length}>(${BLADES.map(n => n + 'u').join()});\nconst HERB_FIRST = ${BLADES.length}u;\nconst HERB_BARE = ${BARE}u;\nconst STROKE_HEAD = ${HEAD}u;\nconst STROKE_WORDS = ${STROKE_WORDS}u;\nconst STROKE_LONG = vec3f(${LONG.join()});\nconst STROKE_THIN = vec3f(${THIN_BITS.join()});\nconst STROKE_WIDE = ${NO_WIDER.toFixed(2)};\nconst LIES_WORDS = ${LIES_WORDS}u;\nconst STROKE_SHARE = ${STROKE_SHARE.toFixed(2)};\nconst EYES_AT = vec2f(${EYES_AT.join()});\nconst STROKES_ALONE = ${ALONE.toFixed(1)};\nconst STROKE_STEP = array<u32, ${BLADES.length}>(${BLADES.map(n => Math.max(0, STROKES.indexOf(n / 2 as never)) + 'u').join()});\n${skinWgsl}\n${herbWgsl}`, sky: true, covers: BLADES.length });

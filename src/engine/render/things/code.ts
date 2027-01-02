import { reachableShader } from '../matter/surface/reachable';
import { wgslName, type AnyDrawnKind } from '../../run/things/kind';
import { FAMILIES } from '../../simulate/matter/families/index';
import { matterCode } from '../matter/compose';
import coverWgsl from '../crowds/cover.wgsl?raw';
import coveredWgsl from './covered.wgsl?raw';
import wholeWgsl from './whole.wgsl?raw';
import thinWgsl from '../crowds/thin.wgsl?raw';
import { SAMPLES } from './pipes.gpu';
import { rayStartCode } from '../picture/grain/ray-start';
import passingWgsl from '../crowds/passing.wgsl?raw';
import sunlightWgsl from '../matter/surface/sunlight.wgsl?raw';
import shaftWgsl from '../matter/surface/shaft.wgsl?raw';
import kindWgsl from '../shaders/kind.wgsl?raw';
import phaseWgsl from '../shaders/phase.wgsl?raw';
import srgbWgsl from '../shaders/srgb.wgsl?raw';
import drawWgsl from './draw.wgsl?raw';
import apart from '../../../core/physics/frames/apart.wgsl?raw';
import headWgsl from './head.wgsl?raw';
import { layoutsOf } from './layouts';
import motionWgsl from '../../../makers/shared/motion/law.wgsl?raw';
import windWgsl from './wind/bend.wgsl?raw';
import shadeWgsl from './shade/sample.wgsl?raw';

// source: matter/families/section.wgsl reads the rock that a fragment was cut from
const ROCKS = ['layered', 'crystal'];
const SWAY = reachableShader(motionWgsl, ['tree_sway_hz']);
const PLACE = /\bKIND_/g;

export function programCode(kind: AnyDrawnKind): string {
  const { row, piece } = layoutsOf(kind), name = wgslName(kind.id), films = /\bposed_film\b/.test(kind.gpu.wgsl);
  return reachableShader([apart, srgbWgsl, phaseWgsl, sunlightWgsl, shaftWgsl, thinWgsl, passingWgsl, rayStartCode.replace('@binding(8)', '@binding(12)'), `const SEEN_SAMPLES = ${SAMPLES}u;\nconst COVERS_BELOW = ${kind.gpu.covers ?? 0}u;`, ...(kind.gpu.covers ? [coverWgsl, coveredWgsl] : [wholeWgsl]), SWAY, windWgsl, `const PIECE_WORDS = ${piece.words}u;`, kindWgsl, headWgsl,
    matterCode(FAMILIES, new Set(kind.matter ?? ROCKS), { soil: kind.gpu.wgsl.includes('maker_loose') }), row.wgsl(name), piece.fields.length ? piece.wgsl(name + '_piece') : '', kind.gpu.wgsl,
    shadeWgsl, `fn film_posed() -> bool { return ${films ? 'posed_film' : 'false'}; }`, drawWgsl.replace(PLACE, name + '_')].join('\n'));
}

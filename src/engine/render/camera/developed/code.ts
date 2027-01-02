import constants from '../../../../generated/shaders/constants.gen.wgsl?raw';
import { RIM_TEXELS } from '../graph/glare';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import pointTypes from '../../points/point-types.wgsl?raw';
import neutralFilm from '../../shaders/neutral-film.wgsl?raw';
import spread from '../../shaders/spread.wgsl?raw';
import unsound from '../../shaders/unsound.wgsl?raw';
import srgb from '../../shaders/srgb.wgsl?raw';
import packed from '../../volume/light/packed.wgsl?raw';
import lookCommon from '../look-common.wgsl?raw';
import pyramid from '../look.wgsl?raw';
import histogram from '../meter/auto-exposure-hist.wgsl?raw';
import bins from '../meter/bins.wgsl?raw';
import reading from '../meter/light-reading.wgsl?raw';
import gather from './gather.wgsl?raw';
import lattice from '../../../../core/random/lattice.wgsl?raw';
import numbers from '../../../../core/math/numbers.wgsl?raw';
import recipe from './recipe.wgsl?raw';
import tone from './tone.wgsl?raw';
import world from './world.wgsl?raw';

const files: Readonly<Record<string, string>> = {
  'engine/render/camera/look.wgsl': pyramid,
  'engine/render/camera/look-common.wgsl': lookCommon,
  'engine/render/camera/meter/auto-exposure-hist.wgsl': histogram,
  'engine/render/camera/meter/bins.wgsl': bins,
  'engine/render/camera/meter/light-reading.wgsl': reading,
  'engine/render/camera/developed/gather.wgsl': gather,
  'engine/render/camera/developed/tone.wgsl': tone,
  'engine/render/camera/developed/recipe.wgsl': recipe,
  'engine/render/camera/developed/world.wgsl': world,
  'core/math/numbers.wgsl': numbers,
  'core/random/lattice.wgsl': lattice,
  'engine/render/points/point-types.wgsl': pointTypes,
  'engine/render/shaders/neutral-film.wgsl': neutralFilm,
  'engine/render/shaders/spread.wgsl': spread,
  'engine/render/shaders/srgb.wgsl': srgb,
  'engine/render/shaders/unsound.wgsl': unsound,
  'engine/render/volume/light/packed.wgsl': packed,
  'generated/shaders/constants.gen.wgsl': constants,
};
const joined = (entry: string) => resolveWgslModule('engine/render/' + entry, files);

const pyramidWords = `const LOOK_BEYOND = ${RIM_TEXELS};\n`;
export const gatherCode = () => joined('camera/developed/gather.wgsl');
export const meterCode = () => joined('camera/meter/auto-exposure-hist.wgsl');
export const pyramidCode = () => pyramidWords + joined('camera/look.wgsl');
export const toneCode = () => pyramidWords + joined('camera/developed/tone.wgsl');

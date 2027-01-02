import beckmann from '../../../core/physics/light/within/beckmann.wgsl?raw';
import rayStepWgsl from '../../../core/math/integration/ray-step.wgsl?raw';
import grains from './grains.wgsl?raw';
import focus from './focus.wgsl?raw';
import harmonic from './harmonic.wgsl?raw';
import attenuation from './attenuation.wgsl?raw';
import erf from '../../../core/math/integration/erf.wgsl?raw';
import surfaceHit from '../shaders/surface-hit.wgsl?raw';
import hits from './hits.wgsl?raw';
import suspension from './suspension.wgsl?raw';
import ambient from './ambient.wgsl?raw';
import diffusion from './diffusion.wgsl?raw';
import falloff from '../../../core/physics/light/falloff.wgsl?raw';
import schlick from '../../../core/physics/light/schlick.wgsl?raw';
import fresnel from '../../../core/physics/light/fresnel.wgsl?raw';
import front from '../../../core/physics/light/front.wgsl?raw';
import gradient from '../../../core/random/gradient.wgsl?raw';
import lattice from '../../../core/random/lattice.wgsl?raw';
import phase from '../shaders/phase.wgsl?raw';
import air from './air.wgsl?raw';
import bodies from './bodies.wgsl?raw';
import caustics from './caustics.wgsl?raw';
import coating from './coating.wgsl?raw';
import solid from './solid.wgsl?raw';
import events from './events.wgsl?raw';
import compose from './compose.wgsl?raw';
import film from './film.wgsl?raw';
import glitter from './glitter.wgsl?raw';
import lamps from './lamps.wgsl?raw';
import optics from './optics.wgsl?raw';
import sheets from './sheets.wgsl?raw';
import transport from './transport.wgsl?raw';
import waves from './waves.wgsl?raw';
import distanceField from './distance-field.wgsl?raw';
import media from './media.wgsl?raw';
import waterField from './water-field.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';

const modules = {
  'engine/render/clear/focus.wgsl': focus,
  'engine/render/clear/grains.wgsl': grains,
  'engine/render/clear/harmonic.wgsl': harmonic,
  'engine/render/clear/attenuation.wgsl': attenuation,
  'engine/render/shaders/surface-hit.wgsl': surfaceHit,
  'engine/render/clear/hits.wgsl': hits,
  'core/math/integration/erf.wgsl': erf,
  'core/physics/light/within/beckmann.wgsl': beckmann,
  'core/physics/light/falloff.wgsl': falloff,
  'core/physics/light/fresnel.wgsl': fresnel,
  'core/physics/light/schlick.wgsl': schlick,
  'core/physics/light/front.wgsl': front,
  'core/random/gradient.wgsl': gradient,
  'core/random/lattice.wgsl': lattice,
  'engine/render/clear/suspension.wgsl': suspension,
  'engine/render/clear/air.wgsl': air,
  'engine/render/clear/ambient.wgsl': ambient,
  'engine/render/clear/diffusion.wgsl': diffusion,
  'engine/render/clear/bodies.wgsl': bodies,
  'engine/render/clear/caustics.wgsl': caustics,
  'engine/render/clear/coating.wgsl': coating,
  'engine/render/clear/solid.wgsl': solid,
  'engine/render/clear/events.wgsl': events,
  'engine/render/clear/compose.wgsl': compose,
  'engine/render/clear/distance-field.wgsl': distanceField,
  'core/math/integration/ray-step.wgsl': rayStepWgsl,
  'engine/render/clear/film.wgsl': film,
  'engine/render/clear/glitter.wgsl': glitter,
  'engine/render/clear/lamps.wgsl': lamps,
  'engine/render/clear/media.wgsl': media,
  'engine/render/clear/optics.wgsl': optics,
  'engine/render/clear/sheets.wgsl': sheets,
  'engine/render/clear/water-field.wgsl': waterField,
  'engine/render/clear/transport.wgsl': transport,
  'engine/render/clear/waves.wgsl': waves,
  'engine/render/shaders/phase.wgsl': phase,
};

export const clearComposeCode = () => resolveWgslModule('engine/render/clear/compose.wgsl', modules);
export const clearHitsCode = () => resolveWgslModule('engine/render/clear/hits.wgsl', modules);

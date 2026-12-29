import { surfaceChannels, type SurfaceChannel } from '../../matter/surface/channels';
import type { OnBare } from '../view-forms.dev';

const greys = ['#000000', '#ffffff'];
const colour = 'Colour as seen. The number is linear brightness';
const axes = 'Red, green and blue show the local axes. Read the angle to the eye';
const flux = 'Colours use the picture exposure. Read brightness before exposure';

export function materialForm(id: SurfaceChannel, heat: readonly string[]): OnBare {
  const i = surfaceChannels.indexOf(id);
  const key = (unit: string, scale: string, range?: readonly [number, number], colours = heat): OnBare =>
    ({ scale, look: { what: 'matter', channel: [i, 0, 0, 0], unit, range, colours } });
  switch (id) {
    case 'shape-normal': case 'relief-normal': return key('°', axes, [0, 180], ['#8080ff', '#808080', '#808000']);
    case 'normal-difference': return key('°', 'Black unchanged, pink at 45°, yellow at 90° or more', [0, 90]);
    case 'cause': case 'family': case 'pattern': return key('index', 'Black zero to yellow for the highest index in view');
    case 'grain-size': case 'height': return key('m', 'Black zero to yellow for the largest length');
    case 'grain-pixels': return key('px', 'Black zero to yellow for the widest grain or brush mark');
    case 'film': return key('µm', 'Black zero to yellow for the thickest film');
    case 'small-shadows': return key('factor', 'Black in shade, pink at one, yellow at two', [0, 2]);
    case 'relief-roughness': return key('slope²', 'Black zero to yellow for the largest unresolved slope variance');
    case 'base-colour': case 'clearness': case 'layer-1': case 'layer-2': case 'layer-3': case 'layer-4': case 'film-layer':
      return key('share', colour, [0, 1], greys);
    case 'direct-light': case 'shine': case 'scattering': case 'glow': case 'grey-light': case 'grey-material':
      return key('nMgy/sr', flux, undefined, greys);
    case 'shadow': return key('share', 'Black in full sun, white in full shadow', [0, 1], greys);
    case 'roughness': case 'wetness': case 'metal': case 'hollows': case 'surface-age':
    case 'share-1': case 'share-2': case 'share-3': case 'share-4':
      return key('share', 'Black 0, pink 0.5, yellow 1', [0, 1]);
  }
}

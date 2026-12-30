import { seaWorldAlbedo } from '../../../core/physics/light/gas/planet-albedo';
import type { Make } from '../record';

// source: the catalogue's existing estimates of bolometric reflection by surface.
const BACK = { giant: 0.34, neptune: 0.3, cloud: 0.65, ice: 0.5, rock: 0.15, soot: 0.04, star: 0, hole: 0 };

export function bodyAlbedo(make: Make, pressurePa: number): number {
  return make === 'sea' ? seaWorldAlbedo(pressurePa) : BACK[make];
}

import type { PlaceWeb } from '../../life/biospheres/web';
import type { PlaceConditions } from '../../life/biospheres/habitat/conditions';

export type EnclosureShape = 'cylinder' | 'ring' | 'dome' | 'cavern' | 'sea-hull' | 'balloon';
export interface Enclosure { readonly shape: EnclosureShape; readonly areaM2: number; readonly gravityMS2: number; readonly airPa: number; readonly conditions: PlaceConditions; readonly web: PlaceWeb; readonly working: boolean }

declare module '../../../universe/address/faces' {
  interface Faces { readonly enclosures: Face<Enclosure> }
}

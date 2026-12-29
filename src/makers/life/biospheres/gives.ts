import type { PlaceWeb } from './web';
import type { MindsSummary } from './minds';
import type { Fuels } from './habitat/fuels';
import type { Answer, Spot } from '../../../universe/address/faces';

export interface Life { web(spot: Spot): Answer<PlaceWeb>; numbers(spot: Spot, areaM2: number): Answer<MindsSummary>; fuels(spot: Spot): Answer<Fuels> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly life: Face<Life> }
}

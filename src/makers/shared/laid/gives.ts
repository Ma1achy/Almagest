import type { StarSystem } from '../../../universe/systems/record';

export interface Laid { readonly source: string; readonly numbers: Readonly<Record<string, number>>; readonly system?: StarSystem }

declare module '../../../universe/address/faces' {
  interface Faces { readonly laid: Face<Laid> }
}

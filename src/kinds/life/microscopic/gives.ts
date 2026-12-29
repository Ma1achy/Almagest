import type { Answer } from '../../../universe/address/faces';

export type InwardStep = 'grain' | 'fibre' | 'cell' | 'molecule' | 'atom' | 'nucleus';
export interface Inward { step(sizeM: number): Answer<{ readonly step: InwardStep; readonly address: string; readonly sizeM: number }> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly inward: Face<Inward> }
}

import type { UniverseSave } from '../saving/write';
import type { Answer } from '../../universe/address/faces';

export interface Doors { readonly place: string; into(file: Uint8Array, save: UniverseSave): Promise<Answer<Uint8Array>>; from(file: Uint8Array): Promise<Answer<UniverseSave>> }

declare module '../../universe/address/faces' {
  interface Faces { readonly doors: Face<Doors> }
}

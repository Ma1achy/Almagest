import type { UniverseSave } from '../saving/write';
import type { Answer } from '../../universe/address/faces';
import type { Design } from '../print/index';

export interface PrintDoor {
  readonly design: Design;
  readonly name: string;
  readonly base: string;
  readonly hidden?: boolean;
}

export interface Doors {
  readonly place: string;
  into(file: Uint8Array, save: UniverseSave): Promise<Answer<Uint8Array>>;
  from(file: Uint8Array): Promise<Answer<UniverseSave>>;
  print(file: Uint8Array, save: UniverseSave, options: PrintDoor): Promise<Answer<Uint8Array>>;
  link(save: UniverseSave, options?: { readonly base?: string; readonly mode?: 'whole' | 'core' }): Answer<string>;
  fromLink(text: string): Answer<UniverseSave>;
}

declare module '../../universe/address/faces' {
  interface Faces { readonly doors: Face<Doors> }
}

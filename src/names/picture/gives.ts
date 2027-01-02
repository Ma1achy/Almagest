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

export interface AlbumEntry {
  readonly id: number;
  readonly name: string;
  readonly place: string;
  readonly seed: number;
  readonly moment: string;
  readonly date: string;
  readonly changesCount: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly whenMs: number;
  readonly link: string;
  readonly design?: Design;
  readonly pngBase64?: string;
}

export interface CapturedPicture {
  readonly png: Uint8Array;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly save: UniverseSave;
}

type PictureFault = { readonly kind: string; readonly message: string };
type PictureResult<T> = import('../../core/result').Result<T, PictureFault>;

export interface PictureVisit {
  readonly album: {
    readonly list: readonly AlbumEntry[];
    of(id: number): AlbumEntry | undefined;
    add(entry: Omit<AlbumEntry, 'id'>): PictureResult<AlbumEntry>;
    rename(id: number, name: string): PictureResult<AlbumEntry>;
    drop(id: number): PictureResult<void>;
    pngOf(id: number): PictureResult<Uint8Array>;
  };
  capture(): Promise<PictureResult<CapturedPicture>>;
  open(save: UniverseSave): Promise<PictureResult<void>>;
  nowMs(): number;
}

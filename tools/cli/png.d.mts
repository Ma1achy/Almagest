export interface PngOptions {
  channels?: 3 | 4;
  level?: number;
}

export interface DecodedPng {
  w: number;
  h: number;
  ch: number;
  data: Uint8Array;
}

export function pngBytes(width: number, height: number, pixels: Uint8Array, options?: PngOptions): Buffer;
export function writePng(path: string, width: number, height: number, pixels: Uint8Array, options?: PngOptions): void;
export function decodePngBuffer(buffer: Buffer, label?: string): DecodedPng;
export function readPng(path: string): DecodedPng;
export const SEEN_SHARE: number;
export function changedShare(a: DecodedPng, b: DecodedPng): number;

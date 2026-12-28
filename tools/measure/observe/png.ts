import { writePng } from '../../cli/png.mjs';

export function png(path: string, width: number, height: number, rgb: Uint8Array) {
  writePng(path, width, height, rgb, { channels: 3, level: 6 });
}

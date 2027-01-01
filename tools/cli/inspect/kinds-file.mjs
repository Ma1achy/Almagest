import { existsSync } from 'node:fs';
import { kindsOf } from '../../../src/engine/render/views/light/kinds/runs.dev.mjs';
import { readPng, writePng } from '../png.mjs';

// source: OURS, five kinds as greys that an eye can tell apart
const GREY = 50;
export const kindsFile = picture => picture.replace(/\.png$/i, '.kinds.png');

export function saveKinds(picture, told) {
  const { widthPx, heightPx, runs, pixels } = told ?? {}, kinds = runs && kindsOf(runs, widthPx * heightPx);
  if (!kinds) return { missing: told?.error?.say ?? 'The page did not say what each pixel shows' };
  const out = kindsFile(picture);
  writePng(out, widthPx, heightPx, Uint8Array.from({ length: 3 * kinds.length }, (_, k) => GREY * kinds[Math.floor(k / 3)]));
  return { out, pixels };
}

export function readKinds(picture, widthPx, heightPx) {
  const file = kindsFile(picture);
  if (!existsSync(file)) return undefined;
  const { w, h, ch, data } = readPng(file);
  return w === widthPx && h === heightPx ? Uint8Array.from({ length: w * h }, (_, n) => data[n * ch] / GREY) : undefined;
}

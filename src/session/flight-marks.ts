import { universeFrame } from '../core/frames';
import { levelColour } from '../engine/flat-cells';
import { FlatScene, Shape, type FlatSpace } from '../engine/flat-scene';
import { placeOf } from '../universe/catalogue';
import { COARSEST } from '../universe/field';
import { DEEPEST, LEAST } from '../universe/hosts';
import type { webMarks } from './flight-load';
import { webCentreMpc } from './flight-web';
import { KINDS } from './universe';

export const WEB_SPACE: FlatSpace = { frame: universeFrame(), cell: placeOf(webCentreMpc).cell };
export const webColour = (level: number) => levelColour(level, COARSEST, DEEPEST);

// source: logarithmic key from the uncut halo floor to the first mass bin in universe/hosts
const strengthOf = (haloMassSun: number) => Math.min(1, Math.log1p(haloMassSun / LEAST[2]) / Math.log1p(LEAST[0] / LEAST[2]));
// source: film web at six million galaxies, minimum light and size range in pixels
const DIMMEST = .12;
function colourOf(form: number, strength: number) {
  const ink = forms[form]!.colour, light = DIMMEST + (1 - DIMMEST) * strength;
  const channel = (shift: number) => Math.round((ink >> shift & 255) * light) << shift;
  return (0xff000000 | channel(16) | channel(8) | channel(0)) >>> 0;
}

export const forms = KINDS.map((label, i) => ({ label, colour: levelColour(i, 0, KINDS.length - 1) }));

export function flightMarks(send: (words: Uint32Array<ArrayBuffer>) => void) {
  let scene = new FlatScene();
  let web: FlatSpace | undefined;
  const flush = () => {
    if (!scene.marks.count) return;
    const { marks } = scene;
    send(marks.words.subarray(0, marks.stride * marks.count));
    scene = new FlatScene();
  };
  const out: Parameters<typeof webMarks>[0] = {
    space(frame, cell) {
      web ??= { frame, cell };
      return 0;
    },
    mark(space, x, y, z, _white, sizePx, form, haloMassSun) {
      const strength = strengthOf(haloMassSun), px = sizePx * (1 + 1.2 * strength);
      scene.mark(space, x, y, z, colourOf(form, strength), px, px, Shape.square);
      // source: one transfer per 64 K marks, 12 words per mark in flat.wgsl
      if (scene.marks.count === 65536) flush();
    },
  };
  return { out, flush() { flush(); return web; } };
}

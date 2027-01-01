import { conserveTone } from '../../surface/level/tone';
import { conserveCover } from '../../surface/level/cover';
import type { Made } from '../../../../makers/shared/records/things';
import { CORNER } from '../../../../makers/life/fauna/plans/words';
import { facesOf } from '../../solid/geometry/bodies';
import { reduceDense } from '../../surface/level/dense';
import { appearanceAcross, bounds, identical, measure } from '../../surface/measure';
import { triangleTarget } from '../../surface/reduce';

// source: skinWords packs the material in the high byte of the first corner of each triangle.
const VERTEX_MASK = 0xffffff;

// source: one clustering cell per sample in the 256-pixel orthographic cover measurement.
const SIDE = 256;

export function skinMesh({ words }: Made): Made {
  const start = words[2]!, triangles = words[3]!, materials = words[4]!;
  return { words: words.subarray(start, triangles), index: words.subarray(triangles, materials).map(v => v & VERTEX_MASK) };
}

export function skinLevel(full: Made, pieces: number, radiusPx: number): Made {
  const mesh = skinMesh(full);
  const target = triangleTarget(radiusPx, mesh.index.length / 3);
  if (target * 3 >= mesh.index.length) return { ...full, error: identical };
  const near = facesOf(mesh, CORNER);
  const { widthM } = bounds([near]);
  if (!widthM) return { ...full, error: identical };
  const cellM = widthM / SIDE;
  const { mesh: reduced, faces } = reduceDense(mesh, CORNER, cellM, target, CORNER - 1);
  if (!faces.length) return { ...full, error: identical };
  const other = conserveCover(near, reduced, CORNER, cellM, SIDE);
  conserveTone(mesh, near, reduced, other, CORNER, CORNER - 1, SIDE);
  const error = measure(near, other, undefined, appearanceAcross(near, other, SIDE));
  const start = full.words[2]!, triangles = start + reduced.words.length, materials = triangles + reduced.index.length;
  const palette = full.words.subarray(full.words[4]!);
  const words = new Uint32Array(materials + palette.length);
  words.set(full.words.subarray(0, start));
  const chunk = Math.ceil(faces.length / pieces);
  words.set([triangles, materials], 3);
  words.set([faces.length, chunk], 6);
  words.set(reduced.words, start);
  words.set(reduced.index, triangles);
  faces.forEach((source, i) => {
    words[triangles + 3 * i]! |= full.words[full.words[3]! + 3 * source]! & ~VERTEX_MASK;
  });
  words.set(palette, materials);
  return { words, index: full.index, corners: 3 * chunk, error };
}

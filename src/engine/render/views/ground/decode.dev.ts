import { faceOf } from '../../../../core/math/geometry/cube';
import { dot, sub, unit } from '../../../../core/math/vec';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { GROUND_SIDE } from '../../matter/surface/soil';
import { DrawnGround } from './drawn.dev';
import { facing, type LitGroundPicture } from './light.dev';
import { NO_PAGE, rayOf, type PageSeen } from './picture.dev';
import { READING_WORDS, type GroundWords, type Tile } from './readings.gpu';
import type { Eye } from './truth.dev';

export interface GroundRead { readonly picture: LitGroundPicture; readonly ground: DrawnGround; readonly eye: Eye }
// source: sphere.ts gridFaces, two triangles to a square, the second past its diagonal
export function facetAt({ level, i, j }: Tile, way: Vec3) {
  const { u, v } = faceOf(way), wide = 2 ** level, at = (x: number, n: number) => Math.min(GROUND_SIDE - 1e-9, Math.max(0, ((x + 1) / 2 * wide - n) * GROUND_SIDE));
  const x = at(u, i), y = at(v, j), a = Math.floor(x), b = Math.floor(y);
  return 2 * (b * GROUND_SIDE + a) + Number(x - a + y - b > 1);
}

export function groundPictureOf({ readings: words, shades, widthPx, heightPx, stand }: GroundWords): LitGroundPicture {
  const floats = new Float32Array(words.buffer, words.byteOffset, words.length), n = widthPx * heightPx, { axes: [right, down, back], eyeM, tiles, focalPx, sunM } = stand;
  const page = new Int32Array(n), awayM = new Float32Array(n), normal = new Float32Array(3 * n), light = new Float32Array(n), facet = new Int32Array(n);
  const sunHidden = new Uint8Array(n), open = new Float32Array(n), returned = new Float32Array(n), size = { widthPx, heightPx, focalPx };
  for (let p = 0, o = 0; p < n; p++, o += READING_WORDS) {
    page[p] = (words[o]! & 0x7fffffff) - 1;
    if (page[p] === NO_PAGE) continue;
    const towards: Vec3 = [floats[o + 4]!, floats[o + 5]!, floats[o + 6]!], ray = rayOf(size, p);
    awayM[p] = floats[o + 1]!;
    normal.set([dot(towards, right), dot(towards, down), dot(towards, back)], 3 * p);
    light[p] = floats[o + 7]!;
    // source: ground/sky.wgsl, a bit for each sun hidden, the sky left open and the light of the first sun sent back, one byte each
    sunHidden[p] = words[o + 2]! & 1 | (words[o]! >>> 31) << 1;
    open[p] = (words[o + 2]! >>> 24) / 255;
    returned[p] = (words[o + 3]! & 255) / 255;
    const way = [0, 1, 2].map(k => eyeM[k]! + awayM[p]! * (ray[0] * right[k]! + ray[1] * down[k]! + ray[2] * back[k]!)) as Vec3;
    facet[p] = facetAt(tiles[page[p]!]!, way);
  }
  const pages: PageSeen[] = tiles.map(({ face, level, i, j, relief }) => ({ level, relief, address: [face, level, i, j].join('/') }));
  const picture = { ...size, pages, page, awayM, normal, light, facet, sunHidden, open, returned, shadedBy: Int32Array.from(shades) };
  if (!sunM) return picture;
  const sun = unit(sub(sunM, eyeM));
  return { ...picture, facesSun: facing(picture, [dot(sun, right), dot(sun, down), dot(sun, back)]) };
}

export function readingOf(words: GroundWords): GroundRead {
  const { rows: { soil, relief }, eyeM, axes } = words.stand;
  return { picture: groundPictureOf(words), ground: new DrawnGround(soil, relief), eye: { eyeM, axes } };
}

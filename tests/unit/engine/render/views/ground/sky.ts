import { add, scale, unit } from '../../../../../../src/core/math/vec';
import type { Vec3 } from '../../../../../../src/core/physics/frames/coordinates';
import type { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { groundSkyCode } from '../../../../../../src/engine/render/matter/surface/shader';
import { TILE_AT } from '../../../../../../src/engine/render/matter/surface/soil';
import { facetAt } from '../../../../../../src/engine/render/views/ground/decode.dev';
import type { GroundView } from '../../../../../../src/kinds/land/planet/land/ground/ask';
import { drawNative } from '../../../../helpers/native';
import type { Cast } from './cast';

const swap = (code: string, from: string, to: string) => { if (!code.includes(from)) throw Error('Name what the light of the ground reads: ' + from); return code.replaceAll(from, to); };
/** What the light pass of the ground writes for each pixel: the suns hidden in the lowest bits, by the text that the chip runs. */
export function skyWords(scene: FlatScene, view: GroundView, sun: Vec3, radiusM: number, seen: Cast): Uint32Array {
  const { widthPx: W, heightPx: H } = seen, at = `[pixel.y * ${W}u + pixel.x]`, [right, down, back] = view.axes, eye = scale(view.eye, 1000), { stride } = scene.soil;
  let code = groundSkyCode();
  for (const [name, binding] of [['groundShape', 11], ['groundIdentity', 12]] as const) {
    code = swap(code, `var ${name}: texture_2d<u32>;`, `var<storage, read> ${name}: array<vec4u>;`);
    code = swap(code, `textureLoad(${name}, pixel, 0)`, name + at);
    if (binding === 12) code = swap(code, `textureDimensions(${name})`, `vec2u(${W}u, ${H}u)`);
  }
  code = swap(code, 'var groundSkyOut: texture_storage_2d<rgba32uint, write>;', 'var<storage, read_write> groundSkyOut: array<vec4u>;');
  code = swap(code, 'textureStore(groundSkyOut, pixel, known);', `groundSkyOut${at} = known;`);
  code = swap(code, '@group(0) @binding(14) var<uniform> skySlice: SkySlice;', `const skySlice = SkySlice(0u, ${H}u);`);
  const shape = new Float32Array(4 * W * H), identity = new Uint32Array(4 * W * H);
  for (let n = 0; n < W * H; n++) {
    const slot = seen.page[n]!;
    if (slot < 0) continue;
    const x = (n % W + .5 - W / 2) / view.focalPx, y = (Math.floor(n / W) + .5 - H / 2) / view.focalPx, [a, b, c] = seen.normal.subarray(3 * n, 3 * n + 3);
    const way = unit([0, 1, 2].map(k => right[k]! * x + down[k]! * y - back[k]!) as Vec3), [face, level, i, j] = scene.soil.words.subarray(slot * stride + TILE_AT, slot * stride + TILE_AT + 4);
    shape.set([...[0, 1, 2].map(k => a! * right[k]! + b! * down[k]! + c! * back[k]!), seen.awayM[n]!], 4 * n);
    identity.set([slot + 1, facetAt({ face: face!, level: level!, i: i!, j: j! }, unit(add(eye, scale(way, seen.awayM[n]!))))], 4 * n);
  }
  const views = new Float32Array(24), high = eye.map(Math.fround) as Vec3, sunlight = new Float32Array(32);
  views.set([...high, 2 / W, eye[0] - high[0], eye[1] - high[1], eye[2] - high[2], -2 / H, ...right, view.focalPx, ...down, 1, ...back, 0]);
  sunlight.set([radiusM, 0, 0, 1]);
  new Uint32Array(sunlight.buffer).set([5, 0, 1, 0], 4);
  sunlight.set([...scale(sun, 1.5e11), 7e8], 20);
  const none = new Uint32Array(16), rows = (all: { words: Uint32Array; count: number; stride: number }) => all.count ? all.words.slice(0, all.count * all.stride) : none;
  const given = [views, rows(scene.patches), none, none, none, none, none, new Float32Array(64), rows(scene.soil), sunlight, rows(scene.relief).length > 16 ? rows(scene.relief) : new Uint32Array(16384), shape, identity, new Uint32Array(4 * W * H)];
  return new Uint32Array(drawNative(code, given, [W, H], 3).buffer);
}

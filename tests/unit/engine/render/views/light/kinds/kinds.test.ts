import { expect, it } from 'vitest';
import merge from '../../../../../../../src/engine/render/things/hits/merge.wgsl?raw';
import { kindsCode } from '../../../../../../../src/engine/render/views/light/kinds/kinds.gpu';
import { findDark, shareOfThings } from '../../../../../../../src/engine/render/views/light/kinds/dark.dev.mjs';
import { GROUND, SKY, SUNLIT, THIN, THING, WATER, kindsOf, runsOf } from '../../../../../../../src/engine/render/views/light/kinds/runs.dev.mjs';
import { able, drawNative } from '../../../../../helpers/native';
import { validateWgsl } from '../../../../../helpers/native/validate';

it.runIf(able)('names ground, water, things and sky in the hits that the joining of the hits itself writes', () => {
  validateWgsl('picture-kinds', kindsCode);
  const joins = merge.slice(merge.indexOf('fn nearerThing('), merge.indexOf('struct HitSlice')), naming = kindsCode.slice(0, kindsCode.indexOf('// source: ground/sky.wgsl'));
  const told = drawNative(naming.replace(/@group[^\n]*kinds: array<u32>;/, '@group(0) @binding(2) var<storage, read_write> kinds: array<vec4u>;') + joins + `
fn bare() -> PictureHit { return PictureHit(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0)); }
fn ground(prior: PictureHit, farM: f32) -> PictureHit { return nearerGround(prior, vec4u(0u, bitcast<u32>(1.0), bitcast<u32>(0.4), bitcast<u32>(farM)), vec4u(0u, 0u, 0u, 7u), vec3f(1.0)); }
fn thing(prior: PictureHit, farM: f32, share: f32) -> PictureHit { return nearerThing(prior, vec4u(0u, (pack2x16snorm(vec2f(1.0, 0.0)) & 0xffffu) | (pack2x16unorm(vec2f(0.0, share)) & 0xffff0000u), 0u, bitcast<u32>(farM)), vec4u(0u), vec3f(1.0)); }
fn water(prior: PictureHit) -> PictureHit { return nearerThing(prior, bitcast<vec4u>(vec4f(0.3, 0.2, 0.0, -5.0)), vec4u(0u), vec3f(1.0)); }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var all = array<PictureHit, 8>(bare(), ground(bare(), 50.0), water(ground(bare(), 50.0)), ground(water(bare()), 50.0), thing(ground(bare(), 50.0), 20.0, 1.0), ground(thing(bare(), 20.0, 1.0), 50.0), thing(bare(), 20.0, 0.6), thing(ground(bare(), 50.0), 20.0, 0.6));
  kinds[id.x] = vec4u(kindOf(all[id.x]), 0u, 0u, 0u);
}`, [new Uint32Array(20), new Uint32Array(4), new Uint32Array(32)], [8, 1], 1);
  expect(Array.from({ length: 8 }, (_, n) => new Uint32Array(told.buffer)[4 * n])).toEqual([SKY, GROUND, WATER, WATER, THING, THING, THIN, THING]);
});

it('hands the kinds over in runs and gets them back', () => {
  const kinds = Uint8Array.of(0, 0, 1, 1, 1, 3, 0);
  expect(runsOf(kinds)).toEqual([0, 2, 1, 3, 3, 1, 0, 1]);
  expect(kindsOf(runsOf(kinds), 7)).toEqual(kinds);
  expect(kindsOf([0, 3], 7)).toBeUndefined();
});

const W = 200, H = 160;
type At = (x: number, y: number) => number;
const field = (of: At) => ({ widthPx: W, heightPx: H, values: Float32Array.from({ length: W * H }, (_, n) => of(n % W, Math.floor(n / W))) });
const mask = (of: At) => Uint8Array.from({ length: W * H }, (_, n) => of(n % W, Math.floor(n / W)));
const leaf = (x: number, y: number) => x - y > 55 && x - y < 75, square = (x: number, y: number) => x >= 90 && x < 104 && y >= 30 && y < 44;
const scene: At = (x, y) => leaf(x, y) ? THING : y < 80 ? SKY : GROUND;

it('names a black square in the lit sky also half behind a leaf, and no black leaf and no night', () => {
  const found = findDark(field((x, y) => leaf(x, y) ? 0 : square(x, y) ? 0 : 180), mask(scene));
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({ of: 'black piece in lit sky' });
  expect(found[0]!.areaPx).toBeLessThan(13 * 13);
  expect(findDark(field((_, y) => y < 80 ? 0 : 120), mask(scene))).toEqual([]);
});

it('names black ground under air, leaves it to its form without air, and names sky seen through the ground', () => {
  const hole = (x: number, y: number) => Math.hypot(x - 60, y - 120) < 9, light = field((x, y) => hole(x, y) ? 0 : 120);
  expect(findDark(light, mask(scene), { air: true }).map(({ of }) => of)).toEqual(['black piece of lit ground']);
  expect(findDark(light, mask(scene))).toEqual([]);
  expect(findDark(light, mask((x, y) => hole(x, y) ? SKY : scene(x, y))).map(({ of }) => of)).toEqual(['sky through the ground']);
  expect(findDark(field(x => x > 120 ? 0 : 120 - x), mask(() => GROUND), { air: true }), 'the night side').toEqual([]);
});

it('names black ground without air where the sun reaches it, and not in the shade or beside a thing that may throw one', () => {
  const spot = (x: number, y: number) => Math.hypot(x - 60, y - 120) < 9, light = field((x, y) => spot(x, y) ? 0 : 120);
  expect(findDark(light, mask((_, y) => y < 80 ? SKY : SUNLIT)).map(({ of }) => of)).toEqual(['black ground in the sun']);
  expect(findDark(light, mask((x, y) => y < 80 ? SKY : spot(x, y) ? GROUND : SUNLIT))).toEqual([]);
  expect(findDark(light, mask((x, y) => y < 80 ? SKY : x > 69 && x < 90 ? THING : SUNLIT))).toEqual([]);
});

it.runIf(able)('takes the sun from what the ground itself says: told, not hidden by hills, nor by stones', () => {
  const law = kindsCode.slice(kindsCode.indexOf('const TOLD'), kindsCode.indexOf('@compute'));
  const told = drawNative(`@group(0) @binding(0) var<storage, read> asked: array<vec4u>;\n@group(0) @binding(1) var<storage, read_write> out: array<vec4u>;\n${law}\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let a = asked[id.x]; out[id.x] = vec4u(u32(inSun(vec4u(a.x, 0u, 0u, a.y), vec4u(a.z, 0u, 0u, 0u)))); }`,
    [Uint32Array.of(1, 0, 0x800000, 0, 1, 0, 0x800001, 0, 1, 1, 0x800000, 0, 1, 0, 0, 0, 0, 0, 0x800000, 0), new Uint32Array(20)], [5, 1], 1);
  expect([0, 1, 2, 3, 4].map(n => new Uint32Array(told.buffer)[4 * n])).toEqual([1, 0, 0, 0, 0]);
});

it('tells how much of a place belongs to a thing', () => {
  expect(shareOfThings({ x: 10, y: 10, widthPx: 20, heightPx: 20 }, mask(scene), W)).toBe(0);
  expect(shareOfThings({ x: 90, y: 30, widthPx: 10, heightPx: 10 }, mask(scene), W)).toBeGreaterThan(.5);
});

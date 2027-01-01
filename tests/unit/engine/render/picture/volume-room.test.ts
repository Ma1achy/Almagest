import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import picture from '../../../../../src/engine/render/volume/galaxies/shaders/picture.wgsl?raw';
import { expect, it } from 'vitest';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene, type PackedFramePointBatch } from '../../../../../src/engine/render/picture/contract';
import { galaxyScene, type MarchFrom } from '../../../../../src/engine/render/picture/galaxy';
import type { GalaxyLight } from '../../../../../src/engine/render/volume/scene/radiance';
import { valueOf } from '../../../names/value';

it('gives a galaxy that finds no room among the volumes as a disc of the same light', () => {
  const scene = new LightScene({ width: 32, height: 32, focalPx: 32 }, visibleBands, valueOf(channelsOf(visibleBands)));
  const block = (key: string, rows: number) => ({ key, revision: 0, data: new Float32Array(4 * rows) }), room = { left: 250, nebulae: 0 };
  const march = { observed: {}, colours: { of: () => block('colour', 20), knotsOf: () => undefined }, shelf: { get: (key: string) => block(key, 50) }, room } as unknown as MarchFrom;
  const field = (address: string) => ({ address, watts: [1, 2, 3], regions: { takenW: [0, 0, 0] }, parts: [{ matter: address, tree: address + '/tree', frame: 0, unitPc: 1, radius: 1, lum: 1 }] }) as unknown as GalaxyLight;
  for (const address of ['a', 'b', 'c']) valueOf(galaxyScene(scene, field(address), 1, 0, [0, 0, 0], march, { count: 0 } as PackedFramePointBatch));
  expect(scene.customVolumes.map(({ address }) => address)).toEqual(['a', 'b']);
  expect(scene.framePoints.map(({ address, powerW }) => [address, powerW])).toEqual([['c', [1, 2, 3]]]);
  expect(room.left).toBe(10);
});

it('counts the maps of nebulae, so that a far galaxy yields to them and none asks for more than there is', () => {
  const scene = new LightScene({ width: 32, height: 32, focalPx: 32 }, visibleBands, valueOf(channelsOf(visibleBands)));
  const block = (key: string, rows: number) => ({ key, revision: 0, data: new Float32Array(4 * rows) }), room = { left: 250, nebulae: 5 };
  const sizes: Record<string, number> = { wide: 100, small: 4, tooWide: 90 };
  const march = { observed: {}, colours: { of: () => block('colour', 20), knotsOf: () => undefined }, shelf: { get: (key: string) => block(key, sizes[key] ?? 50) }, room } as unknown as MarchFrom;
  const nebulae = { key: 'n', list: Object.keys(sizes).map(map => ({ address: map, map, at: [0, 0, 0], radius: 1 })) };
  const field = (address: string, own?: object) => ({ address, watts: [1, 2, 3], regions: { takenW: [0, 0, 0] }, nebulae: own, parts: [{ matter: address, tree: address + '/tree', frame: 0, unitPc: 1, radius: 1, lum: 1 }] }) as unknown as GalaxyLight;
  for (const one of [field('home', nebulae), field('far')]) valueOf(galaxyScene(scene, one, 1, 0, [0, 0, 0], march, { count: 0 } as PackedFramePointBatch));
  expect(scene.customVolumes.map(({ address, kept }) => [address, kept?.map(({ key }) => key)])).toEqual([['home', ['wide', 'small']]]);
  expect(scene.framePoints.map(({ address }) => address)).toEqual(['far']);
  expect(room).toEqual({ left: 30, nebulae: 1 });
});

it('hands the light of a galaxy from its disc to its matter with none lost or given twice', () => {
  const block = (key: string, rows: number) => ({ key, revision: 0, data: new Float32Array(4 * rows) });
  const march = { observed: {}, colours: { of: () => block('colour', 20), knotsOf: () => undefined }, shelf: { get: (key: string) => block(key, 50) } } as unknown as MarchFrom;
  const given = (shown: number | undefined, parts = true) => {
    const scene = new LightScene({ width: 32, height: 32, focalPx: 32 }, visibleBands, valueOf(channelsOf(visibleBands)));
    const field = { address: 'a', watts: [1, 2, 3], regions: { takenW: [.1, .1, .1] }, shown, parts: parts ? [{ matter: 'a', tree: 'a/tree', frame: 0, unitPc: 1, radius: 1, lum: 1 }] : [] } as unknown as GalaxyLight;
    valueOf(galaxyScene(scene, field, 1, 0, [.2, .2, .2], march, { count: 0 } as PackedFramePointBatch));
    const { params, more } = scene.customVolumes[0] ?? { params: [0, 0, 0], more: [0, 0, 0] };
    return { disc: scene.framePoints[0]?.powerW[0] ?? 0, matter: params![0]! - more![0]! };
  };
  const whole = given(1), before = given(0, false);
  expect(whole.disc).toBe(0);
  expect(before.disc).toBeCloseTo(.7, 12);
  expect(given(undefined)).toEqual(whole);
  for (const shown of [0, .25, .5, .9]) {
    const now = given(shown);
    expect(now.disc / before.disc + now.matter / whole.matter).toBeCloseTo(1, 12);
    expect(now.matter / whole.matter).toBeCloseTo(shown, 12);
  }
});

// the start that a ray of this number gets in a map given this way, or none
const spans = new WgslExec(new WgslParser().parse(`
@group(0) @binding(0) var<storage, read> ask: array<f32>;
@group(0) @binding(1) var<storage, read_write> told: array<f32>;
fn way_start(way: f32, seed: f32) -> f32 {
  var start = seed;
${/if \(way < -1\.5\) \{[^]*?\n  \}/.exec(picture)![0].replace('return vec2f(1.0, 0.0);', 'return -1.0;')}
  return start;
}
@compute @workgroup_size(1) fn main() { told[0] = way_start(ask[0], ask[1]); }`));
function taken(way: number, seed: number): number | undefined {
  const told = new Float32Array(1);
  spans.dispatchWorkgroups('main', 1, { 0: { 0: new Float32Array([way, seed]), 1: told } });
  return told[0]! < 0 ? undefined : told[0];
}

it('gives each ray one of two maps of a galaxy, by the share that has come, with the light of the whole', () => {
  const block = (key: string, rows: number) => ({ key, revision: 0, data: new Float32Array(4 * rows) });
  const part = (matter: string) => [{ matter, tree: matter + '/tree', frame: 0, unitPc: 1, radius: 1, lum: 1 }];
  const given = (shown: number, left?: number) => {
    const march = { observed: {}, colours: { of: () => block('colour', 20), knotsOf: () => undefined }, shelf: { get: (key: string) => block(key, 50) }, ...left && { room: { left, nebulae: 0 } } } as unknown as MarchFrom;
    const scene = new LightScene({ width: 32, height: 32, focalPx: 32 }, visibleBands, valueOf(channelsOf(visibleBands)));
    const field = { address: 'a', watts: [1, 2, 3], regions: { takenW: [0, 0, 0] }, shown, parts: part('fine'), ...shown < 1 && { older: part('coarse') } } as unknown as GalaxyLight;
    valueOf(galaxyScene(scene, field, 1, 0, [0, 0, 0], march, { count: 0 } as PackedFramePointBatch));
    return { names: scene.customVolumes.map(({ blocks }) => blocks![0]!.key), light: scene.customVolumes.map(({ params }) => params![0]!), ways: scene.customVolumes.map(({ params }) => params![3]!), discs: scene.framePoints.length };
  };
  const whole = given(1);
  expect(whole).toMatchObject({ names: ['fine'], ways: [0], discs: 0 });
  for (const shown of [0, .3, .8]) {
    const now = given(shown);
    expect(now).toMatchObject({ names: ['fine', 'coarse'], discs: 0 });
    for (const light of now.light) expect(light).toBe(whole.light[0]);
    const count = (seed: number) => now.ways.filter(way => taken(way, seed) !== undefined).length, starts = [[], []] as number[][];
    for (let k = 0; k < 1000; k++) { const seed = (k + .5) / 1000; expect(count(seed)).toBe(1); now.ways.forEach((way, i) => { const start = taken(way, seed); if (start !== undefined) starts[i]!.push(start); }); }
    expect(starts[0]!.length / 1000).toBeCloseTo(shown, 2);
    for (const list of starts) if (list.length) { expect(Math.min(...list)).toBeGreaterThanOrEqual(0); expect(Math.max(...list)).toBeLessThan(1); expect(list.reduce((a, b) => a + b, 0) / list.length).toBeCloseTo(.5, 2); }
  }
  expect(given(.3, 130)).toEqual(whole);
});

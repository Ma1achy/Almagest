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

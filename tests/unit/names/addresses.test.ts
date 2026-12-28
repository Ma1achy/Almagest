import { expect, it } from 'vitest';
import { check, readNumber } from '../../../src/names/number';
import { number, Packer, Unpacker, unpackGalaxy, unpackStar } from '../../../src/names/saving/pack';
import { worldKind } from '../../../src/names/place/where';
import { readCode } from '../../../src/ui/universe/code';
import { sceneFrame } from '../../../src/universe/time/scene-frames';
import { birthScene, fedHole, twoSuns } from '../../../src/engine/simulate/worlds/scene';
import { positionInCore } from '../../../src/names/place/frame';
import type { PlaceRecord } from '../../../src/names/place';

it('reports impossible digits, lengths and addresses before looking anything up', () => {
  expect(number('4U')).toEqual({ ok: false, error: { kind: 'sign', sign: 'U' } });
  expect(readNumber('UnG U-' + check('GU'))).toEqual({ wrong: 'No such object' });
  expect(readCode('Un1-U-' + check('U'))).toBeNull();
  expect(new Unpacker((1n << 200n) - 1n).vary(4)).toMatchObject({ ok: false, error: { kind: 'packed number' } });
  const tooMany = new Packer().put(0, 7).vary(0, 4).vary(9, 2).top(0n);
  expect(unpackGalaxy(tooMany)).toMatchObject({ ok: false, error: { kind: 'galaxy' } });
  expect(unpackGalaxy(7n << 200n)).toMatchObject({ ok: false, error: { kind: 'cell' } });
  expect(unpackStar(-1n)).toMatchObject({ ok: false, error: { kind: 'star' } });
  expect(unpackStar(1n << 200n)).toMatchObject({ ok: false, error: { kind: 'cell' } });
});

it('identifies a frame by its origin, scale and the design there', () => {
  expect(sceneFrame(1).id).not.toBe(sceneFrame(2).id);
  expect(fedHole(1e8, .1, 2).frame.id).not.toBe(fedHole(1e8, .1, 3).frame.id);
  expect(birthScene('boiled').frame.id).not.toBe(birthScene('boiled', { seed: 2 }).frame.id);
  expect(birthScene('boiled', { a: 1, b: 2 }).frame.id).toBe(birthScene('boiled', { b: 2, a: 1 }).frame.id);
  const frame = twoSuns().frame;
  expect(frame.id).toContain(frame.parent!.id);
  const r = { camera: { frame: frame.id + '/world', offset: [1, 2, 3] } } as PlaceRecord;
  expect(positionInCore(r)).toEqual({ ok: true, value: { frame: 'two-suns/world', offset: [1, 2, 3] } });
});

it('rejects an unrecognised body material instead of naming it a rock', () => {
  expect(() => worldKind({ kind: 'planet', make: 'new' as never, warmth: 0 })).toThrow('nobody handles');
});

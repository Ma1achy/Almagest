import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { bodyTraceCode, markedTrace } from '../../src/engine/body/pass';
import { bodyCounts } from '../../src/engine/body/inspect';
import { byThing, countFragments } from '../../src/engine/surface/inspect';
import { pathReading } from '../../src/engine/light/lens/path-view';
import { pathHole, trace, DENSE, TRUE, unit } from '../../src/engine/light/lens/path';
import { plainWgsl, wgslPart, withWgslCount, withWgslPart } from '../../src/engine/gpu/wgsl-modules';
import { livingPart } from '../../src/kinds/planet/living/compose';
import { mistPart } from '../../src/engine/body/mist-part';
import see from '../../src/engine/surface/see.wgsl?raw';

it('keeps the normal trace hash and only counts the active air and cloud loops in the replay', () => {
  const normal = bodyTraceCode();
  expect(createHash('sha256').update(normal).digest('hex').slice(0, 16)).toBe('c25bed488b210f10');
  expect(normal).not.toContain('tally.');
  const bare = bodyCounts(markedTrace(), 'balls');
  expect(bare).toContain('textureStore(layer_light, id.xy, vec4u(tally.balls');
  expect(bare).not.toContain('tally.mist +=');
  const living = bodyCounts(markedTrace([livingPart, mistPart]), 'mist');
  expect(living.match(/tally.air \+=/g)).toHaveLength(2);
  expect(living).toContain('tally.mist += 1u');
  expect(living).toContain('tally.bounces += 1u');
  expect(new WgslParser().parse(living).length).toBeGreaterThan(0);
});

it('counts corners by address across meshes, including repeated draws, and keeps the photograph free of fragment counters', () => {
  const draw = (key: string, count: number, corners: number) => ({ seen: { entry: { key, kind: { id: 'test' } } }, count, corners, made: null });
  expect(byThing([draw('one', 2, 12), draw('two', 1, 30), draw('one', 3, 3)] as never)).toEqual([
    { key: 'one', kind: 'test', corners: 33 }, { key: 'two', kind: 'test', corners: 30 },
  ]);
  expect(see).not.toContain('count_triangles');
  expect(new WgslParser().parse(see + countFragments).length).toBeGreaterThan(0);
  expect(countFragments).toContain('u32(eye.top) + u32(c.at.y)');
});

it('reports the path twin’s steps, turn and direction, and leaves captured errors unreported', () => {
  const masses = [pathHole([0,0,-1000], 1)];
  const way = unit([.04,0,-1]);
  const actual = pathReading(way, masses, true);
  const twin = trace([0,0,0], way, masses, DENSE);
  expect(DENSE.dense).toBeGreaterThan(0);
  expect(TRUE.tolerance).toBeLessThan(DENSE.tolerance!);
  const fine = trace([0,0,0], way, masses, TRUE);
  const last = twin.legs.at(-1)!.d, reference = fine.legs.at(-1)!.d;
  const chord = Math.hypot(...last.map((v, i) => v - reference[i]!));
  expect(actual.errorRad).toBe(2 * Math.asin(chord / 2));
  expect(actual.last).toEqual(twin.legs.at(-1)?.d);
  expect(actual.steps).toBe(twin.steps);
  expect(actual.length).toBeGreaterThan(1000);
  expect(actual.turns).toBeGreaterThan(0);
  expect(actual.errorRad).toBeLessThan(.01);
  expect(pathReading([0,0,-1], masses, true).errorRad).toBeNaN();
});

it('gives a named part of a shader, and says when its name is lost or doubled', () => {
  const code = 'a\n  // #part one\nb\n// #count here\n  // #part two\nc\n  // #end one\nd\n  // #end two\n';
  expect(plainWgsl(wgslPart(code, 'one'))).toBe('b\nc\n');
  expect(plainWgsl(code)).toBe('a\nb\nc\nd\n');
  expect(plainWgsl(withWgslPart(code, 'two', () => 'e\n'))).toBe('a\nb\ne\n');
  expect(plainWgsl(withWgslCount(code, 'here', 'n++;'))).toBe('a\nb\nn++;\nc\nd\n');
  expect(() => wgslPart(code, 'three')).toThrow('0 lines "#part three"');
  expect(() => wgslPart(code + code, 'one')).toThrow('2 lines "#part one"');
  expect(() => wgslPart('// #end x\n// #part x\n', 'x')).toThrow('ends before');
  expect(markedTrace()).toMatch(/#part /);
  expect(bodyTraceCode()).not.toMatch(/\/\/ #/);
});

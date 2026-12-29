import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LAYER_PASSES, layerJitter } from '../../src/photometric/reconstruct/layers';
import { reconOptions } from '../../src/photometric/reconstruct/options';

const code = (name: string) => readFileSync(new URL(`../../src/shaders/photometric/${name}.wgsl`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');

/** Bindings an entry reaches, through every function and import it names: what an automatic layout holds. */
function reached(entry: string): number[] {
  const text = `${code('picture-motion')}\n${code('dust-layers')}`;
  const names = new Map([...text.matchAll(/@group\(0\)\s*@binding\((\d+)\)\s*var(?:<[^>]*>)?\s+(\w+)/g)].map(m => [m[2]!, Number(m[1])]));
  const bodies = new Map(text.split(/(?=^(?:@compute[^\n]*\n)?\s*fn \w+)/m).flatMap(part => { const n = /fn (\w+)/.exec(part)?.[1]; return n ? [[n, part] as const] : []; }));
  const seen = new Set<string>(), found = new Set<number>(), go = (fn: string) => {
    if (seen.has(fn)) return; seen.add(fn);
    for (const [w] of (bodies.get(fn) ?? '').matchAll(/\b\w+\b/g)) { if (names.has(w)) found.add(names.get(w)!); if (w !== fn && bodies.has(w)) go(w); }
  };
  expect(bodies.has(entry)).toBe(true);
  go(entry);
  return [...found].sort((a, b) => a - b);
}

describe('average of the dust by layers', () => {
  it('binds for each pass just what its kernel reads', () => {
    for (const [name, bindings] of Object.entries(LAYER_PASSES)) expect([name, reached(name)]).toEqual([name, [...bindings].sort((a, b) => a - b)]);
  });
  it('leaves no wide gap in any of its three samples over 32 frames', () => {
    for (const from of [0, 1, 77, 4000]) for (const axis of [0, 1, 2]) {
      const v = Array.from({ length: 32 }, (_, i) => layerJitter(from + i)[axis]!).sort((a, b) => a - b);
      expect(v[0]).toBeGreaterThanOrEqual(0); expect(v[31]).toBeLessThan(1);
      const gaps = v.map((x, i) => (i ? x - v[i - 1]! : x + 1 - v[31]!));
      expect(Math.max(...gaps)).toBeLessThan(.25);
    }
  });
  it('is off unless asked for', () => {
    expect(reconOptions(null).layers).toBe(false);
    expect(reconOptions('1').layers).toBe(true);
    expect(reconOptions('{"layers":true}')).toMatchObject({ layers: true, taa: false });
  });
});

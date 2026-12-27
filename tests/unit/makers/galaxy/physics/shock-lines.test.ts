import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import buildSrc from '../../../../../src/kinds/remnant/build.wgsl?raw';
import table from '../../../../../src/makers/galaxy/physics/data/gas/shock-lines.json';
import { shockLines, SHOCK_WGSL } from '../../../../../src/kinds/remnant/shock';
import { sectorLight, type Surroundings } from '../../../../../src/makers/galaxy/physics/nebular/surroundings';
import { nebulaGroupRatio } from '../../../../../src/makers/galaxy/spectrum/spectra';

const whole = (v: number) => shockLines(v, 1);
describe('lines of a cooling shock', () => {
  it('are those of the Cygnus Loop once it has all cooled', () => {
    // Published ranges [search extracts]: [N II] pair over H-alpha 0.8-1.5, [S II] pair 0.57-1.64; whole loop [O III] 4959+5007 2.98 of H-beta.
    for (const v of [100, 120, 150]) {
      const l = whole(v);
      expect(l.n2 / l.ha).toBeGreaterThan(0.7); expect(l.n2 / l.ha).toBeLessThan(1.5);
      expect(l.s2 / l.ha).toBeGreaterThan(0.57); expect(l.s2 / l.ha).toBeLessThan(1.9);   // with [O I]
      expect(1.336 * l.o3 / (l.ha / 3)).toBeGreaterThan(1); expect(1.336 * l.o3 / (l.ha / 3)).toBeLessThan(5);
    }
  });
  it('are blue-green while the shock is unfinished, red alone when it is slow', () => {
    const young = shockLines(110, Math.log10(0.9)), slow = whole(62);
    // Over the H-beta of that same unfinished shock it is several tens.
    expect(young.o3 / young.ha).toBeGreaterThan(2.5 * whole(110).o3 / whole(110).ha);
    expect(slow.o3 / slow.ha).toBeLessThan(0.1);
    // Nothing yet from gas that has only just been hit.
    expect(shockLines(110, -0.7).o3).toBe(0);
  });
  it('grow with the column: [O III] first, the red lines later', () => {
    for (const c of ['ha', 'o3', 'n2', 's2'] as const) for (const v of [80, 100, 130, 200]) for (let x = -0.6; x < 1; x += 0.1) expect(shockLines(v, x + 0.1)[c]).toBeGreaterThanOrEqual(shockLines(v, x)[c] - 1e-9);
    const at = (c: 'o3' | 's2') => { for (let x = -0.6; x < 1.2; x += 0.01) if (shockLines(100, x)[c] > 0.5 * whole(100)[c]) return x; return 9; };
    expect(at('s2') - at('o3')).toBeGreaterThan(0.3);
  });
  it('are the same in the shader', () => {
    const take = (n: string) => new RegExp(`fn ${n}\\([\\s\\S]*?\\n}\\n`).exec(buildSrc)![0];
    const pts = [40, 66, 80, 97, 111, 155, 260, 400].flatMap(v => [-0.7, -0.4, -0.05, 0.2, 0.6, 1.4].map(x => [v, x]));
    const at = Float32Array.from(pts.flatMap(([v, x]) => [v! / 100, x!, 0, 0]));
    const code = `${SHOCK_WGSL.replaceAll('var<private>', 'const').replace(/const (RB_\w+): array<\w+, \d+> =/g, 'const $1 =')}\n@group(0) @binding(0) var<storage, read_write> at: array<vec4f>;\n${take('rb_lines')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = at[id.x]; at[id.x] = rb_lines(p.x, p.y); }`;
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', pts.length, { 0: [at] });
    pts.forEach(([v, x], i) => { const l = shockLines(v!, x!); [l.ha, l.o3, l.n2, l.s2].forEach((y, c) => expect(at[4 * i + c]).toBeCloseTo(y, 3)); });
  });
  it('make a slow remnant red and a fast one mixed; nitrogen touches only its own lines', () => {
    const e: Surroundings = { layer: { z: 0, height: 1e6 }, grain: 1 };
    const slow = sectorLight(e, 25, 62, 1, 0.5), quick = sectorLight(e, 22, 130, 1, 0.5), rich = sectorLight(e, 22, 130, 1, 0.5, 32, undefined, 3);
    expect(slow.o3 / slow.ha).toBeLessThan(0.6 * quick.o3 / quick.ha);
    expect(rich.n2).toBeCloseTo(3 * quick.n2, -30); expect(rich.s2).toBeCloseTo(quick.s2, -30); expect(rich.ha).toBeCloseTo(quick.ha, -30); expect(rich.o3).toBeCloseTo(quick.o3, -30);
    expect((quick.n2 + quick.s2) / quick.ha).toBeGreaterThan(1); expect((quick.n2 + quick.s2) / quick.ha).toBeLessThan(3);
  });
  it('has a table that covers what it is asked for, and red ions fewer than all low ones', () => {
    expect(table.lines.Ha.length).toBe(table.speedKms.length); for (const r of table.lines.Ha) expect(r.length).toBe(table.done.length);
    const { nitrogen, sulphur } = nebulaGroupRatio(); expect(nitrogen).toBeGreaterThan(0.1); expect(sulphur).toBeGreaterThan(0.03);   // without [O II] 7325, which goes with [N II]
  });
});

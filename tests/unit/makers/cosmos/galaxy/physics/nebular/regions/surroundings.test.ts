import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import buildSrc from '../../../../../../../../src/engine/render/volume/nebulae/shaders/sheet-build.wgsl?raw';
import {
  aroundRows, carryFront, evenGas, lnAround, lnBlast, SECTORS, paces, sectorLight, type Surroundings,
} from '../../../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/surroundings';

const plain: Surroundings = { layer: { z: 0, height: 1e6 }, grain: 1 };
describe('a front in its surroundings', () => {
  it('is the even-gas law where the gas is even', () => {
    const seen: string[] = [];
    for (const [t, n] of [[1, 0.05], [10, 0.3], [30, 1], [60, 1], [200, 0.1]] as const) {
      const f = carryFront(plain, t, n, 1, 1.4), w = evenGas(t, n), l = sectorLight(plain, f.radius, f.speed, n, 0.6);
      seen.push(
        `${t} kyr n ${n}: R ${f.radius.toFixed(1)} (${(f.radius / w.radius).toFixed(3)}), v ${f.speed.toFixed(0)} (${(f.speed / w.speed).toFixed(3)}),` +
        ` Ha ${l.ha.toExponential(2)}, OIII ${l.o3.toExponential(2)}, share ${l.share.toFixed(2)}`
      );
      expect(f.radius / w.radius).toBeGreaterThan(0.85); expect(f.radius / w.radius).toBeLessThan(1.15);
    }
    console.info(seen.join('\n'));
  });
  it('stops at walls and clouds, and runs out along a falling density', () => {
    const at = (e: Partial<Surroundings>, t = 20) => carryFront({ ...plain, ...e }, t, 1, 1, 5);
    const up = (f: ReturnType<typeof carryFront>) => { let a = 0, b = 0; f.r.forEach((r, i) => { if (i < 13) a += r / 13; if (i > 114) b += r / 13; }); return a / b; };
    expect(up(at({ slope: { dir: [0, 0, -1], perPc: 1 / 8 } }))).toBeGreaterThan(1.4);
    expect(up(at({ cloud: { at: [0, 0, 30], radius: 22, ln: 4 } }))).toBeLessThan(0.85);
    expect(up(at({ lopsided: [0, 0, 0.8] }))).toBeGreaterThan(1.1);
    const hole = at({ cavity: { at: [0, 0, 5], radius: 14, axis: [1, 0, 0], long: 1, depth: -4, wall: 1.6, thick: 0.1 } }, 6);
    expect(hole.radius).toBeGreaterThan(evenGas(6, 1, 1, 5).radius);
    expect(lnAround({ ...plain, neighbour: { at: [10, 0, 0], radius: 5 } }, [10, 0, 0])).toBeCloseTo(-3, 1);
  });
  it('keeps the build to its schedule, and fits its uniform rows', () => {
    const e: Surroundings = { ...plain, slope: { dir: [0, 0, -1], perPc: 0.05 }, cloud: { at: [0, 25, 0], radius: 15, ln: 3 } }, p = paces(e, 20, 72);
    expect(p.r.reduce((a, x) => a + x, 0) / p.r.length / 20).toBeCloseTo(1, 2);
    expect(p.paces.length).toBe(72);
    expect(aroundRows(e, 1, 1).length).toBe(36);
  });
  it('is the shader\'s own surroundings and blast', () => {
    const e: Surroundings = { ...plain, slope: { dir: [0.6, 0, 0.8], perPc: 0.04 },
      cloud: { at: [12, 3, -4], radius: 9, ln: 4 },
      cavity: { at: [-2, 1, 3], radius: 11, axis: [0, 0.6, 0.8], long: 1.5, depth: -3.5, wall: 1.7, thick: 0.09 },
      neighbour: { at: [-14, 8, 2], radius: 10 }, lopsided: [0.3, -0.4, 0.1], jets: { axis: [0, 0, 1], ln: 2 } };
    const take = (n: string) => new RegExp(`fn ${n}\\([\\s\\S]*?\\n}\\n`).exec(buildSrc)![0], points = SECTORS.slice(0, 96).map((d, i) => d.map(x => x * (0.5 + 0.25 * i)) as [number, number, number]);
    const code = `struct J { around: array<vec4f, 9> }
@group(0) @binding(0) var<storage, read> job: J;
@group(0) @binding(1) var<storage, read_write> at: array<vec4f>;
${take('rb_around')}${take('rb_blast')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = at[id.x].xyz; at[id.x] = vec4f(rb_around(p, job.around), rb_blast(normalize(p), job.around), 0.0, 0.0); }`;
    const at = Float32Array.from(points.flatMap(p => [...p, 0]));
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', points.length, { 0: [Float32Array.from(aroundRows(e, 1, 1)), at] });
    points.forEach((p, i) => {
      const r = Math.hypot(...p);
      expect(at[4 * i]).toBeCloseTo(lnAround(e, p), 3);
      expect(at[4 * i + 1]).toBeCloseTo(lnBlast(e, p.map(x => x / r) as [number, number, number]), 3);
    });
  });
});

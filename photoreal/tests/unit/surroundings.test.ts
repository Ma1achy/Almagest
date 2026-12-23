import { describe, expect, it } from 'vitest';
import { aroundRows, carryFront, evenGas, lnAround, paces, sectorLight, type Surroundings } from '../../src/photometric/physics/nebular/surroundings';

const plain: Surroundings = { layer: { z: 0, height: 1e6 }, grain: 1 };
describe('a front in its surroundings', () => {
  it('is the even-gas law where the gas is even', () => {
    const seen: string[] = [];
    for (const [t, n] of [[1, 0.05], [10, 0.3], [30, 1], [60, 1], [200, 0.1]] as const) {
      const f = carryFront(plain, t, n, 1, 1.4), w = evenGas(t, n), l = sectorLight(plain, f.radius, f.speed, n, 0.6);
      seen.push(`${t} kyr n ${n}: R ${f.radius.toFixed(1)} (${(f.radius / w.radius).toFixed(3)}), v ${f.speed.toFixed(0)} (${(f.speed / w.speed).toFixed(3)}), Ha ${l.ha.toExponential(2)}, OIII ${l.o3.toExponential(2)}, share ${l.share.toFixed(2)}`);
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
});

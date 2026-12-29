/** The veils of the Petrova line: near and far are one thing, and all that moves goes by the clock. */
import { describe, expect, it } from 'vitest';
import { makeArc, POINTS, strands, type ArcAsk } from '../../src/star-life/arc';
import { askOf, fieldOf } from '../../src/star-life/life';
import { petrovaLine, STAR_LIFE_PLACES } from '../../src/star-life/places';
import { CLOTH, NET, rowsFor, VEIL, Waves } from '../../src/star-life/veil';
import { BOXES, insideAt, SparkRows, sparkRows } from '../../src/star-life/spark';
import { CLOTH_LOOK, VeilRows } from '../../src/star-life/petrova';
import { steps } from '../../src/universe/clock';
import veil from '../../src/shaders/photometric/petrova-veil.wgsl?raw';

const given = askOf(petrovaLine())!, ask: ArcAsk = { ...given, field: fieldOf(given.field) }, made = makeArc(ask), many = made.cloths.length / 4 / CLOTH.rows, out = strands(ask, true);
describe('the veils', () => {
  it('are the tufts of the strands: their paths, and all their cells', () => {
    const tufts = new Set(out.map(s => s.own)); expect(many).toBeGreaterThan(tufts.size); expect(made.paths.length).toBe(4 * POINTS * many);
    const first = out.filter(s => s.own === Math.min(...tufts)), at = 60; expect(made.paths[4 * at]).toBeCloseTo(first.reduce((a, s) => a + s.W[3 * at]![0], 0) / first.length, 3);
    for (const way of [1, 0]) { let sum = 0; for (let c = 0; c < many; c++) if (made.cloths[4 * CLOTH.rows * c + 3 + 0 * 4] === way) sum += made.cloths[4 * CLOTH.rows * c]!; expect(sum).toBeCloseTo(1, 4); }
  });
  it('close up into the thin line at both ends', () => { for (let c = 0; c < many; c++) { const wide = (i: number) => made.paths[4 * (c * POINTS + i) + 3]!; expect(wide(POINTS - 1)).toBeLessThan(.03); expect(wide(POINTS - 1)).toBeLessThan(wide(POINTS >> 1) / 5); } });
  it('swing by the clock, the same however a moment was reached, and still after a thousand years', () => {
    const w = new Waves(made.cloths), a = [...w.at(0n)], hour = [...w.at(steps(3600))]; expect(a.some((x, i) => Math.abs(Math.sin(x) - Math.sin(hour[i]!)) > .1)).toBe(true); w.at(steps(3.15576e10)); expect([...w.at(steps(3600))]).toEqual(hour);
    const late = [...w.at(steps(3.15576e10))], later = [...w.at(steps(3.15576e10 + 1))]; expect(Math.max(...late.map((x, i) => Math.min(Math.abs(x - later[i]!), 2 * Math.PI - Math.abs(x - later[i]!))))).toBeLessThan(.02);
  });
  it('have their rows close where the eye is', () => {
    const eye = [61.9, -28.1, 13.8], { at, near } = rowsFor(made.middle, eye); expect(at[0]).toBe(0); expect(at[NET.rows - 1]).toBeCloseTo(1, 6); for (let i = 1; i < at.length; i++) expect(at[i]!).toBeGreaterThanOrEqual(at[i - 1]!); expect(near).toBeGreaterThan(2); expect(near).toBeLessThan(15);
    const steps_ = Array.from(at).slice(1).map((x, i) => x - at[i]!); expect(Math.min(...steps_)).toBeLessThan(1 / NET.rows / 2);
  });
  it('hold sparks only near by, thicker the nearer the eye is', () => {
    const at = (id: string) => { const s = STAR_LIFE_PLACES.find(p => p.id === id)!.make(), R = s.spheres[0]!.radiusM, r = rowsFor(made.middle, s.look!.eye.map((x, i) => x * (i === 1 ? -1 : 1) / R)); return insideAt(r.near, r.f); };
    expect(at('petrova-sparks')).toBeGreaterThan(.8); expect(at('petrova-veils-side')).toBeLessThan(.02); expect(at('petrova-veils-inside')).toBeGreaterThan(at('petrova-veils-side')); expect(insideAt(1, 1)).toBeLessThan(1e-3);
  });
  it('move the sparks by the clock, round once an hour, and never by the size of the place', () => {
    const rows: [[number, number, number], [number, number, number], [number, number, number]] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], one = (m: [number, number, number], s: number, step = 0) => sparkRows(m, rows, 900, 1280, 720, [1, 0, 0], 1, steps(s), step), hour = SparkRows.float('flow', 'hour');
    expect(one([1, 2, 3], 900)[hour]).toBeCloseTo(.25, 6); expect([...one([1, 2, 3], 7200 + 30)]).toEqual([...one([1, 2, 3], 30)]);
    const near = one([1e11 + 5, 2, 3], 0), far = one([1e11 + 5 + 56, 2, 3], 0); expect(near[SparkRows.float('boxes')]).toBeCloseTo(far[SparkRows.float('boxes')]!, 2); for (let k = 0; k < BOXES.many; k++) expect(near[SparkRows.float('boxes') + 4 * k]!).toBeLessThan(BOXES.tile * BOXES.side * BOXES.grow ** k);
    expect(one([0, 0, 0], 0, 0)[SparkRows.float('count', 'still')]).toBe(1); expect(one([0, 0, 0], 0, 60)[SparkRows.float('count', 'still')]).toBe(0);
  });
  it('are read in the shader where they are written', () => {
    for (const [k, v] of [['SWAYS', CLOTH.sways], ['FOLDS', CLOTH.folds], ['STREAKS', CLOTH.streaks], ['GUSTS', CLOTH.gusts], ['BLAZES', CLOTH.blazes], ['MOST', NET.cols]] as const) expect(veil).toContain(`const ${k} = ${v}u;`); expect(veil).toContain(`${VeilRows.rows === 9 ? 'net: vec4f, flow: vec4f' : 'x'}`); expect(VEIL.blaze).toBeGreaterThan(0); expect(CLOTH_LOOK.key).toBeGreaterThan(1);
    expect(STAR_LIFE_PLACES.filter(p => p.make().life!.veils && p.make().filter).length).toBe(4);
  });
});

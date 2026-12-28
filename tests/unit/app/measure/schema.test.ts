import { describe, expect, it } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { apart, faults, judgeBudget, read, trust, type Budgets } from '../../../../src/app/measure/schema.dev';
import { result as made, run } from './bench/proof/result';
import { MOVES, SCENES, cameraAt, editAt, find, type Move } from '../../../../src/app/measure/moves.dev';

describe('result', () => {
  it('goes through JSON, and faults are named by their place', () => {
    const r = made(); expect(faults(r)).toEqual([]); expect(read(JSON.stringify(r))).toEqual({ ok: true, value: r });
    const bad = made() as any; bad.runs[0].frames.cost.p99 = NaN; bad.chip.state = 'busy'; delete bad.machine.gpu; expect(faults(bad).map(f => f.split(':')[0])).toEqual(['result.machine.gpu', 'result.chip.state', 'result.runs[0].frames.cost.p99']);
    expect(read(JSON.stringify({ ...r, version: 99 }))).toMatchObject({ ok: false, error: { kind: 'schema', message: expect.stringContaining('not a result of version') } });
  });
  it('knows what may be said, by adapter, pace and company', () => {
    const at = { adapter: 'hardware', chip: 'clean', pace: 'whole' } as const;
    expect(trust('tails', at).ok).toBe(true); expect(trust('tails', { ...at, chip: 'contended' }).ok).toBe(false); expect(trust('times', { ...at, chip: 'unknown' }).ok).toBe(false);
    expect(trust('compare', { ...at, chip: 'contended' })).toEqual({ ok: true, why: 'others used the chip: sign only' }); expect(trust('compare', { ...at, pace: 'paced' }).ok).toBe(false);
    for (const x of [{ ...at, adapter: 'software' as const }, { ...at, pace: 'paced' as const }]) { expect(trust('times', x).ok).toBe(false); expect(trust('counters', x).ok).toBe(true); expect(trust('pictures', x).ok).toBe(true); }
  });
  it('never sets a clean run against a contended one, nor two machines side by side', () => {
    const a = made(), b = made(); expect(apart(a, b)).toEqual([]); b.chip.state = 'contended'; expect(apart(a, b)).toEqual(['state of the chip: clean and contended']);
    a.chip.state = 'contended'; expect(apart(a, b)).toEqual(['both contended']); a.machine.gpu = 'other'; expect(apart(a, b)[0]).toContain('graphics chip');
  });
});
describe('budget', () => {
  const budgets: Budgets = { version: 1, size: { width: 3024, height: 1890 }, machines: { 'Apple M3 Pro': { '*': { p95Ms: 16.67, detail: .9, memoryMb: 2000 }, disc: { p95Ms: 14 }, 'disc/fast': { ghost: .05 } } } };
  it('takes the closest line, field by field, and holds speed and look apart', () => {
    const l = judgeBudget(made(), run, budgets); expect(l.map(x => [x.what, x.limit, x.state])).toEqual([['p95Ms', 14, 'over'], ['detail', .9, 'over'], ['memoryMb', 2000, 'within'], ['ghost', .05, 'within']]);
  });
  it('judges no time from a shared chip or a small drawn picture, and guesses nothing for another machine', () => {
    const r = made(); r.chip.state = 'contended'; expect(judgeBudget(r, run, budgets)[0]).toMatchObject({ state: 'not judged', why: 'others used the chip' });
    expect(judgeBudget(made(), { ...run, drawnSize: { width: 756, height: 472 } }, budgets).every(x => x.state === 'not judged')).toBe(true);
    r.machine.gpu = 'Apple M3'; expect(judgeBudget(r, run, budgets)).toEqual([]);
  });
});
describe('scenes', () => {
  const fly = (x: number) => ({ ...defaultCamera(300, 200), mode: 'fly' as const, flyPos: [x, 0, 0] as [number, number, number], flyQuat: [.5, -.5, .5, .5] as [number, number, number, number], fovYDeg: 40, flyBankRad: 0 });
  it('have their own names, keep frames that have neighbours, and say when they wait', () => {
    expect(new Set(SCENES.map(s => s.id)).size).toBe(SCENES.length); expect(() => find(['nowhere'])).toThrow("no scene 'nowhere'");
    for (const m of Object.values(MOVES)) for (const k of m.keep) { expect(k).toBeGreaterThan(0); expect(k).toBeLessThan(m.frames - 1); }
    for (const s of SCENES) if (s.waits) expect(s.waits).toMatch(/not/);
  });
  it('move by the index alone: any frame can be made first', () => {
    const [a, b, c] = [fly(8), fly(1), fly(3)];
    for (const m of Object.keys(MOVES) as Move[]) { const all = [...Array(60)].map((_, i) => cameraAt(m, i, a, b, c)); expect(cameraAt(m, 37, a, b, c)).toEqual(all[37]); expect(a).toEqual(fly(8)); }
  });
  it('turn by equal angles and travel by equal shares of the distance', () => {
    const [a, b, c] = [fly(8), fly(1), fly(3)], angle = (i: number) => { const p = cameraAt('fast', i, a, b, c).flyQuat!, q = cameraAt('fast', i + 1, a, b, c).flyQuat!; return 2 * Math.acos(Math.min(1, Math.abs(p.reduce((s, x, k) => s + x * q[k]!, 0)))) * 180 / Math.PI; };
    expect(angle(5)).toBeCloseTo(1.5, 3); expect(angle(50)).toBeCloseTo(1.5, 3);
    const d = [0, 1, 40, 41].map(i => cameraAt('travel', i, a, b, c).flyPos![0]); expect(d[1]! / d[0]!).toBeCloseTo(d[3]! / d[2]!, 6);
    expect(cameraAt('cut', -1, a, b, c).flyPos).toEqual(a.flyPos); expect(cameraAt('cut', 0, a, b, c).flyPos).toEqual(c.flyPos); expect([0, 1, 45].map(i => editAt('edit', i))).toEqual(['there', null, 'back']); expect(editAt('rest', 0)).toBeNull();
  });
});

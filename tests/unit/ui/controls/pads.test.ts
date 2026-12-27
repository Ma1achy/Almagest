import { describe, expect, it } from 'vitest';
import { Learn, Pads, QUESTIONS, identify, standard, type PadLike } from '../../../../src/ui/controls/pads';
import type { Event } from '../../../../src/ui/controls/hands';
import type { PadMap } from '../../../../src/ui/controls/profile';

const pad = (o: Partial<PadLike> & { down?: number[]; value?: Record<number, number> } = {}): PadLike => ({ index: 0, id: 'Fake (STANDARD GAMEPAD Vendor: 045e Product: 0b12)', mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: !!o.down?.includes(i), value: o.value?.[i] ?? (o.down?.includes(i) ? 1 : 0) })), ...o });
const reader = (maps: Record<string, PadMap> = {}) => { const got: Event[] = [], p = new Pads(e => got.push(e), () => maps), log: string[] = []; p.onChange = (w, x) => log.push(`${w} ${x.name}`); return { p, log, read: (...l: (PadLike | null)[]) => { got.length = 0; p.read(l, 5); return got.map(({ at: _, ...e }) => e); } }; };
describe('controllers', () => {
  it('are known by what the browsers say', () => {
    for (const [id, family] of [['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'shapes'], ['54c-9cc-Wireless Controller', 'shapes'], ['057e-2009-Pro Controller', 'swapped'], ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'letters'], ['045e-028e-Microsoft X-Box 360 pad', 'letters'], ['Mystery Stick (Vendor: 1234 Product: 5678)', 'plain'], ['', 'plain']] as const) expect(identify(id).family, id).toBe(family);
    expect(identify('Mystery Stick (Vendor: 1234 Product: 5678)').name).toBe('Mystery Stick');
  });
  it('come and go while running, and let go when they go', () => {
    const { read, log } = reader(); expect(read()).toEqual([]);
    expect(read(null, pad({ index: 1, down: [0] }))).toEqual([{ kind: 'down', input: 'pad:0' }]); expect(read(null, pad({ index: 1, down: [0] }))).toEqual([]);
    expect(read(null, null)).toEqual([{ kind: 'gone', device: 'pad' }]); expect(log).toEqual(['came Xbox Series pad', 'went Xbox Series pad']);
  });
  it('are one pad together, and the other stays when one goes', () => {
    const { read } = reader(), b = (x: number) => pad({ index: 1, id: 'b', axes: [x, 0, 0, 0] });
    expect(read(pad({ value: { 7: 0.4 }, axes: [0.3, 0, 0, 0] }), b(-0.8))).toEqual([{ kind: 'push', input: 'pad:7', x: 0.4 }, { kind: 'stick', input: 'pad:ls', x: -0.8, y: 0 }]);
    expect(read(null, b(-0.8))).toEqual([{ kind: 'gone', device: 'pad' }, { kind: 'stick', input: 'pad:ls', x: -0.8, y: 0 }]);
  });
  it('without the standard layout are learnt, a cross on one axis too', () => {
    const rest = [0, 0, -1, 0, 0, -1, 1.286], raw = (o: { b?: number; a?: [number, number][] }) => { const axes = [...rest]; for (const [i, v] of o.a ?? []) axes[i] = v; return pad({ id: 'odd', mapping: '', axes, buttons: Array.from({ length: 12 }, (_, i) => ({ pressed: o.b === i, value: o.b === i ? 1 : 0 })) }); };
    const answers = [{ b: 2 }, { b: 1 }, { b: 3 }, { b: 0 }, { a: [[6, -1]] }, { a: [[6, 0.143]] }, { a: [[6, 0.714]] }, { a: [[6, -0.429]] }, { a: [[0, 1]] }, { a: [[1, 1]] }, { a: [[3, 1]] }, { a: [[4, -1]] }, { b: 4 }, { b: 5 }, { a: [[2, 1]] }, { a: [[5, 1]] }, { b: 8 }, { b: 9 }, { b: 10 }] as { b?: number; a?: [number, number][] }[];
    const l = new Learn(6000); let t = 0; const see = (o: Parameters<typeof raw>[0]) => l.read(raw(o), t += 50);
    see({}); for (const a of answers) { see({}); see(a); see(a); } expect(l.n).toBe(QUESTIONS.length - 1); see({}); expect(l.done).toBe(false); t += 7000; see({}); expect(l.done).toBe(true);
    const s = (o: Parameters<typeof raw>[0]) => { const { buttons, axes } = standard(raw(o), l.map); return [buttons.flatMap((v, i) => v > 0.5 ? [i] : []), axes]; };
    expect(s({})).toEqual([[], [0, 0, 0, 0]]); expect(s({ b: 2 })).toEqual([[0], [0, 0, 0, 0]]); expect(s({ a: [[6, -0.714], [4, -1], [2, 0.6]] })).toEqual([[6, 12, 15], [0, 0, 0, 1]]); expect(s({ a: [[6, 1]] })).toEqual([[12, 14], [0, 0, 0, 0]]); expect(s({ a: [[6, 0.143]] })[0]).toEqual([13]);
    const { p, read } = reader(); expect(read(raw({ b: 2 }))).toEqual([]); expect(p.strange).toHaveLength(1); expect(reader({ odd: l.map }).read(raw({ b: 2 }))).toEqual([{ kind: 'down', input: 'pad:0' }]);
  });
  it('shake only if they can', () => { const { p, read } = reader(); p.shake(1, 100); let n = 0; read(pad({ vibrationActuator: { playEffect: () => { n++; return Promise.resolve(); } } })); p.shake(1, 100); expect(n).toBe(1); });
});

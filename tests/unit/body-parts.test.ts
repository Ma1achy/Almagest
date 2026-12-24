import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { ORDER, PLACES, partsKey, readyFor, withParts, type Place } from '../../src/photometric/body/parts';
import { holePart } from '../../src/photometric/body/hole/layer';
import { ringPart } from '../../src/photometric/body/ring';
import { starPart } from '../../src/photometric/body/star';
import { livingStandIn, mixes, parts } from './engine/trace-parts';

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
describe('optional parts of the body trace', () => {
  it('leave no mark when there are none: the text is that of before there were places', () => {
    // The trace's own text without its marks. The ground's materials are left out: they change with every family (engine/matter), and have tests of their own.
    const own = bodyTraceCode().replace(/const GROUND_WORDS = [\s\S]*?(?=\/\/ What the ground looks like close by)/, '');
    expect(own).not.toContain('fn mat_young'); expect(hash(own)).toBe('825475b2a8404918');
    for (const code of Object.values(mixes())) expect(code).not.toContain('#place');
  });
  it('stand in one written order, however they are asked', () => {
    const a = bodyTraceCode([ringPart, starPart, holePart, livingStandIn]), b = bodyTraceCode([livingStandIn, starPart, ringPart, holePart]);
    expect(a).toBe(b); expect(partsKey(parts)).toBe(ORDER.join('+'));
    const body = a.slice(a.indexOf('fn body_trace(')), at = (s: string) => { const i = body.indexOf(s); expect(i, s).toBeGreaterThan(0); return i; };
    const order = ['rings_meet(', 'rings_upto(ring_limit', 'hole_look(', 'living_stand_in.x', 'b.land > 0.5 && r_px', "The ramp's own width", 'rings_upto(1e37'].map(at);
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });
  it('have one light: the bare one is called by it alone, and once for each mix', () => {
    for (const [name, code] of Object.entries(mixes())) {
      expect(code.match(/fn light_at\(/g), name).toHaveLength(1);
      expect(code.match(/\blight_bare\(/g)?.length ?? 0, name).toBe(name.includes('rings') ? 2 : 0);
    }
  });
  it('say what is wrong: a place lost or doubled, a part asked twice or unknown', () => {
    const marked = Object.keys(PLACES).map(p => `// #place ${p}\n${p === 'light_at' ? 'fn light_at(\n' : ''}`).join('');
    expect(withParts(marked)).toBe('fn light_at(\n');
    expect(() => withParts(marked.replace('// #place over\n', ''))).toThrow('0 places "over"');
    expect(() => withParts(`${marked}// #place over\n`)).toThrow('2 places "over"');
    expect(() => withParts(`${marked}// #place elsewhere\n`)).toThrow('elsewhere');
    expect(() => withParts(marked, [ringPart, ringPart])).toThrow('twice');
    expect(() => withParts(marked, [{ id: 'fog', module: '', at: {} }])).toThrow('fog');
    expect(() => withParts(marked, [{ ...ringPart, at: { nowhere: '' } as Partial<Record<Place, string>> }])).toThrow('nowhere');
  });
  it('stay while a larger set is made: rings do not go away because a star is asked for', () => {
    const has = (...keys: string[]) => (k: string) => keys.includes(k), ids = (p: readonly { id: string }[]) => p.map(x => x.id).join('+');
    expect(ids(readyFor([ringPart, starPart], has('rings')))).toBe('rings');
    expect(ids(readyFor([ringPart, starPart], has()))).toBe('');
    expect(readyFor([ringPart, starPart], has('rings', 'star', 'star+rings'))).toHaveLength(2);
    // Two single ones ready: the same choice however they are asked.
    expect(ids(readyFor([ringPart, starPart], has('rings', 'star')))).toBe(ids(readyFor([starPart, ringPart], has('rings', 'star'))));
    // Nothing that is not in the scene is ever drawn.
    expect(ids(readyFor([ringPart], has('star', 'star+rings')))).toBe('');
  });
});

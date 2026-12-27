import { describe, expect, it } from 'vitest';
import { Builds } from '../../../src/engine/builds';
import { kind, type AnyKind } from '../../../src/engine/kind';
import { template } from '../../../src/kinds/template/index';

describe('the queue of builds', () => {
  it('spends its time on the largest error, one at least, and refuses a long one', () => {
    const ran: number[] = [], said: string[] = [], k = kind({ ...template, builds: { b: { estimateMs: (r: any) => r.ms, encode: (_: GPUCommandEncoder, r: any) => { ran.push(r.ms); } } } } as any) as AnyKind, b = new Builds(t => said.push(t));
    const ask = () => [10, 20, 30].map((ms, i) => b.ask(k, 'b', { ms }, i)); let keys = ask(); b.ask(k, 'b', { ms: 500 }, 99);
    b.run(null!, 5); expect(ran).toEqual([30]); expect(said[0]).toContain('500 ms'); expect(keys.map(x => b.ready(x))).toEqual([false, false, true]); keys = ask(); b.run(null!, 100); expect(ran).toEqual([30, 20, 10]); b.forget(); expect(b.ready(keys[0]!)).toBe(false);
  });
});

import { expect, it } from 'vitest';
import { PassGraph } from '../../src/photometric/gpu/pass-graph';
import { splitEncoder } from '../../src/photometric/gpu/submit-budget';

it('a pass keeps its name when its work is cut into several submissions', () => {
  const sent: string[][] = [], device = { createCommandEncoder: () => { const list: string[] = []; return { beginComputePass(d?: { label?: string }) { if (!Array.isArray(list)) throw Error('lost'); list.push(d?.label ?? ''); return { end() {} }; }, finish: () => list }; } } as unknown as GPUDevice;
  const { enc, cut } = splitEncoder(device, c => sent.push(c as unknown as string[]));
  const go = (label?: string) => enc.beginComputePass(label ? { label } : undefined).end(), pass = (name: string, encode: () => void) => ({ name, reads: [], writes: [], encode });
  new PassGraph('g', {}, [pass('march', () => { go(); cut('march', 1, 1); go(); cut('march', 1, 1); go('tent'); }), pass('look', () => go())], {}).execute(enc, { tsOn: false });
  sent.push(enc.finish() as unknown as string[]); expect(sent).toEqual([['march'], ['march'], ['march: tent', 'look']]);
});

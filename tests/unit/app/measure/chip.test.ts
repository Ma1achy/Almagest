import { valueOf } from '../../names/value';
import { describe, expect, it } from 'vitest';
import { mayRun, type Ask, type StageRecord } from '../../../../src/app/measure/chip.dev';

const key = 'sun 3024x1890 build commit', rec = (stage: StageRecord['stage'], dearestPieceMs = 10, frameMs = 80, seen?: boolean): StageRecord => ({ stage, key, dearestPieceMs, frameMs, seen });
const all = [rec('quarter', 2), rec('half', 6), rec('full', 20), rec('first-ten', 20, 80, true)];
const ask = (o: Partial<Ask>): Ask => ({ stage: 'run', key, before: all, agreed: key, chip: 'clean', want: 'numbers', framesInABlock: 60, restMs: 1000, ...o });
describe('rules of the shared chip', () => {
  it('goes from small to large, paced, and never skips a stage', () => {
    expect(valueOf(mayRun(ask({ stage: 'quarter', before: [] })))).toEqual({ pace: 'paced', stopMs: 400 });
    expect(mayRun(ask({ stage: 'half', before: [] }))).toMatchObject({ ok: false, error: { message: expect.stringContaining("'quarter'") } }); expect(mayRun(ask({ stage: 'full', before: [rec('quarter')] }))).toMatchObject({ ok: false, error: { message: expect.stringContaining("'half'") } });
    expect(mayRun(ask({ stage: 'full', before: [rec('quarter', 2), rec('half', 30)] }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('up to 120 ms') } });
    expect(mayRun(ask({ before: all.map(r => ({ ...r, key: 'another build' })) }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('not on record') } });
  });
  it('draws whole frames only when agreed for this run, short enough, and looked at', () => {
    expect(valueOf(mayRun(ask({})))).toEqual({ pace: 'whole', stopMs: 400 });
    expect(mayRun(ask({ agreed: null }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('not agreed') } }); expect(mayRun(ask({ agreed: '1' }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('not agreed') } });
    expect(mayRun(ask({ before: [all[0]!, all[1]!, rec('full', 20, 260), all[3]!] }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('260 ms together') } }); expect(mayRun(ask({ before: [all[0]!, all[1]!, rec('full', 101), all[3]!] }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('101 ms') } });
    expect(mayRun(ask({ before: [...all.slice(0, 3), rec('first-ten')] }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('looked') } });
  });
  it('on a shared chip compares only, in short blocks with rests', () => {
    for (const chip of ['contended', 'unknown'] as const) { expect(mayRun(ask({ chip }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('wait for a free chip') } }); expect(valueOf(mayRun(ask({ chip, want: 'compare' }))).pace).toBe('whole'); }
    expect(mayRun(ask({ chip: 'contended', want: 'compare', framesInABlock: 200 }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('at most 60') } }); expect(mayRun(ask({ chip: 'contended', want: 'compare', restMs: 0 }))).toMatchObject({ ok: false, error: { message: expect.stringContaining('rest') } });
  });
});

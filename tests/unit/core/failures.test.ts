import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { attempt, attemptAsync, broken, failed, succeeded, unhandled, type Result } from '../../../src/core/result';
import { places } from '../../../tools/checks/rules.mjs';

const rules = (files: Record<string, string>) => places(new Map(Object.entries(files))).map(p => p.rule).filter(r => r !== 'layer' && r !== 'place');
const ts = (text: string) => rules({ 'src/engine/a.ts': text }), rust = (text: string) => rules({ 'src/makers/a/src/lib.rs': text });

describe('each planted failure is caught', () => {
  it.each([
    ['swallow', 'try { go(); } catch {}'],
    ['swallow', 'try { go(); } catch { /* not allowed here */ }'],
    ['swallow', 'const f = () => { try { return go(); } catch { return null; } };'],
    ['swallow', 'try { go(); } catch (e) { tidy(); }'],
    ['swallow', 'try { go(); } catch (e) { tidy(x.e); }'],
    ['swallow', 'go().catch(() => {});'],
    ['swallow', 'const a = go().catch(() => []);'],
    ['swallow', 'go().then(use, () => {});'],
    ['swallow', 'go().catch();'],
    ['log-only', 'try { go(); } catch (e) { console.warn(e); }'],
    ['log-only', "go().catch((e: unknown) => { console.error('no', e); });"],
    ['log-only', 'go().catch(e => console.error(e));'],
    ['throws', "throw new Error('no room');"],
    ['throws', 'try { go(); } catch (e) { throw e; }'],
    ['result-type', "export const find = () => { return failed({ kind: 'late' }); };"],
    ['result-type', "export const find = (n: number) => { if (n) return failed({ kind: 'late' }); return succeeded(n); };"],
    ['result-unread', "function load(): Result<number, Late> { return failed({ kind: 'late' }); }\nload();"],
    ['result-unread', "async function load(): Promise<Result<number, Late>> { return failed({ kind: 'late' }); }\nasync function b() { await load(); }"],
    ['result-unread', "class A { load(): Result<number, Late> { return failed({ kind: 'late' }); } go() { this.load(); } }"],
    ['result-unread', "function load(): Result<number, Late> { return failed({ kind: 'late' }); }\nvoid load();"],
  ])('%s: %s', (rule, text) => { expect(ts(text)).toEqual([rule]); });
  it.each([
    ['unwrap', 'fn a() { b().unwrap(); }'],
    ['unwrap', 'fn a() { panic!("no {}", 1); }'],
    ['unwrap', 'fn a() { todo!(); }'],
    ['unwrap', 'fn a() { b().expect("bad"); }'],
    ['unwrap', '#[cfg(test)]\nmod t { fn x() { a().unwrap(); } }\nfn a() { b().unwrap(); }'],
    ['rust-swallow', 'fn a() {\n  let _ = write(b);\n}'],
    ['rust-swallow', 'fn a() {\n  write(b).ok();\n}'],
  ])('%s: %s', (rule, text) => { expect(rust(text)).toEqual([rule]); });
  it('in a call from another file', () => {
    expect(rules({ 'src/engine/a.ts': "export function load(): Result<number, Late> { return failed({ kind: 'late' }); }", 'src/engine/b.ts': "import { load } from './a';\nload();" })).toEqual(['result-unread']);
  });
  it('checks the imported function when another module uses the same name', () => {
    const faults = places(new Map([
      ['src/app/notice.mjs', 'export function tell(message) { throw Error(message); }'],
      ['src/app/notice.d.mts', 'export function tell(message: string): never;'],
      ['src/app/measure.ts', "export function tell(): Result<number, Late> { return failed({ kind: 'late' }); }"],
      ['src/app/page.ts', "import { tell } from './notice.mjs';\ntell('Give a number');"],
      ['src/app/read.ts', "import { tell } from './measure';\ntell();"],
    ])).filter(place => place.rule === 'result-unread');
    expect(faults.map(place => place.file)).toEqual(['src/app/read.ts']);
  });
});

describe('what is dealt with passes', () => {
  it.each([
    'src/search/distance/addressed.ts', 'src/search/distance/catalogue.ts', 'src/search/distance/tree.ts',
    'src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/blocks.ts',
    'src/engine/simulate/particles/face.ts', 'src/session/surface/picture.ts',
    'src/makers/shared/light/sources/design.ts', 'src/makers/shared/light/sources/travel.ts',
  ])('declares which answers can fail in %s', file => {
    const faults = rules({ [file]: readFileSync(file, 'utf8') });
    expect(faults).not.toContain('result-type');
  });
  it.each([
    "try { go(); } catch (e) { noteFault('Going', String(e)); }",
    "function f(): Result<number, Late> { try { return succeeded(go()); } catch { return failed({ kind: 'late' }); } }",
    'go().catch(fail);', 'go().then(use, this.fail);', "heard(go(), 'Going');", 'const a = map.catch;',
    "function load(): Result<number, Late> { return failed({ kind: 'late' }); }\nconst r = load();\nif (!r.ok) tell(r.error);",
    "const f = (): Result<number, Late> => failed({ kind: 'late' });",
    "broken('the list is sorted');",
  ])('%s', text => { expect(ts(text)).toEqual([]); });
  it.each([
    'fn a() -> Result<u8, E> { let c = b()?; Ok(c) }', 'fn a() { b().unwrap_or(0); }', 'fn a() { b().expect("the table holds every kind"); }',
    '#[cfg(test)]\nmod t { #[test] fn x() { a().unwrap(); } }', '// b().unwrap()\nfn a() { let s = "x.unwrap()"; }', 'fn a() {\n  let _ = share;\n}', 'fn a() { let c = b().ok(); }',
  ])('%s', text => { expect(rust(text)).toEqual([]); });
});

describe('a Result', () => {
  type Fault = { kind: 'zero' } | { kind: 'thrown'; why: string };
  const half = (n: number): Result<number, Fault> => n ? succeeded(n / 2) : failed({ kind: 'zero' });
  const told = (r: Result<number, Fault>) => {
    if (r.ok) return String(r.value);
    switch (r.error.kind) { case 'zero': return 'zero'; case 'thrown': return r.error.why; default: return unhandled(r.error); }
  };
  it('gives its value or its fault', () => { expect([told(half(4)), told(half(0))]).toEqual(['2', 'zero']); });
  it('takes in what others throw', async () => {
    const why = (e: unknown) => ({ kind: 'thrown', why: (e as Error).message }) as const;
    expect(told(attempt(() => { throw new Error('gone'); }, why))).toBe('gone');
    expect(told(await attemptAsync(() => Promise.reject(new Error('late')), why))).toBe('late');
    expect(told(await attemptAsync(() => Promise.resolve(3), why))).toBe('3');
  });
  it('throws for a broken promise alone', () => { expect(() => broken('sorted')).toThrow('Broken promise: sorted'); });
});

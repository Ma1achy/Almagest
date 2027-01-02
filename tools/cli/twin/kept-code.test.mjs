import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { keptCode } from './kept-code.mjs';

let at;
beforeEach(() => { at = mkdtempSync(join(tmpdir(), 'kept-code-')); });
afterEach(() => { rmSync(at, { recursive: true }); });

it('builds once for processes that ask at the same time, and each reads the whole file', async () => {
  const ask = () => promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
    import { appendFileSync } from 'node:fs';
    import { keptCode } from './tools/cli/twin/kept-code.mjs';
    const { code, map } = await keptCode(['one'], async () => {
      appendFileSync(${JSON.stringify(join(at, 'made'))}, 'x');
      await new Promise(done => setTimeout(done, 1500));
      return { code: Buffer.alloc(8_000_000, 'a'), map: 'map' };
    }, ${JSON.stringify(at)});
    console.log(code.length, map);`]);
  const told = await Promise.all([ask(), ask(), ask()]);
  expect(told.map(({ stdout }) => stdout.trim())).toEqual(Array(3).fill('8000000 map'));
  expect(readFileSync(join(at, 'made'), 'utf8')).toBe('x');
}, 60_000);

it('makes another for another question, and takes over from one that died at it', async () => {
  const make = text => async () => ({ code: Buffer.from(text), map: '{}' });
  expect(String((await keptCode(['one'], make('first'), at)).code)).toBe('first');
  expect(String((await keptCode(['one'], make('again'), at)).code)).toBe('first');
  expect(String((await keptCode(['two'], make('second'), at)).code)).toBe('second');
  const [folder] = readdirSync(at).map(name => join(at, name)), one = readdirSync(folder).filter(name => name.endsWith('.mjs'))[0];
  const stem = join(folder, one.slice(0, -4)), was = readFileSync(stem + '.mjs', 'utf8');
  rmSync(stem + '.mjs');
  writeFileSync(stem + '.making', '999999999');
  expect(String((await keptCode([was === 'first' ? 'one' : 'two'], make('after'), at)).code)).toBe('after');
}, 60_000);

it('keeps nothing of a build that fails, and lets the next one try', async () => {
  await expect(keptCode(['bad'], async () => { throw Error('no such file'); }, at)).rejects.toThrow('no such file');
  expect(String((await keptCode(['bad'], async () => ({ code: Buffer.from('well'), map: '' }), at)).code)).toBe('well');
}, 60_000);

it('makes new code when a file of src or of data has changed, and keeps none that read a file besides', async () => {
  const tree = join(at, 'tree'), put = (file, text) => { mkdirSync(dirname(join(tree, file)), { recursive: true }); writeFileSync(join(tree, file), text); };
  for (const file of ['package-lock.json', 'bundle.mjs', 'file-patterns.mjs', 'kept-code.mjs'].map((name, i) => i ? 'tools/cli/twin/' + name : name)) put(file, '');
  put('src/film.json', '1');
  put('data/parts/film.json', '1');
  const ask = async (text, outside = []) => (await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
    const { keptCode, outsideSum } = await import(${JSON.stringify(resolve('tools/cli/twin/kept-code.mjs'))});
    const { code } = await keptCode(['one'], async () => ({ code: Buffer.from(${JSON.stringify(text)}), map: '', outside: outsideSum(${JSON.stringify(outside)}) }), ${JSON.stringify(join(at, 'kept'))});
    console.log(String(code));`], { cwd: tree })).stdout.trim();
  expect(await ask('loose', ['src/film.json', 'node_modules/a/b.js', 'notes/film.json'])).toBe('loose');
  expect(await ask('first')).toBe('first');
  expect(await ask('same')).toBe('first');
  put('data/parts/film.json', '22');
  expect(await ask('second')).toBe('second');
  put('src/film.json', '22');
  expect(await ask('third')).toBe('third');
}, 60_000);

import ts from 'typescript';
import { expect, it } from 'vitest';
import { askedNames } from './asked-names.mjs';

function asked(text) {
  const options = { strict: true, target: ts.ScriptTarget.ES2022, noLib: true }, host = ts.createCompilerHost(options), file = '/root/src/a.ts';
  const source = ts.createSourceFile(file, text, options.target, true);
  const own = { ...host, getSourceFile: name => name === file ? source : undefined, fileExists: name => name === file, readFile: () => text, writeFile() {} };
  return askedNames(ts.createProgram([file], options, own), '/root').map(({ what }) => what);
}
const GROUND = 'interface Ground { reliefAt(): number }\ndeclare const ground: Ground;\n';

it('finds the old name of a renamed part asked as text', () => {
  expect(asked(GROUND + "export const has = 'heightAt' in ground;")).toEqual(["asks for 'heightAt' in ground"]);
  expect(asked(GROUND + "export const has = (value: object) => 'heightAt' in value;")).toEqual(["asks for 'heightAt' in value"]);
  expect(asked(GROUND + "export const has = <T extends object>(value: T) => 'heightAt' in value;")).toEqual(["asks for 'heightAt' in value"]);
});

it('passes a name that the type, one of its kinds, or an open record holds', () => {
  expect(asked(GROUND + "export const has = 'reliefAt' in ground;")).toEqual([]);
  expect(asked("declare const fault: { says: string } | { why: string };\nexport const has = 'why' in fault;")).toEqual([]);
  expect(asked("declare const all: { [name: string]: number };\nexport const has = 'oak' in all;")).toEqual([]);
  expect(asked(GROUND + "export const has = (value: object) => 'reliefAt' in value;")).toEqual([]);
});

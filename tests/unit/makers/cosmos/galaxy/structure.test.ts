import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import ts from 'typescript';
import { treeOf } from '../../../../../tools/checks/parsed.mjs';
import { isWrittenFile, searchedTexts } from '../../../../../tools/checks/slop/comments.mjs';
import { repeatedPlaces, slopPlaces } from '../../../../../tools/checks/slop/index.mjs';

const searched = searchedTexts();
const files = ['src/makers/cosmos/galaxy', 'tests/unit/makers/cosmos/galaxy'].flatMap(root =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => /\.(ts|wgsl)$/.test(file))
    .map(file => join(root, file)));

it('keeps units in types and uses checked inputs and single owners', () => {
  const issues = files.flatMap(file => {
    const source = readFileSync(file, 'utf8');
    if (isWrittenFile(file, source)) return [];
    return slopPlaces(file, source, searched);
  });
  expect(issues, 'Use named units, explicit sources and checked types. Give each mutable value one owner.').toEqual([]);
});

it('shares repeated test arrangements and assertions', () => {
  const tests = files.filter(file => file.startsWith('tests/'));
  const sources = new Map(tests.map(file => [file, readFileSync(file, 'utf8')]));
  expect(repeatedPlaces(sources), 'Extract shared fixtures or assertions beside the tests.').toEqual([]);
});

it('keeps each galaxy calculation in one place', () => {
  const written = files.filter(file => file.startsWith('src/') && !isWrittenFile(file, readFileSync(file, 'utf8')));
  const sources = new Map(written.map(file => [file, readFileSync(file, 'utf8')]));
  expect(repeatedPlaces(sources), 'Share each calculation and pass the model differences as arguments.').toEqual([]);
});

it('keeps each line of hand-written galaxy code within 200 characters', () => {
  const long = files.flatMap(file => {
    const source = readFileSync(file, 'utf8');
    if (isWrittenFile(file, source)) return [];
    return source.split('\n').flatMap((line, i) => line.length > 200 ? [file + ':' + (i + 1)] : []);
  });
  expect(long, 'Split dense statements, long parameter lists and data rows across lines.').toEqual([]);
});

function oversized(file: string, source: string) {
  if (!file.endsWith('.ts') || source.trimEnd().split('\n').length <= 400) return false;
  if (isWrittenFile(file, source)) return false;
  const hasCode = (node: ts.Node): boolean =>
    ts.isFunctionLike(node) || ts.isClassDeclaration(node) || !!ts.forEachChild(node, hasCode);
  return hasCode(treeOf(file, source));
}

it('keeps long tables separate from galaxy calculations', () => {
  const large = files.filter(file => oversized(file, readFileSync(file, 'utf8')));
  expect(large, 'Separate calculations into focused modules and leave data tables on their own.').toEqual([]);
});

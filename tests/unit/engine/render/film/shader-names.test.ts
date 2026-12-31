import { expect, it } from 'vitest';
import { source } from '../../../../../src/engine/render/film/pass.gpu';

it('names no uniform in the film camera that its shader does not declare', () => {
  const code = source.replace(/\/\/.*$/gm, ''), declared = new Set([...code.matchAll(/var<[^>]+>\s*(\w+)/g)].map(([, name]) => name));
  const used = new Set([...code.matchAll(/(?<![.\w])(u_\w+)/g)].map(([, name]) => name));
  expect([...used].filter(name => !declared.has(name))).toEqual([]);
});

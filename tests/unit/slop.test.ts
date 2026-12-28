import { describe, expect, it } from 'vitest';
import { SLOP_SAYS, slopAgainst, slopCounts, slopPlaces, repeatedPlaces } from '../../tools/checks/slop/index.mjs';

const rules = (text: string) => slopPlaces('src/engine/a.ts', text).map(p => p.rule);
const block = Array.from({ length: 7 }, (_, i) => `  const partNumber${i} = measure(world, ${i});`).join('\n');

describe('each planted fault is caught', () => {
  it.each([
    ['comment-out', '// The breadth of the thing\nconst breadth = measure();'],
    ['comment-out', 'const breadth = measure(); /* broad */'],
    ['comment-unsure', '// How far it reaches, m\nconst reach = measure();'],
    ['comment-out', '/** What it does. */\nexport function draw() {}'],
    ['unsafe-type', 'const a = b as unknown as C;'],
    ['unsafe-type', 'const a: any = b;'],
    ['shared-variable', 'export let world = 1;'],
  ])('%s: %s', (rule, text) => { expect(rules(text)).toEqual([rule]); });
  it('a comment in a shader and in Rust', () => {
    expect(slopPlaces('src/engine/a.wgsl', '// The light that is left.\nfn left() -> f32 { return 1.0; }').map(p => p.rule)).toEqual(['comment-out']);
    expect(slopPlaces('src/makers/a/src/b.rs', '/// The light that is left.\npub fn left() -> f32 { 1.0 }').map(p => p.rule)).toEqual(['comment-out']);
  });
  it.each(['core', 'rust'])('two crates under %s keep their counts apart', folder => {
    const { counts } = slopCounts(new Map([[`src/kinds/cosmos/star/${folder}/src/lib.rs`, '/// Of a star.'], [`src/kinds/cosmos/moon/${folder}/src/lib.rs`, '/// Of a moon.']]));
    expect(counts).toEqual({ 'star/lib.rs': { 'comment-out': 1 }, 'moon/lib.rs': { 'comment-out': 1 } });
  });
  it('the same lines twice', () => {
    expect(repeatedPlaces(new Map([['src/a.ts', block], ['src/b.ts', block]])).map(p => p.rule)).toEqual(['repeated']);
  });
});

describe('what is right passes', () => {
  it.each([
    '// source: Kleiber 1932, exponent 3/4\nconst exponent = 0.75;',
    '// #import ./sky.wgsl\nconst sky = 1;',
    "const address = 'https://example.org/a'; ",
    'function draw({ shown, wide, high }: Shape, scene: Scene) {}',
    'function f() {\n  if (!a) return;\n  for (const b of c) if (b) e();\n}',
    'for (let i = 0, x = 1; i < 9; i++) x += i;',
    'const kT = 1;',
    'const isShown = (body: Body) => body.radius > 1;',
  ])('%s', text => { expect(rules(text)).toEqual([]); });
  it('different lines', () => { expect(repeatedPlaces(new Map([['src/a.ts', block], ['src/b.ts', block.replaceAll('world', 'star')]]))).toEqual([]); });
});

describe('the counts only fall', () => {
  const { counts } = slopCounts(new Map([['src/engine/a.ts', 'export let world = 1;\nexport let star = 2;']]));
  it('a new file starts from none', () => { expect(slopAgainst({}, counts).worse).toEqual([{ key: 'engine/a.ts', rule: 'shared-variable', may: 0, has: 2 }]); });
  it('more than before fails, fewer is told', () => {
    expect(slopAgainst({ 'engine/a.ts': { 'shared-variable': 1 } }, counts).worse).toHaveLength(1);
    expect(slopAgainst({ 'engine/a.ts': { 'shared-variable': 3 } }, counts).better).toHaveLength(1);
    expect(slopAgainst(counts, counts)).toEqual({ worse: [], better: [] });
  });
  it('every rule says what to do', () => { for (const text of Object.values(SLOP_SAYS)) expect(text.length).toBeGreaterThan(20); });
});

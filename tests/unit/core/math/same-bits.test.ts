import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { crc32 } from '../../../../src/core/math/crc32';
import * as det from '../../../../src/core/math/det';
import { evenly } from '../../../../src/core/math/evenly';
import { direction, faceOf, finestLevel, nodeAt, texelM } from '../../../../src/core/math/geometry/cube';
import { Fft } from '../../../../src/core/math/fourier/mixed-radix';

const INEXACT = /^(a?(sin|cos|tan)h?|atan2|exp|expm1|pow|log|log10|log1p|log2|cbrt|hypot)$/;
const MATH_ROOT = join(process.cwd(), 'src/core/math');

function listMathSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listMathSources(full));
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') && !entry.name.endsWith('.gen.ts')) out.push(full);
  }
  return out.sort();
}

function inexactUses(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const hits: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Math' && INEXACT.test(node.name.text)) {
      const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
      hits.push(`${relative(MATH_ROOT, file).split(sep).join('/')}:${line} Math.${node.name.text}`);
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AsteriskAsteriskToken) {
      const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
      hits.push(`${relative(MATH_ROOT, file).split(sep).join('/')}:${line} **`);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return hits;
}

function float64Crc(values: readonly number[]): number {
  const bytes = new Uint8Array(values.length * 8);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < values.length; i++) view.setFloat64(i * 8, values[i]!, true);
  return crc32(bytes);
}

it('uses no host transcendentals or exponentiation operator in hand-written src/core/math modules', () => {
  const violations = listMathSources(MATH_ROOT).flatMap(inexactUses);
  expect(violations).toEqual([]);
});

it('evaluates pow2 accurately across binary64 exponents, integers, subnormals and endpoints', () => {
  let worst = 0;
  for (let i = 0; i <= 4096; i++) {
    const x = -1020 + (2040 * i) / 4096;
    const got = det.pow2(x);
    const ref = Math.pow(2, x);
    worst = Math.max(worst, Math.abs(got - ref) / ref);
  }
  expect(worst).toBeLessThanOrEqual(3.5e-16);
  for (let k = -1074; k <= 1023; k++) expect(det.pow2(k)).toBe(det.two(k));
  expect(det.pow2(-1075)).toBe(0);
  expect(det.pow2(-Infinity)).toBe(0);
  expect(det.pow2(1024)).toBe(Infinity);
  expect(det.pow2(Infinity)).toBe(Infinity);
  expect(det.pow2(NaN)).toBeNaN();
  expect(det.two(NaN)).toBeNaN();
});

it('keeps IEEE edge cases for det.pow without altering positive-base values', () => {
  expect(det.pow(0, 0)).toBe(1);
  expect(det.pow(-3.5, 0)).toBe(1);
  expect(det.pow(NaN, 0)).toBe(1);
  expect(det.pow(0, -1)).toBe(Infinity);
  expect(det.pow(0, 0.5)).toBe(0);
  expect(det.pow(0, NaN)).toBeNaN();
  expect(det.pow(-2, 2)).toBeCloseTo(4, 14);
  expect(det.pow(-2, 3)).toBeCloseTo(-8, 14);
  expect(det.pow(-2, 0.5)).toBeNaN();
  expect(det.pow(2.5, -1.35)).toBe(det.exp(-1.35 * det.log(2.5)));
});

it('matches exact cross-machine binary64 words for pow2, cube geometry, evenly and mixed-radix FFT', () => {
  const bits = new DataView(new ArrayBuffer(8));
  const word = (value: number) => {
    bits.setFloat64(0, value);
    return bits.getBigUint64(0).toString(16).padStart(16, '0');
  };
  // source: binary64 IEEE-754 words of src/core/math/det.ts pow2 (Mac arm64, verified <= 3.5e-16 against 2^x).
  expect(word(det.pow2(-0.8))).toBe('3fe2611186bae674');
  expect(word(det.pow2(0.35))).toBe('3ff46499af31b006');
  expect(word(det.pow2(-1074.4))).toBe('0000000000000001');
  expect(word(det.pow2(1023.75))).toBe('7feae89f995ad3ae');

  const cubeSamples = [
    nodeAt(0, 17),
    nodeAt(12, 4097),
    texelM(6_371_000, 0),
    texelM(6_371_000, 15),
    finestLevel(3_389_500),
    finestLevel(6_371_000),
    ...direction(3, -0.37, 0.61),
    faceOf([0.2, -0.9, 0.35]).u,
    faceOf([0.2, -0.9, 0.35]).v,
  ];

  expect(evenly(13)).toEqual([0, 8, 4, 12, 2, 10, 6, 1, 9, 5, 3, 11, 7]);

  const re = new Float64Array(47);
  const im = new Float64Array(47);
  for (let i = 0; i < 47; i++) {
    re[i] = det.cos(0.31 * i);
    im[i] = det.sin(-0.19 * i);
  }
  Fft.of(47).run(re, im);
  // source: IEEE-754 little-endian CRC-32 of exact cube geometry and Bluestein length-47 FFT using core/math/det.ts.
  expect(float64Crc(cubeSamples).toString(16).padStart(8, '0')).toBe('2cfa576f');
  expect(float64Crc([...re, ...im]).toString(16).padStart(8, '0')).toBe('64a04edc');
});

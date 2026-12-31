import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import * as det from '../../../../../src/core/math/det';
import { direction, nodeAt } from '../../../../../src/core/math/geometry/cube';
import {
  formatCrc32,
  hashFloat32,
  hashFloat64,
  hashGroundPatch,
  hashMatterSamples,
  hashSheet,
} from '../../../../../src/makers/land/planet-sites/land/ground/exact/hash';
import {
  compareProbeRuns,
  DEFAULT_GROUND_PROBES,
  runGroundProbe,
  runGroundProbes,
} from '../../../../../src/makers/land/planet-sites/land/ground/exact/probes';
import type { Matter, Sheet } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { LivingSheet } from '../../../../../src/makers/land/planet-sites/living/ground/relief';

const INEXACT = /^(a?(sin|cos|tan)h?|atan2|exp|expm1|pow|log|log10|log1p|log2|cbrt|hypot)$/;
const EXACT_ROOT = join(process.cwd(), 'src/makers/land/planet-sites/land/ground/exact');

function makeAnalyticalSheet(nx: number, ny: number): Sheet {
  const n = nx * ny;
  const h = new Float64Array(n);
  const lost = new Float32Array(n);
  const age = new Float32Array(n);
  const fresh = new Float32Array(n);
  const held = new Float32Array(n);
  const wake = new Float32Array(n);
  const rubble = new Float32Array(n);
  const m = new Float64Array(n * 6);
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      const d = direction(2, nodeAt(3, 16 + x), nodeAt(3, 24 + y));
      const elevation = 1200 * det.sin(4.5 * d[0]) * det.cos(3.2 * d[1]) + 450 * det.tanh(2.1 * d[2]);
      h[i] = elevation;
      lost[i] = det.exp(-0.5 * (x + y));
      age[i] = 0.001 + 0.0002 * i;
      fresh[i] = det.pow2(-0.4 * (x + 1));
      held[i] = 0.05 * x;
      wake[i] = 0.03 * y;
      rubble[i] = 0.1 + 0.01 * i;
      for (let k = 0; k < 6; k++) m[i * 6 + k] = elevation * 0.1 * (k + 1);
    }
  }
  return { x0: 16, y0: 24, nx, ny, h, lost, age, fresh, held, wake, rubble, m };
}

it('uses no host transcendentals or exponentiation operator in ground/exact', () => {
  const hits: string[] = [];
  for (const name of readdirSync(EXACT_ROOT).filter(f => f.endsWith('.ts'))) {
    const file = join(EXACT_ROOT, name);
    const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Math' && INEXACT.test(node.name.text)) {
        hits.push(`${name}:Math.${node.name.text}`);
      } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AsteriskAsteriskToken) {
        hits.push(`${name}:**`);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  expect(hits).toEqual([]);
});

it('hashes IEEE-754 little-endian bits with 1-ULP and signed-zero sensitivity', () => {
  expect(formatCrc32(0x000abcde)).toBe('000abcde');
  expect(hashFloat64([0])).not.toBe(hashFloat64([-0]));
  expect(hashFloat64([1.0])).not.toBe(hashFloat64([1.0 + Number.EPSILON]));
  expect(hashFloat32([1.0])).not.toBe(hashFloat32([Math.fround(1.0 + 1e-6)]));

  const patch = makeAnalyticalSheet(5, 5);
  const sampleMatter: Matter[] = [
    { share: Float64Array.of(0.4, 0.35, 0.25), loose: 0.6, cover: [0.02, 0.05, 0.1, 0.15] },
    { share: Float64Array.of(0.1, 0.6, 0.3), loose: 0.25, cover: [0.01, 0.03, 0.06, 0.09], wet: 0.4, water: 0.1 },
  ];
  const digest = hashSheet(patch, sampleMatter);
  expect(digest.sampleCount).toBe(25);
  expect(digest.matterCrc).toBe(hashMatterSamples(sampleMatter));
  // source: IEEE-754 little-endian CRC-32 of exact analytical sheet built solely from core/math/det and core/math/geometry/cube.
  expect([digest.heightCrc, digest.fieldsCrc, digest.matterCrc, digest.combinedCrc]).toEqual([
    '18054cf1',
    '0e27e3da',
    '7da0111d',
    'bbd4361d',
  ]);

  const shifted = makeAnalyticalSheet(5, 5);
  shifted.h[12] = shifted.h[12]! * (1 + Number.EPSILON);
  const shiftedDigest = hashSheet(shifted, sampleMatter);
  expect(shiftedDigest.heightCrc).not.toBe(digest.heightCrc);
  expect(shiftedDigest.combinedCrc).not.toBe(digest.combinedCrc);
  expect(shiftedDigest.fieldsCrc).toBe(digest.fieldsCrc);

  const livingA: LivingSheet = {
    ...patch,
    water: new Float32Array(25),
    warm: new Float32Array(25).fill(288),
    rain: new Float32Array(25).fill(0.9),
    damp: new Float32Array(25).fill(0.2),
    crest: new Float32Array(25),
  };
  const livingB: LivingSheet = { ...livingA, rain: new Float32Array(25).fill(0.91) };
  expect(hashSheet(livingA).fieldsCrc).not.toBe(hashSheet(livingB).fieldsCrc);

  const gpA = { heightM: Float64Array.of(10, 20, 30, 40), shares: Float32Array.of(0.5, 0.5, 1, 0), waters: Float32Array.of(0, 0.1, 0, 0) };
  const gpB = { ...gpA, waters: Float32Array.of(0, 0.2, 0, 0) };
  expect(hashGroundPatch(gpA).combinedCrc).not.toBe(hashGroundPatch(gpB).combinedCrc);
});

it('produces deterministic, order-independent, cross-machine golden hashes for all default ground probes', () => {
  const hostNames = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'exp', 'expm1', 'log', 'log2', 'log10', 'log1p', 'pow', 'cbrt', 'hypot'] as const;
  const saved = Object.fromEntries(hostNames.map(name => [name, Math[name]]));
  const hostHits: string[] = [];
  for (const name of hostNames) {
    (Math as unknown as Record<string, (...args: number[]) => number>)[name] = (...args: number[]) => {
      hostHits.push(name);
      return (saved[name] as (...a: number[]) => number)(...args);
    };
  }
  let forward: ReturnType<typeof runGroundProbes>;
  try {
    forward = runGroundProbes(DEFAULT_GROUND_PROBES);
  } finally {
    for (const name of hostNames) {
      (Math as unknown as Record<string, unknown>)[name] = saved[name];
    }
  }
  expect(hostHits).toEqual([]);

  const reversed = runGroundProbes([...DEFAULT_GROUND_PROBES].reverse()).reverse();

  expect(forward).toHaveLength(DEFAULT_GROUND_PROBES.length);
  for (const result of forward) {
    expect(Number.isFinite(result.digest.minHeightM)).toBe(true);
    expect(Number.isFinite(result.digest.maxHeightM)).toBe(true);
    expect(result.digest.maxHeightM).toBeGreaterThan(result.digest.minHeightM);
    expect(result.digest.matterCrc).toMatch(/^[0-9a-f]{8}$/);
  }
  expect(compareProbeRuns(forward, reversed)).toEqual([]);

  expect(forward[0]!.digest.fieldCrcs, 'names the field that differs on this machine').toEqual({
    lost: '49cd1122', age: '856a6643', fresh: '0d15f915', held: '0d15f915', wake: '0d15f915', rubble: '0d15f915',
    m0: '100c6c48', m1: '9a0f134e', m2: '9c41e2e5', m3: '02dee0ae', m4: 'cff54868', m5: '95270fc1',
  });
  // source: IEEE-754 little-endian CRC-32 digests of DEFAULT_GROUND_PROBES computed with core/math/det (Mac arm64; verified <= 2.9e-15 max relative height delta vs host Math, 0 host transcendental calls).
  expect(forward.map(r => [r.name, r.digest.heightCrc, r.digest.fieldsCrc, r.digest.matterCrc, r.digest.combinedCrc])).toEqual([
    ['dry-cratered-l0', '9669ab72', '83cd5f9d', 'c017bf83', 'cb481656'],
    ['dry-cratered-l5', '78275b25', '371462fc', 'dd9b79d1', '13b82057'],
    ['small-body-l0', 'ee484f83', '20e52d41', '28148abd', '9053434c'],
    ['small-body-l3', 'f6857920', '150006b8', '7f052981', 'e1c03f21'],
    ['living-world-l0', '34164f3b', '7faf423e', '2ee53d23', '7a94f499'],
  ]);

  const single = runGroundProbe(DEFAULT_GROUND_PROBES[0]!);
  expect(single.digest).toEqual(forward[0]!.digest);

  const altered = forward.map((item, idx) => idx === 0
    ? { ...item, digest: { ...item.digest, heightCrc: '00000000', combinedCrc: 'ffffffff' } }
    : item);
  const diffs = compareProbeRuns(forward, altered);
  expect(diffs.map(d => d.field)).toEqual(['heightCrc', 'combinedCrc']);
  expect(compareProbeRuns(forward, forward.slice(1)).map(d => d.field)).toEqual(['missing']);
});

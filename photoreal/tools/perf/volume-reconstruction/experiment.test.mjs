import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { plan, shader, temporalPlan, temporalShader, expandedMarch } from './experiment.mjs';

test('allocate both generations, including the partial last row', () => {
  const native = plan(1512, 945, 'adapt');
  assert.equal(native.rays, 378 * 237);
  assert.equal(native.guides, 756 * 473);
  assert.equal(native.bytes, 16 + 64 * 1512 * 945 + 80 * (native.guides + native.rays));
  assert.ok(native.bytes <= 128 * 1024 * 1024);
  assert.deepEqual(native.guide12, [95, 60]);
  assert.deepEqual(native.main, [24, 119]);
  assert.deepEqual(native.resolve11, [189, 119]);
  assert.equal(plan(640, 430, 'thin').rays, 80 * 54);
  assert.equal(plan(640, 430, 'split').rays, 160 * 108);
  assert.equal(plan(1, 1, 'mono').bytes, 240);
  assert.throws(() => plan(0, 1, 'dense'));
  assert.throws(() => plan(1, 1, 'unknown'));
});

test('all trial sources expand against the same march and count in separate slots', () => {
  const file = fileURLToPath(new URL('./experiment.mjs', import.meta.url));
  for (const mode of ['mono', 'split', 'adapt', 'stride', 'thin', 'dense', 'anchor']) {
    const source = execFileSync(process.execPath, [file, mode], { encoding: 'utf8' });
    assert.doesNotMatch(source, /^\/\/\s*#import/m);
    for (const entry of ['guide12', 'main', 'resolve11']) {
      assert.equal(source.split('fn ' + entry + '(').length, 2);
    }
    assert.ok(source.includes('if(guiding){atomicAdd(&vt_stats.spans,1u);}else{atomicAdd(&vt_stats.samples,1u);}'));
    assert.ok(source.includes('const SIDE=' + (mode === 'thin' ? 8 : 4) + 'u;'));
    assert.ok(source.includes('const SPLIT=' + (mode !== 'mono') + ';'));
  }
  assert.throws(() => shader('', 'adapt'), /Expected one march fragment/);
});

test('recurrent plan covers partial tiles, knots and both history generations', () => {
  for (const rate of [32, 64]) {
    const p = temporalPlan(1512, 945, rate);
    assert.equal(p.guides, 756 * 473);
    assert.equal(p.rays, 189 * (rate === 32 ? 237 : 119));
    assert.deepEqual(p.main, [12, rate === 32 ? 119 : 60]);
    assert.deepEqual(p.guide12, [95, 60]);
    assert.deepEqual(p.resolve11, p.guide12);
    assert.deepEqual(p.kernel14, [189, 119]);
    assert.equal(p.bytes, 16 + 4 * (34 * p.guides + 16 * p.rays));
    assert.ok(p.bytes <= 40 * 1512 * 945);
    const source = expandedMarch();
    const kernel = 'put(dst,x0);put(dst+4u,f3);';
    const code = temporalShader(source, rate, kernel);
    assert.ok(code.includes(kernel));
    assert.ok(code.includes('const TILE=vec2u(8u,' + rate / 8 + 'u);'));
    assert.doesNotMatch(code, /front12|DUMP|const CLUSTER|\/\*NET\*\//);
    assert.throws(() => temporalShader(source, rate, ''));
  }
  assert.equal(temporalPlan(1, 1, 32).bytes, 216);
  assert.throws(() => temporalPlan(1, 1, 16));
});

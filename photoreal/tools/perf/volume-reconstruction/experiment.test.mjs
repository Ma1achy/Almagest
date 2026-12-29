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

import { readFileSync } from 'node:fs';
import { columnPlan, columnShader } from './experiment.mjs';
import { compactSources } from './sources.mjs';

test('compact spectra have a single owner before projection or culling', () => {
  const original = readFileSync(new URL('../../../src/shaders/photometric/tile-cull-count.wgsl', import.meta.url), 'utf8');
  const cull = compactSources(original);
  const route = cull.indexOf('if (!is_star_like && !compact)');
  assert.ok(route > cull.indexOf('dust_emit[2u * idx] = vec4f(0.0)'));
  assert.ok(cull.includes('archetype == VOLUME_CLUSTER ||'));
  assert.ok(cull.includes('ARCHETYPE_HII_NEBULA && splat_scores(sp).w >= 2.'));
  assert.ok(cull.indexOf('emitted += (1. - w_lod)') < route);
  assert.ok(cull.indexOf('let depth = shift-mu_v.z') > route);
  assert.match(cull, /point_flux = emitted \* tot_2d_scale/);
  assert.match(cull, /-sigma, sigma>0/);
  assert.throws(() => compactSources(cull));
  for (const stride of [1.5, 4]) {
    const code = columnShader(expandedMarch(), stride, 'put(dst,x0);put(dst+4u,f3);');
    assert.doesNotMatch(code, /m_hit\(|cluster_sed\[|dv_froxel\(xh, tm\)/);
    assert.match(code, /if \(kind != VT_PRIM_CLOUD\) \{ continue;/);
    assert.match(code, /m_screen\(hits.hit\[hi\].t/);
    assert.match(code, /write11\(g.xy,fetch12\(i\),fetch12\(i\+4u\),v\+vec4f\(0,/);
    assert.match(code, /workgroup_size\(16,2\)/);
  }
});

test('dense columns and reduced recurrent state fit within the native storage binding', () => {
  const p = columnPlan(1512, 945);
  assert.equal(p.guides, 1428840);
  assert.equal(p.rays, 22491);
  assert.deepEqual(p.guide12, [189, 119]);
  assert.deepEqual(p.main, [12, 60]);
  assert.equal(p.bytes, 16 + 4 * (26 * 756 * 473 + 12 * p.guides + 8 * p.rays));
  assert.ok(p.bytes < 80 * p.guides && p.bytes < 128 * 1024 * 1024);
  assert.equal(columnPlan(1, 1).bytes, 200);
});

test('unit source function recovers Beer integral independently of knot spacing', () => {
  for (const tau of [.00001, .5, 2, 12]) for (const k of [.4, 1, 1.6]) {
    const dx = tau / 28;
    const weights = Array.from({length: 28}, (_, i) => Math.exp(-k * dx * (i + .5)));
    const sum = weights.reduce((a, b) => a + b);
    const source = weights.reduce((a, w) => a + w * 7, 0) / sum;
    const analytic = -Math.expm1(-k * tau) / k;
    assert.ok(Math.abs(source * analytic - 7 * analytic) < 1e-12);
  }
});

test('compact Gaussian retains flux across subpixel phases and tile seams', () => {
  // CPU mirror of the existing pixel integral and the conservative tile bounds.
  function erf(x) {
    const t = 1 / (1 + .3275911 * Math.abs(x));
    const poly = ((((1.061405429*t - 1.453152027)*t + 1.421413741)*t - .284496736)*t + .254829592)*t;
    return Math.sign(x) * (1 - poly * Math.exp(-Math.min(x*x, 80)));
  }
  for (const sigma of [.01, .12, .5, 1, 5, 32]) {
    const reach = 5.5 * sigma;
    const k = Math.SQRT1_2 / sigma;
    for (const cx of [15.5, 15.95, 15.999, 16, 16.25, 16.5]) {
      const left = 16 * Math.floor((cx - reach) / 16);
      const right = 16 * Math.ceil((cx + reach) / 16);
      let total = 0;
      for (let i = left; i < right; i++) {
        if (Math.abs(i + .5 - cx) > reach + .5) continue;
        total += .5 * (erf((i + 1 - cx) * k) - erf((i - cx) * k));
      }
      assert.ok(Math.abs(total * total - 1) < 1e-6);
    }
  }
});

import { sparseSourceShader } from './experiment.mjs';

test('sparse source probe varies only the guarded and ordinary step multipliers', () => {
  const source = expandedMarch();
  const generate = trial => sparseSourceShader(source, trial, 'put(dst,x0);put(dst+4u,f3);');
  const control = generate('control');
  assert.match(control, /if \(kind != VT_PRIM_CLOUD\) \{ continue;/);
  assert.equal(generate('guarded').replace('select(1.,8.,smooth12', 'select(1.,3.,smooth12'), control);
  assert.equal(generate('aggressive').replace('select(4.,8.,smooth12', 'select(1.,3.,smooth12'), control);
  assert.throws(() => generate('unknown'));
});

test('parallel axes never select the lower face behind the ray', () => {
  const code = columnShader(expandedMarch(), 1.5, 'put(dst,x0);put(dst+4u,f3);');
  assert.ok(code.includes('select((far - o) * inv, vec3f(1e30), parallel)'));
  const face = (o, d) => Math.abs(d) < 1e-30 ? 1e30 : ((d > 0 ? 1 : 0) - o) / d;
  for (const z of [0, -0, 1e-31, -1e-31]) {
    assert.equal(Math.min(face(.25, 1), face(.5, -1), face(.5, z)), .5);
  }
});

import { foregroundShader } from './experiment.mjs';

test('sparse foreground and far guide partition the ray at one physical distance', () => {
  const source = expandedMarch();
  const generate = kpc => foregroundShader(source, kpc, 'put(dst,x0);put(dst+4u,f3);');
  for (const depth of [0, -1, NaN, Infinity]) assert.throws(() => generate(depth));
  for (const depth of [1.2, 3.6]) {
    const code = generate(depth);
    assert.ok(code.includes(`const FOREGROUND_KPC: f32 = ${depth};`));
    assert.ok(code.includes('start=max(start,foreground_distance()/len)'));
    assert.ok(code.includes('dir, foreground_end, shift * fp_rate'));
    assert.ok(code.includes('m_far=min(m_far,foreground_end)'));
    assert.ok(code.includes('append_guide(front,a,foreground_end)'));
    assert.doesNotMatch(code, /select\(1\.,3\.,smooth12/);
  }
});

test('transverse sampling uses turbulent support across the full column', async () => {
  const { transverseShader } = await import('./experiment.mjs');
  const s = transverseShader(expandedMarch(), 'put(dst,x0);put(dst+4u,f3);');
  assert.match(s, /vt_sample\(span,p,fp,VT_DUST \| VT_GAMER\)/);
  assert.match(s, /let next=mix\(start,end,f\*f\)/);
  assert.match(s, /site=min\(dims\(\)-1u,tile\*TILE\+delta\)/);
  assert.doesNotMatch(s, /foreground_distance|FOREGROUND_KPC/);
});

test('compact coverage compares each emitter before combining both directions', async () => {
  const { compactCoverage } = await import('./sources.mjs');
  const { crossingShader, crossingPlan } = await import('./experiment.mjs');
  const source = readFileSync(new URL('../../../src/shaders/photometric/tile-cull-count.wgsl', import.meta.url), 'utf8');
  const cull = compactCoverage(source);
  assert.ok(cull.indexOf('mark19(old19,cur19,8u)') < cull.indexOf('if (depth <= select'));
  assert.match(cull, /mark19\(cur19,old19,0u\)/);
  for (const focus of [true, false]) {
    const s = crossingShader(expandedMarch(), 'put(dst,x0);put(dst+4u,f3);', focus);
    assert.match(s, /entering\|vacated/);
    assert.match(s, /put\(hist\(g.xy,gen12\(\)\)\+4u,vec4f\(0\)\)/);
    assert.match(s, /j<=5u/);
  }
  assert.throws(() => crossingPlan(1, 1));
  for (const [w,h] of [[640,430],[1512,945]]) {
    const p = crossingPlan(w,h);
    assert.ok(p.bytes <= 128*1024*1024);
    assert.equal(p.maskBytes, 2*32*Math.ceil(w/8)*Math.ceil(h/8));
    for (let y=0;y<16;y++) for (let x=0;x<16;x++) {
      const word = 2*Math.floor(y/4) + Math.floor(y%4/2);
      const mask = 0x000f000f << (4*Math.floor(x/4));
      assert.equal(word, Math.floor((16*y+x)/32));
      assert.ok(mask & (1 << ((16*y+x)%32)));
    }
  }
});

test('visible compact crossings suppress faint wings and keep signed changes on edge tiles', async () => {
  const { visibleMask } = await import('./sources.mjs');
  const frame = () => ({ flux: new Float32Array(4 * 17 * 17), rgb: new Uint8Array(4 * 17 * 17).fill(110) });
  const old = frame(), now = frame();
  for (const f of [old, now]) for (let i = 3; i < f.flux.length; i += 4) f.flux[i] = 1;
  now.flux[0] = .01;
  now.flux[4 * (17 + 15)] = .1;
  old.flux[4 * (17 * 17 - 1) + 2] = .2;
  const mask = visibleMask(17, 17, old, now);
  assert.equal(mask[0], 0x80000000);
  assert.equal(mask[3 * 16 + 8], 1);
  assert.equal(mask.filter(Boolean).length, 2);
  assert.ok(!visibleMask(17, 17, null, now).some(Boolean));
  assert.ok(!visibleMask(17, 17, now, now).some(Boolean));
});

test('guide ratios retain physical knot weights and allocate both front generations', async () => {
  const { transmissionShader, transmissionPlan } = await import('./experiment.mjs');
  for (const split of [true, false]) {
    const s = transmissionShader(expandedMarch(), 'put(dst,x0);put(dst+4u,f3);', split);
    assert.ok(s.includes('let m=w*v.x'));
    assert.ok(s.includes('blur14+=w*sampleT'));
    assert.equal(s.includes('let cut=clamp(.375/len'), split);
    const abs = transmissionShader(expandedMarch(), 'put(dst,x0);put(dst+4u,f3);', split, 'absolute');
    assert.ok(abs.includes('blur14+=w*v'));
    const bounded = transmissionShader(expandedMarch(), 'put(dst,x0);put(dst+4u,f3);', split, 'bounded');
    assert.ok(bounded.includes('clamp(site.z-guide.x,-.35,.35)'));
    const p = transmissionPlan(1512, 945, split);
    assert.equal(p.bytes,16+(split ? 168 : 136)*756*473+64*p.rays);
    assert.ok(p.bytes < 128*1024*1024);
  }
});

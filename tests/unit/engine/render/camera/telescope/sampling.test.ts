import { it, expect } from 'vitest';
import { TELESCOPE_PRESETS } from '../../../../../../src/engine/render/camera/telescope/pass';
import { bandKernel } from '../../../../../../src/engine/render/camera/telescope/optics/psf';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { telescope } from './optics/image';
import { pixelResponse, scatterCross } from '../../../../../../src/engine/render/camera/telescope/optics/response';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../../src/engine/run/config/physical-cameras.gen';
import { readFileSync } from 'node:fs';

it('reuses only the angular pupil across fly zoom and preserves the sampled kernel exactly', () => {
  const { camera } = TELESCOPE_PRESETS.hst;
  const cache = new Map<string, Float32Array>();
  const at = (scale: number, cam = camera) => bandKernel(cam, .55, scale, 32, .55, false, .55, cache);
  at(.05);
  const first = [...cache.values()][0];
  const zoom = at(.067);
  expect(cache.size).toBe(1);
  expect([...cache.values()][0]).toBe(first);
  expect(zoom).toEqual(bandKernel(camera, .55, .067, 32));
  at(.067, { ...camera, apertureDiameterM: camera.apertureDiameterM * .9 });
  expect(cache.size).toBe(2);
});

it('spreads stellar fluctuations through the ideal PSF before readout', () => {
  const camera = {...TELESCOPE_PRESETS.hst.camera, presetId:'ideal_space' as const, virtualCamera:true, apertureDiameterM:1.609};
  const k = bandKernel(camera, .78, 1);
  expect(k.flux[4]).toBeGreaterThan(.97);
  expect(k.flux[1]).toBeGreaterThan(.004);
  const cfg = new Uint32Array(48);
  cfg.set([8,8]);
  cfg[11] = 8;
  new Float32Array(cfg.buffer).set([k.flux[1]!, k.flux[0]!],14);
  const scene = new Float32Array(256);
  const out = new Float32Array(256);
  for (let i=0; i<64; i++) scene[4*i] = 1;
  scene[4*27] = 2;
  const exec = new WgslExec(new WgslParser().parse(telescope));
  exec.dispatchWorkgroups('pinhole', [1,1,1], {0:[cfg, scene, out]});
  for (let y=0; y<3; y++) for (let x=0; x<3; x++) {
    expect(out[4*(18+8*y+x)]).toBeCloseTo(1+k.flux[3*y+x]!, 6);
  }
  expect(out.reduce((sum,v)=>sum+v,0)).toBeCloseTo(65,5);
});

it('keeps exact flux for stars past magnitude -1.6 and drops non-finite points', () => {
  const probe = `
    @compute @workgroup_size(1)
    fn probe(@builtin(global_invocation_id) id: vec3<u32>) {
      let star = points[id.x];
      for (var b=0u; b<3u; b++) { addFlux(DEPOSIT_WORDS*id.x, b, star.fluxNmgy[b]); }
    }`;
  const exec = new WgslExec(new WgslParser().parse(telescope + probe));
  const side = 4;
  const cfg = new Uint32Array(24);
  cfg.set([side, side], 0);
  cfg[11] = side;
  const stars = [
    [3.7e12, 6.1e9, 2.5],
    [NaN, Infinity, 1],
    [-5, 0, 4],
  ];
  const points = new Float32Array(8 * stars.length);
  stars.forEach((f, k) => points.set(f, 8 * k + 4));
  const scene = new Float32Array(4 * side * side);
  const deposits = new Uint32Array(9 * side * side);
  const bindings = { 0: cfg, 1: scene, 7: points, 9: deposits };
  exec.dispatchWorkgroups('probe', stars.length, { 0: bindings });
  exec.dispatchWorkgroups('probe', stars.length, { 0: bindings });
  exec.dispatchWorkgroups('mergeDeposits', [1, 1, 1], { 0: bindings });
  const at = (k: number, b: number) => scene[4 * k + b]!;
  for (let b = 0; b < 3; b++) expect(at(0, b) / (2 * Math.fround(stars[0]![b]!))).toBeCloseTo(1, 6);
  expect([at(1, 0), at(1, 1), at(1, 2)]).toEqual([0, 0, 2]);
  expect([at(2, 0), at(2, 1), at(2, 2)]).toEqual([0, 0, 8]);
  expect(scene.every(Number.isFinite)).toBe(true);
  expect(deposits.every((w) => w === 0)).toBe(true);
});

it('resolves MIRI IPC axes, cruciform break and radial scatter without wrapping', () => {
  const ipc = pixelResponse(PHYSICAL_CAMERA_PRESETS.jwst_miri.pixelResponse!, 5.6);
  expect(ipc.centre).toBeCloseTo(.834,12);
  expect(ipc.side).toBe(.033);
  expect(ipc.vertical).toBe(.024);
  const stamp = new Float64Array(41**2), amplitude = .004455;
  stamp[20*41] = 1;
  scatterCross(stamp,41,amplitude);
  expect(stamp[20*41+11]).toBeCloseTo(amplitude*.5*Math.exp(-11/25),12);
  expect(stamp[20*41+12]).toBeCloseTo(amplitude*Math.exp(-12/25),12);
  expect(stamp[32*41+5]).toBeCloseTo(amplitude*.005*Math.exp(-13/24),12);
  expect(stamp[20*41+40]).toBeCloseTo(0,12);
});

it.each([256, 512])('matches the radix-eight column butterfly to a direct DFT at N=%i', n => {
  const k = n/8 - 1;
  const roots = new Float32Array(n);
  for (let i=0; i<n/2; i++) {
    const angle = -2*Math.PI*i/n;
    roots.set([Math.cos(angle), Math.sin(angle)], 2*i);
  }
  const input = Float32Array.from({length: 16}, (_, i) => Math.sin(1.7*i));
  const result = new Float32Array(32);
  const shader = `
    const N = ${n}u;
    @group(0) @binding(0) var<storage,read> roots: array<vec2f>;
    @group(0) @binding(1) var<storage,read> signal: array<vec2f>;
    @group(0) @binding(2) var<storage,read_write> result: array<vec2f>;
    ${telescope.slice(telescope.indexOf('fn product('), telescope.indexOf('fn fft('))}
    ${telescope.slice(telescope.indexOf('alias Quad'), telescope.indexOf('fn beginColumn'))}
    @compute @workgroup_size(1) fn main(){
      var v: Octet;
      for (var i=0u; i<8u; i++) { v[i] = signal[i]; }
      let a = eight(v,${k}u,false);
      let b = eight(a,0u,true);
      for (var i=0u; i<8u; i++) { result[i] = a[i]; result[8u+i] = b[i]; }
    }`;
  new WgslExec(new WgslParser().parse(shader)).dispatchWorkgroups('main', 1, {0:[roots,input,result]});
  for (let j=0; j<8; j++) {
    let re=0, im=0;
    for (let i=0; i<8; i++) {
      const angle = -2*Math.PI*i*(k/n+j/8);
      const x=input[2*i]!, y=input[2*i+1]!;
      re += x*Math.cos(angle)-y*Math.sin(angle);
      im += x*Math.sin(angle)+y*Math.cos(angle);
    }
    expect(result[2*j]).toBeCloseTo(re, 5);
    expect(result[2*j+1]).toBeCloseTo(im, 5);
    const angle = -2*Math.PI*j*k/n;
    const x=input[2*j]!, y=input[2*j+1]!;
    expect(result[16+2*j]).toBeCloseTo(8*(x*Math.cos(angle)-y*Math.sin(angle)), 5);
    expect(result[17+2*j]).toBeCloseTo(8*(x*Math.sin(angle)+y*Math.cos(angle)), 5);
  }
});

it('lays a star at its true place, as wide and as round at every place within a pixel', () => {
  const text = readFileSync('src/engine/render/camera/telescope/pass.wgsl', 'utf8'), row = /let shares = array<vec2f,4>\((.*)\);/.exec(
    text)![1]!, share = new Function('f', `const g = 1 - f; return [${row}]`) as (f: number) => number[];
  for (let k = 0; k <= 20; k++) {
    const f = k / 20, w = share(f), sum = w.reduce((a, b) => a + b, 0), mean = w.reduce((a, b, i) => a + b * (i - 1), 0), wide = w.reduce((a, b, i) => a + b * (i - 1 - mean) ** 2, 0);
    expect(sum).toBeCloseTo(1, 12); expect(mean).toBeCloseTo(f, 12); expect(wide).toBeCloseTo(1 / 3, 12); expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
  }
});

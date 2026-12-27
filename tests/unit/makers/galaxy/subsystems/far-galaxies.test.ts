import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { viewKey } from '../../../../../src/app/views/key';
import { defaultCamera } from '../../../../../src/core/camera/state';
import { childFrame, universeFrame } from '../../../../../src/core/camera/frames';
import { inGalaxy, NEAR_M } from '../../../../../src/engine/debug-picture/view';
import { lightBits } from '../../../../../src/engine/level/growth';
import code from '../../../../../src/engine/debug-picture/pass.wgsl?raw';

const MPC_M = 3.0857e22;
/** What is left of marks of so much light so far away, for an eye that is `inside` a galaxy. */
function shares(inside: number, marks: readonly (readonly [lightSun: number, mpc: number])[]) {
  const views = new Float32Array(24), words = new Uint32Array(12 * marks.length), far = new Float32Array(4 * marks.length), out = new Float32Array(4 * marks.length);
  views[22] = inside;
  marks.forEach(([light, mpc], i) => { words[12 * i + 10] = light ? lightBits(light) | 1 : 1; far[4 * i] = mpc * MPC_M; });
  new WgslExec(new WgslParser().parse(code.replace('override nearM: f32;', 'const nearM = ' + NEAR_M + ';') + `
    @group(1) @binding(0) var<storage, read_write> result: array<vec4f>;
    @group(1) @binding(1) var<storage, read_write> far: array<vec4f>;
    @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) { result[id.x] = vec4f(farShare(marks[id.x], far[id.x].x)); }`))
    .dispatchWorkgroups('probe', marks.length, { 0: [views, new Float32Array(8), new Float32Array(words.buffer)], 1: [out, far] });
  return marks.map((_, i) => out[4 * i]!);
}

it('keeps every far galaxy at full strength for an eye between the galaxies', () => {
  expect(shares(0, [[2.6e10, .78], [1e9, 100], [0, 100]])).toEqual([1, 1, 1]);
});

it('leaves an eye inside a galaxy only the far galaxies it would see, and marks without a light alone', () => {
  const [andromeda, usual, plain] = shares(1, [[2.6e10, .78], [1e10, 100], [0, 100]]);
  expect(andromeda).toBe(1);
  expect(usual).toBeGreaterThan(0);
  expect(usual).toBeLessThan(.15);
  expect(plain).toBe(1);
  const half = shares(.5, [[1e10, 100]])[0]!;
  expect(half).toBeCloseTo((1 + usual!) / 2, 3);
});

it('comes on without a step as the eye enters a galaxy', () => {
  const scene = childFrame(universeFrame(), { id: 'g', kind: 'galaxy', unitPc: 1e4, radius: 40 }), frames = { scene, known: [scene] };
  const camera = Object.assign(defaultCamera(100, 100), { mode: 'fly', flyQuat: [0, 0, 0, 1] });
  const at = (x: number) => { Object.assign(camera, { flyPos: [x, 0, 0], place: undefined }); return inGalaxy(camera, frames); };
  expect(at(1)).toBe(1);
  expect(at(18.9)).toBe(0);
  let before = at(20);
  for (let x = 20; x > 0; x -= .1) { const now = at(x); expect(now).toBeGreaterThanOrEqual(before); expect(now - before).toBeLessThan(.02); before = now; }
});

it('gives near stars a colour far from that of every form of galaxy', () => {
  const key = viewKey({ id: 'bare' } as Parameters<typeof viewKey>[0]), rgb = (css: string) => css.match(/\d+/g)!.map(Number);
  const star = rgb(key.find(k => k.label.startsWith('Near star'))!.colour!);
  const galaxies = key.filter(k => k.label.startsWith('Far galaxy'));
  expect(galaxies.length).toBeGreaterThan(5);
  for (const { label, colour } of galaxies) expect(Math.hypot(...rgb(colour!).map((c, i) => c - star[i]!)), label).toBeGreaterThan(80);
});

import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { PC_PER_KM } from '../../../../../src/core/physics/frames/coordinates';
import { litBall, phaseShare } from '../../../../../src/core/physics/light/lambert-ball';
import { unit, type Vector3 } from '../../../../../src/core/math/vec';
import { ballsCode } from '../../../../../src/engine/render/balls/host.gpu';
import { ballsIn, ballWords } from '../../../../../src/engine/render/balls/rows';
import { rayStartWords } from '../../../../../src/engine/render/picture/grain/ray-start';

const SIDE = 64, FOCAL_PX = 20_000, WORDS = 20, R = 6e6, AWAY = 5e9, BODY = 77;
const exec = new WgslExec(new WgslParser().parse(ballsCode)), at: Vector3 = [0, 0, AWAY], towardEye: Vector3 = [0, 0, -1];
const sunAt = (angle: number): Vector3 => [Math.sin(angle), 0, -Math.cos(angle)];
const ray = (i: number) => unit([i % SIDE + .5 - SIDE / 2, Math.floor(i / SIDE) + .5 - SIDE / 2, FOCAL_PX]);
function meets(radiusM: number, i: number): number {
  const way = ray(i), along = way[2] * AWAY, off = AWAY ** 2 - along ** 2;
  return off > radiusM ** 2 ? 0 : along - Math.sqrt(radiusM ** 2 - off);
}
function drawn(angle: number, { ground, prior = () => 0, round = 0 }: { ground?: number; prior?: (i: number) => number; round?: number } = {}) {
  const light = litBall([0, 0, 0], [3e16, 2e16, 1e16], R, [{ toward: sunAt(angle), share: 1 }], towardEye), hits = new Float32Array(SIDE * SIDE * WORDS), words = new Uint32Array(hits.buffer);
  for (let i = 0; i < SIDE * SIDE; i++) { const awayM = prior(i); if (awayM > 0) { hits[WORDS * i] = awayM; hits[WORDS * i + 12] = 9; } }
  const ball = { address: 'a', at, radiusM: R, radiusPx: 24, ground, light, toward: light.suns.map(({ toward }) => toward) };
  exec.dispatchWorkgroups('ballsStand', [SIDE / 8, SIDE / 8, 1], { 0: { 0: { uniform: ballWords([ball], [SIDE, SIDE, FOCAL_PX], round, () => BODY) }, 2: hits, 8: { uniform: rayStartWords() } } });
  return { light, hits, words };
}

it('gives a ball the light of its point at every phase', () => {
  for (const angle of [0, .6, 1.2, 1.9, 2.5]) {
    const { light, hits } = drawn(angle);
    let wattsSr = 0;
    for (let i = 0; i < SIDE * SIDE; i++) wattsSr += hits[WORDS * i + 12]! * ray(i)[2] ** 3 / FOCAL_PX ** 2;
    const watts = 4 * Math.PI * wattsSr * AWAY ** 2;
    console.log('phase', angle, 'ball over point', (watts / light.watts[0]).toFixed(4));
    expect(Math.abs(watts / light.watts[0] - 1)).toBeLessThan(angle > 2 ? .05 : .02);
  }
  expect(phaseShare(0)).toBe(1);
  expect(phaseShare(Math.PI)).toBeCloseTo(0, 12);
  let all = 0;
  for (let k = 0; k < 1000; k++) { const a = (k + .5) / 1000 * Math.PI; all += litBall([0, 0, 0], [1, 1, 1], R, [{ toward: sunAt(a), share: 1 }], towardEye).watts[0] * Math.sin(a) / 2 * Math.PI / 1000; }
  expect(all).toBeCloseTo(1, 4);
});

it.each([['under the ball', .99], ['over the ball', 1.02]] as const)('shows in each pixel either the ground or the ball while ground comes that lies %s', (_, rise) => {
  const prior = (i: number) => meets(rise * R, i), both = Array.from({ length: SIDE * SIDE }, (_, i) => i).filter(i => prior(i) > 0 && meets(R, i) > 0);
  let was = -1;
  for (const ground of [0, .25, .5, .75, 1]) {
    const { hits, words } = drawn(.4, { ground, prior });
    const own = both.filter(i => hits[WORDS * i] === Math.fround(prior(i)));
    for (const i of both) { expect(hits[WORDS * i]).toBeGreaterThan(0); expect(words[WORDS * i + 3]).toBe(BODY); }
    expect(Math.abs(own.length / both.length - ground)).toBeLessThan(.06);
    expect(own.length).toBeGreaterThan(was);
    was = own.length;
  }
});

it('leaves alone what stands before a ball, and ground that came with its body', () => {
  const ship = drawn(.4, { ground: .3, prior: () => AWAY - 3 * R }), lying = drawn(.4, { prior: i => meets(1.01 * R, i) });
  for (let i = 0; i < SIDE * SIDE; i++) {
    expect(ship.hits[WORDS * i]).toBe(Math.fround(AWAY - 3 * R));
    if (meets(R, i) > 0) expect(lying.hits[WORDS * i]).toBe(Math.fround(meets(1.01 * R, i)));
  }
});

it('gives its clouds up to the air that draws them, as far as that air has come', () => {
  const frame = { unitPc: 1 }, floats = Object.assign(new Float32Array(20), { 8: 1, 13: 1, 18: -1 }), view = { rows: { stride: 20, floats }, eye: () => [0, 0, -AWAY * PC_PER_KM / 1000] } as never, light = litBall([0, 0, 0], [3e16, 2e16, 1e16], R, [{ toward: [0, 0, 1], share: 1 }], towardEye);
  const sent = (shown?: number) => ballsIn({ scene: { spaces: [{ frame, emitters: [{ address: 'a', positionM: [0, 0, 0], radiusM: R, light, bareShare: [.5, .4, .2] }] }, { frame, airColumns: shown === undefined ? [] : [{ address: 'a', shown }] }] }, camera: { mode: 'fly', height: SIDE, fovYDeg: .2 } } as never, view)[0]!.light.suns[0]!.sentWm2Sr;
  const whole = light.suns[0]!.sentWm2Sr;
  expect(sent()).toEqual(whole);
  for (const shown of [0, .5, 1]) sent(shown).forEach((x, c) => { expect(x / whole[c]!).toBeCloseTo(1 + shown * ([.5, .4, .2][c]! - 1), 12); });
});

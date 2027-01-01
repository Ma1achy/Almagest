import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { carryCode } from '../../../../../../src/engine/render/light/carried/pass.gpu';
import { CARRIED_FLOATS, carriedRows, carryWords, placeThen, sameView, type CarriedBody, type CarriedView } from '../../../../../../src/engine/render/light/carried/view';
import { able, drawNative } from '../../../../helpers/native';
import { validateWgsl } from '../../../../helpers/native/validate';

const WIDE = 96, HIGH = 64, RADIUS_M = 7e8, EMITTER = 9;
const GLOW: Vector3 = [2, 3, 4];

function bodyAt(yaw: number, pitch: number, distanceM: number, solidM = RADIUS_M): CarriedBody {
  const turn = ([x, y, z]: Vector3): Vector3 => {
    const a = Math.cos(yaw) * x + Math.sin(yaw) * z, b = Math.cos(yaw) * z - Math.sin(yaw) * x;
    return [a, Math.cos(pitch) * y + Math.sin(pitch) * b, Math.cos(pitch) * b - Math.sin(pitch) * y];
  };
  return { slot: 1, address: 'sun', way: turn([0, 0, 1]), distanceM, axes: [turn([1, 0, 0]), turn([0, 0, 1]), turn([0, 1, 0])], solidM, glowWm2Sr: GLOW };
}
const viewOf = (body: CarriedBody, focalPx = 400): CarriedView => ({ width: WIDE, height: HIGH, focalPx, bodies: [body] });

function drawn(view: CarriedView, side: (right: number) => number = () => 1): Float32Array {
  const out = new Float32Array(16 * WIDE * HIGH), slots = new Uint32Array(out.buffer), { way, distanceM, solidM, axes } = view.bodies[0]!;
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) {
    const ray = [(x + .5 - WIDE / 2) / view.focalPx, (y + .5 - HIGH / 2) / view.focalPx, 1], long = Math.hypot(...ray);
    const along = (ray[0]! * way[0] + ray[1]! * way[1] + ray[2]! * way[2]) / long;
    if (distanceM * Math.sqrt(Math.max(0, 1 - along * along)) >= solidM) continue;
    const at = 16 * (y * WIDE + x), right = ray.reduce((sum, one, k) => sum + one / long * axes[0]![k]!, 0);
    out.set([distanceM * along, 0, 0, 0, 10 * side(right), 10, 10, 0], at);
    slots[at + 3] = 1;
  }
  return out;
}

function carried(then: CarriedView, now: CarriedView, kept: Float32Array, { prior, aside = [0, 0] }: { readonly prior?: Float32Array; readonly aside?: readonly [number, number] } = {}) {
  const rows = carriedRows(then, now, () => EMITTER);
  const words = carryWords(then, now, rows.length / CARRIED_FLOATS, { width: WIDE, height: HIGH, rowStart: 0, joins: !!prior, aside });
  return drawNative(carryCode('whole'), [prior ?? new Float32Array(20 * WIDE * HIGH), words, rows, kept], [WIDE, HIGH], 3, 0);
}

function shape(hits: Float32Array, stride: number, light: number) {
  let count = 0, x = 0, y = 0, most = 0;
  for (let i = 0; i < WIDE * HIGH; i++) if (hits[stride * i]! > 0) { count++; x += i % WIDE; y += Math.floor(i / WIDE); most = Math.max(most, hits[stride * i + light]!); }
  return { count, x: x / count, y: y / count, most };
}

it('is a program that the chip takes, for the whole laying and for a look', () => {
  validateWgsl('carry-whole', carryCode('whole'));
  validateWgsl('carry-look', carryCode('look'));
});

it('takes the rounding of a frame for the same view, and an eye that moved for another', () => {
  const body = bodyAt(0, 0, 4e15), view = viewOf(body, 540);
  expect(sameView(view, { ...view, bodies: [{ ...body, way: [1e-9, 0, 1], distanceM: 4.00000001e15 }] })).toBe(true);
  for (const other of [{ ...view, width: 960 }, { ...view, bodies: [{ ...body, way: [1e-3, 0, 1] as Vector3 }] }, { ...view, bodies: [{ ...body, distanceM: 3.99e15 }] }, { ...view, bodies: [{ ...body, address: 'other' }] }])
    expect(sameView(view, other)).toBe(false);
});

it.runIf(able)('gives a kept picture back as it is to an eye that stands', () => {
  const view = viewOf(bodyAt(.01, .02, 2e10)), kept = drawn(view), got = carried(view, view, kept), words = new Uint32Array(got.buffer);
  for (let i = 0; i < WIDE * HIGH; i++) {
    expect(got[20 * i]).toBe(kept[16 * i]);
    expect([...got.subarray(20 * i + 8, 20 * i + 11)]).toEqual([...kept.subarray(16 * i + 4, 16 * i + 7)]);
    expect(words[20 * i + 3]).toBe(kept[16 * i]! > 0 ? EMITTER : 0);
  }
});

it.runIf(able)('carries a body to where it stands now, as large as it is now, while the eye turns, comes nearer and looks closer', () => {
  const then = viewOf(bodyAt(0, 0, 2e10)), kept = drawn(then);
  for (const now of [viewOf(bodyAt(.05, .03, 2e10)), viewOf(bodyAt(.02, 0, 1.3e10)), viewOf(bodyAt(-.01, .01, 2e10), 700), viewOf(bodyAt(0, 0, 3e10))]) {
    const got = shape(carried(then, now, kept), 20, 8), real = shape(drawn(now), 16, 4);
    expect(Math.hypot(got.x - real.x, got.y - real.y)).toBeLessThan(.6);
    expect(Math.abs(Math.sqrt(got.count / real.count) - 1)).toBeLessThan(.05);
    expect(got.most).toBe(10);
  }
});

it.runIf(able)('turns the picture with an eye that rolls', () => {
  const upright = bodyAt(0, 0, 2e10), rolled = { ...upright, axes: upright.axes.map(([x, y, z]) => [-y, x, z] as Vector3) }, then = viewOf(upright);
  const got = carried(then, viewOf(rolled), drawn(then, right => right > 0 ? 1 : .1)), red = (x: number, y: number) => got[20 * (y * WIDE + x) + 8]!;
  expect(red(WIDE / 2, HIGH / 2 + 8)).toBeCloseTo(10, 4);
  expect(red(WIDE / 2, HIGH / 2 - 8)).toBeCloseTo(1, 4);
});

it.runIf(able)('fills what stood outside the last picture with the even disc of the star', () => {
  const then = viewOf(bodyAt(.13, 0, 2e10)), now = viewOf(bodyAt(0, 0, 2e10)), got = carried(then, now, drawn(then)), real = drawn(now);
  for (let i = 0; i < WIDE * HIGH; i++) if (real[16 * i]! > 0 && Math.hypot(i % WIDE - WIDE / 2, Math.floor(i / WIDE) - HIGH / 2) < 13) expect([10, 2]).toContain(got[20 * i + 8]);
  expect(shape(got, 20, 8).count / shape(real, 16, 4).count).toBeCloseTo(1, 1);
});

it.runIf(able)('joins the hits that are there: what is nearer hides, and thin gas lets through what is behind it', () => {
  const view = viewOf(bodyAt(0, 0, 2e10)), kept = drawn(view), mid = HIGH / 2 * WIDE + WIDE / 2;
  const prior = (distanceM: number, through: number) => { const made = new Float32Array(20 * WIDE * HIGH); made.set([distanceM, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0, through, through, through, 0], 20 * mid); return made; };
  const light = (hits: Float32Array) => hits[20 * mid + 8]! + hits[20 * mid + 12]!;
  expect(light(carried(view, view, kept, { prior: prior(5, 0) }))).toBe(1);
  expect(light(carried(view, view, kept, { prior: prior(5, .5) }))).toBe(6);
  expect(light(carried(view, view, kept, { prior: prior(1e12, 0) }))).toBe(10);
});

it.runIf(able)('looks through another place of the pixel when it is asked to', () => {
  const view = viewOf(bodyAt(0, 0, 2e10)), moved = viewOf(bodyAt(.5 / 400, 0, 2e10)), kept = drawn(view);
  const left = shape(carried(view, moved, kept, { aside: [-.49, 0] }), 20, 8), right = shape(carried(view, moved, kept, { aside: [.49, 0] }), 20, 8);
  expect(left.x - right.x).toBeCloseTo(1, 1);
});

it('finds the place of a way in the picture before', () => {
  const then = viewOf(bodyAt(0, 0, 2e10)), now = viewOf(bodyAt(.05, .03, 2e10)), place = placeThen(then, now, 'sun')!(now.bodies[0]!.way)!;
  expect(place[0]).toBeCloseTo(WIDE / 2, 6);
  expect(place[1]).toBeCloseTo(HIGH / 2, 6);
  expect(placeThen(then, now, 'other')).toBeUndefined();
});

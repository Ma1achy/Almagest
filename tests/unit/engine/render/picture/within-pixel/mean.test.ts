import { expect, it } from 'vitest';
import { LOOKS, Looks } from '../../../../../../src/engine/render/picture/within-pixel/looks';
import { lookAside, placeInPixel } from '../../../../../../src/engine/render/picture/within-pixel/places';
import { able } from '../../../../helpers/native';
import { Looked, type Seen } from './looked';

const SIDE = 24, FINE = 40;
const half = (degrees: number, light = 1, right = 0): Seen => {
  const x0 = Math.cos(degrees * Math.PI / 180), y0 = Math.sin(degrees * Math.PI / 180);
  return (x, y) => (x + right - 12.3) * x0 + (y - 11.8) * y0 > 0 ? { depthM: 50, light } : undefined;
};
const cover = (seen: Seen, x: number, y: number) => {
  let sum = 0;
  for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) sum += Number(!!seen(x + (i + .5) / FINE, y + (j + .5) / FINE));
  return sum / FINE ** 2;
};
const worst = (picture: Float32Array, seen: Seen, value: (share: number) => number) => {
  let most = 0;
  for (let y = 2; y < SIDE - 2; y++) for (let x = 2; x < SIDE - 2; x++) most = Math.max(most, Math.abs(picture[y * SIDE + x]! - value(cover(seen, x, y))));
  return most;
};
const rest = (looked: Looked, seen: Seen, looks: number) => {
  let picture = looked.first(seen, placeInPixel(5));
  for (let i = 1; i < looks; i++) picture = looked.again(seen, placeInPixel(5 + i));
  return picture;
};

it.runIf(able).each([0, 11, 45, 63, 90, 137, 200, 301])('gives an edge at %d degrees the mean of its cover, sooner coarsely and later finely', degrees => {
  const seen = half(degrees), clear = () => ({ light: 0, through: 1 });
  expect(worst(rest(new Looked(SIDE, SIDE, clear), seen, 1), seen, share => share)).toBeGreaterThan(.15);
  expect(worst(rest(new Looked(SIDE, SIDE, clear), seen, 8), seen, share => share)).toBeLessThan(.26);
  expect(worst(rest(new Looked(SIDE, SIDE, clear), seen, LOOKS), seen, share => share)).toBeLessThan(.08);
}, 240000);

it.runIf(able)('puts before each look the light of the air on the way to what it fell on', () => {
  const seen = half(63, 2), air = (solid: boolean) => solid ? { light: .1, through: .5 } : { light: .7, through: .2 };
  expect(worst(rest(new Looked(SIDE, SIDE, air), seen, LOOKS), seen, share => share * 1.1 + (1 - share) * .7)).toBeLessThan(.03);
}, 240000);

it.runIf(able)('keeps a star in its own pixel with all its light, before the sky and beside an edge', () => {
  const looked = new Looked(SIDE, SIDE, () => ({ light: 1e-3, through: 1 }), 0, { x: 5, y: 9, wm2: 1e-4 }), picture = rest(looked, half(0), LOOKS), at = 9 * SIDE + 5;
  const alone = looked.resolved(false)[12 * at]!;
  expect(alone).toBeGreaterThan(50);
  expect(picture[at]! / alone).toBeCloseTo(1, 3);
  for (const beside of [at - 1, at + 1, at - SIDE, at + SIDE]) expect(picture[beside]).toBeCloseTo(1e-3, 5);
}, 240000);

it.runIf(able)('does not let one glint outshine an edge, and keeps all the light of a pixel that is nothing but glint', () => {
  const glint = half(30, 1e4), white = 1, picture = rest(new Looked(SIDE, SIDE, () => ({ light: 0, through: 1 }), white), glint, LOOKS);
  for (let y = 2; y < SIDE - 2; y++) for (let x = 2; x < SIDE - 2; x++) {
    const share = cover(glint, x, y), seen = picture[y * SIDE + x]!;
    if (share === 1) expect(seen / 1e4).toBeCloseTo(1, 4);
    else {
      expect(Math.min(1, seen)).toBeGreaterThan(Math.min(1, share) - .05);
      if (share < .4) expect(seen).toBeLessThan(2 * share + .1);
    }
  }
});

it.runIf(able)('keeps an edge smooth while the eye turns, and leaves nothing of it behind', () => {
  const looked = new Looked(SIDE, SIDE, () => ({ light: 0, through: 1 })), turn = .37;
  let picture = looked.first(half(20), placeInPixel(0)), plain = 0, held = 0;
  for (let i = 1; i < 24; i++) {
    const seen = half(20, 1, i * turn);
    picture = looked.first(seen, placeInPixel(i), turn);
    if (i < 12) continue;
    held = Math.max(held, worst(picture, seen, share => share));
    plain = Math.max(plain, worst(new Looked(SIDE, SIDE, () => ({ light: 0, through: 1 })).first(seen, placeInPixel(i)), seen, share => share));
    for (let y = 2; y < SIDE - 2; y++) for (let x = 2; x < SIDE - 2; x++) if ([-2, 2].every(d => cover(seen, x + d, y) === cover(seen, x, y)) && cover(seen, x, y) % 1 === 0) expect(picture[y * SIDE + x]).toBeCloseTo(cover(seen, x, y), 3);
  }
  expect(held).toBeLessThan(.6 * plain);
}, 240000);

it.runIf(able)('keeps the edges of a ground smooth whose pages come one after another before a standing eye, though the rays at its edges are asked for again', () => {
  const seen = half(20), edge = (x: number, y: number) => { const share = cover(seen, x, y); return share > 0 && share < 1; };
  const looked = new Looked(SIDE, SIDE, () => ({ light: 0, through: 1 }), 0, undefined, edge);
  let picture = looked.first(seen, placeInPixel(0));
  const single = worst(picture, seen, share => share);
  for (let page = 1; page < 24; page++) picture = looked.first(seen, placeInPixel(page), 0);
  expect(single).toBeGreaterThan(.5);
  expect(worst(picture, seen, share => share)).toBeLessThan(.3);
}, 240000);

it.runIf(able).each([4, 8])('keeps the edge of a far ball smooth while its pages come and the one pixel in %d by as many that has its ray moves on', stride => {
  const wide = 32, ball: Seen = (x, y) => Math.hypot(x + 498, y - 200) < 546.3 ? { depthM: 50, light: 1 } : undefined;
  let turn = 0;
  const looked = new Looked(wide, wide, () => ({ light: 0, through: 1 }), 0, undefined, (x, y) => (x + 3 * turn) % stride !== 1 || (y + Math.floor(turn / stride)) % stride !== 1);
  let picture = looked.first(ball, placeInPixel(0));
  const smooth = () => Array.from({ length: wide - 4 }, (_, y) => Number(picture.subarray((y + 2) * wide, (y + 3) * wide).some(light => light > .1 && light < .9))).reduce((a, b) => a + b, 0) / (wide - 4);
  expect(smooth()).toBe(0);
  // source: OURS, so many pages as it takes until every pixel has had its ray once
  for (let page = 1; page < stride * stride; page++) { turn = page; picture = looked.first(ball, placeInPixel(page), 0); }
  expect(smooth()).toBeGreaterThan(.6);
}, 240000);

it.runIf(able).each([0, .37])('lets no light that was laid between the rays into the pictures after it, while the eye turns by %d pixels a picture', turn => {
  const seen = (i: number) => half(20, 1, i * turn);
  let laid = true;
  const looked = new Looked(SIDE, SIDE, () => ({ light: laid ? .8 : 0, through: 1 }), 0, undefined, () => laid), plain = new Looked(SIDE, SIDE, () => ({ light: 0, through: 1 }));
  for (let i = 0; i < 6; i++) looked.first(seen(i), placeInPixel(i), turn);
  laid = false;
  const after = looked.first(seen(6), placeInPixel(6), turn), alone = plain.first(seen(6), placeInPixel(6), turn);
  expect(Math.max(...after.map((light, k) => Math.abs(light - alone[k]!)))).toBeLessThan(1e-4);
}, 240000);

it.runIf(able)('takes the air before a near ground without a ray from the far one beside it, on whichever side that stands', () => {
  const near = .1 * (1 - .5 ** (50 / 80)) / .5 + .5 ** (50 / 80), unmet = .1 + .5, middle = SIDE / 2;
  for (const side of [-1, 1]) {
    const seen: Seen = x => (x - middle) * side > 0 ? { depthM: 50, light: 1 } : { depthM: 80, light: 3 }, at = side > 0 ? middle : middle - 1;
    let ray = false;
    const looked = new Looked(SIDE, SIDE, () => ({ light: .1, through: .5 }), 0, undefined, x => !ray && (x === at || x === at + side));
    looked.first(seen, [0, 0]);
    ray = true;
    const picture = looked.first(seen, [0, 0], 0);
    for (let y = 2; y < SIDE - 2; y++) expect(picture[y * SIDE + at], `${side}`).toBeCloseTo((near + unmet) / 2, 2);
  }
}, 240000);

it('looks through eight places at once, and at the others where they hold back no rays', () => {
  const looks = new Looks(), under = { round: 0, settled: false };
  expect(looks.asks(under)).toBe(false);
  looks.begin();
  while (looks.asks(under)) looks.took(0);
  expect(looks.count).toBe(8);
  expect(looks.owes({ round: 1, settled: false })).toBe(true);
  expect(looks.asks({ round: 1, settled: false })).toBe(false);
  looks.took(1);
  expect(looks.owes({ round: 1, settled: false })).toBe(false);
  let frames = 0;
  for (; looks.owes({ round: 65, settled: true }); frames++) { looks.frame(); if (looks.asks({ round: 65, settled: true })) looks.took(65); }
  expect(frames).toBe(4 * (LOOKS - 9));
  expect(looks.count).toBe(LOOKS);
});

it('does not lay a ground eight times over for each of its pages that comes before a standing eye', () => {
  const looks = new Looks(), light = { round: 9, settled: true };
  let laid = 0;
  for (let page = 0; page < 10; page++) {
    looks.begin(true);
    for (let frame = 0; frame < 8; frame++) { looks.frame(); if (looks.asks(light)) { looks.took(9); laid++; } }
  }
  expect(laid).toBe(20);
});

it('brings what stands at a place of the pixel to its middle, for every distance', () => {
  const focalPx = 500, row = new Float32Array(24);
  row.set([1, 0, 0, focalPx], 8); row.set([0, 1, 0], 12); row.set([0, 0, 1], 16);
  const aside = lookAside({ floats: row, count: 1, stride: 24 }, [.25, -.4]);
  for (const point of [[3, 2, -10], [-400, 90, -7000]] as const) {
    const on = (rows: Float32Array, axis: number) => focalPx * (rows[axis]! * point[0] + rows[axis + 1]! * point[1] + rows[axis + 2]! * point[2]) / -point[2];
    expect(on(aside, 8) - on(row, 8)).toBeCloseTo(-.25, 3);
    expect(on(aside, 12) - on(row, 12)).toBeCloseTo(.4, 3);
  }
});

it.runIf(able)('keeps the sea and its light through every further look, in the hits and in the mean', () => {
  const seen: Seen = () => ({ depthM: 50, light: 1, water: 166 }), sea = () => ({ light: .7, through: .02 }), looked = new Looked(SIDE, SIDE, sea);
  let picture = looked.first(seen, placeInPixel(5));
  for (let i = 1; i < LOOKS; i++) {
    picture = looked.again(seen, placeInPixel(5 + i));
    expect(looked.waterAt(12, 12), `look ${i}`).toBe(166);
    expect(picture[12 * SIDE + 12]!, `look ${i}`).toBeCloseTo(.72, 3);
  }
}, 240000);

it.runIf(able).each([[.05, .6], [.6, .05]])('draws no grid round the pixels that have a ray where the light before a solid goes from %d to %d after its looks began', (from, to) => {
  const seen: Seen = x => x < 12 ? { depthM: 50, light: .01 } : undefined;
  let air = from;
  const looked = new Looked(SIDE, SIDE, () => ({ light: air, through: .5 }), 0, undefined, (x, y) => x % 8 !== 4 || y % 8 !== 4);
  looked.first(seen, placeInPixel(5));
  air = to;
  for (let i = 1; i < 4; i++) {
    const picture = looked.again(seen, placeInPixel(5 + i));
    for (let y = 2; y < SIDE - 2; y++) for (let x = 2; x < SIDE - 2; x++) if (x < 10 || x > 13) expect(picture[y * SIDE + x], `look ${i} at ${x}, ${y}`).toBeCloseTo(to + (x < 12 ? .005 : 0), 3);
  }
}, 240000);

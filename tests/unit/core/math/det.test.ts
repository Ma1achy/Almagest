import { expect, it } from 'vitest';
import * as det from '../../../../src/core/math/det';

it('agrees across the binary64 exponents, inverse function intervals, quadrants and poles', () => {
  const worst = new Map<string, number>();
  const sample = (name: string, got: number, reference: number) => {
    const error = Math.abs(got - reference) / (Math.abs(reference) < 1e-4 ? 1 : Math.abs(reference));
    worst.set(name, Math.max(worst.get(name) ?? 0, error));
  };
  for (let i = 0; i <= 32768; i++) {
    const x = i / 16384 - 1, y = (i * 997 % 32769) / 16384 - 1;
    const positive = Math.exp(700 * x), angle = x * positive;
    sample('asin', det.asin(x), Math.asin(x));
    sample('acos', det.acos(x), Math.acos(x));
    for (const a of [2.5 * x, angle]) sample('atan', det.atan(a), Math.atan(a));
    sample('atan2', det.atan2(y, x), Math.atan2(y, x));
    for (const a of [x * 1e6, angle, x * Math.PI, (2 * i + 1) * Math.PI / 2]) {
      sample('tan', det.tan(a), Math.tan(a));
    }
    sample('log2', det.log2(positive), Math.log2(positive));
    sample('log2', det.log2(1 + x * 0.75), Math.log2(1 + x * 0.75));
    sample('log', det.log(positive), Math.log(positive));
    sample('exp', det.exp(700 * x), positive);
    sample('expm1', det.expm1(x), Math.expm1(x));
    sample('log1p', det.log1p(x * 0.999999), Math.log1p(x * 0.999999));
    sample('pow10', det.pow10(300 * x), 10 ** (300 * x));
    sample('cbrt', det.cbrt(angle), Math.cbrt(angle));
    sample('hypot', det.hypot(x, y, angle), Math.hypot(x, y, angle));
    const coordinates = [x, y, angle, 0.54, -0.19];
    sample('hypot with five terms', det.hypot(...coordinates), Math.hypot(...coordinates));
    sample('acosh', det.acosh(2 + x), Math.acosh(2 + x));
    sample('acosh', det.acosh(1 + positive), Math.acosh(1 + positive));
    const fraction = x * (1 - Number.EPSILON / 2);
    sample('atanh', det.atanh(fraction), Math.atanh(fraction));
    const { s, c } = det.turn(x / 8);
    sample('turn sine', s, Math.sin(x * Math.PI / 4));
    sample('turn cosine', c, Math.cos(x * Math.PI / 4));
  }
  for (const [name, error] of worst) expect(error, name).toBeLessThanOrEqual(3.5e-16);
});

it('keeps the endpoints, subnormals, axes and signs of zero', () => {
  const ends = [-Infinity, -1, -0, 0, 1, Infinity, NaN];
  for (const x of ends) {
    for (const y of ends) expect(det.atan2(y, x)).toBe(Math.atan2(y, x));
    for (const name of ['asin', 'acos', 'atan', 'log2', 'log1p', 'expm1', 'tan', 'sin', 'cbrt', 'sinh', 'asinh'] as const) {
      if (Number.isFinite(x) && x !== 0 && !['asin', 'acos', 'atan', 'log2', 'cbrt'].includes(name)) continue;
      expect(det[name](x), name).toBe(Math[name](x));
    }
  }
  for (let k = -1074; k <= 1023; k++) {
    expect(det.two(k)).toBe(2 ** k);
    expect(det.log2(det.two(k))).toBe(k);
  }
  expect(det.two(-1075)).toBe(0);
  expect(det.two(1024)).toBe(Infinity);
  expect(det.exp(-745)).toBe(Number.MIN_VALUE);
  expect(det.exp(709.5)).toBe(Math.exp(709.5));
  expect(det.hypot(3e300, 4e300)).toBe(5e300);
  expect(det.hypot(Infinity, NaN)).toBe(Infinity);
  expect(det.hypot()).toBe(0);
  expect(det.hypot(-0, 0, 0, -0)).toBe(0);
  expect(det.hypot(0, 0, 0, Number.MIN_VALUE)).toBe(Number.MIN_VALUE);
  expect(det.hypot(1, 2, 2, NaN, -Infinity)).toBe(Infinity);
  expect(det.hypot(1, 2, 2, NaN)).toBeNaN();
  for (const x of [...ends, -2, 2]) {
    if (x !== 2) expect(det.acosh(x)).toBe(Math.acosh(x));
    expect(det.atanh(x)).toBe(Math.atanh(x));
  }
  expect(det.atanh(Number.MIN_VALUE)).toBe(Number.MIN_VALUE);
  expect(det.turn(0.25)).toEqual({ s: 1, c: -0 });
  expect(det.turn(-0.25)).toEqual({ s: -1, c: 0 });
  expect(det.turn(Number.MAX_VALUE)).toEqual({ s: 0, c: 1 });
});

it('keeps all eight octants when the number of whole turns exceeds binary64 precision', () => {
  for (const radians of [1e28, 1e35, 1e38, 1e30, 1e29, 1e27, 1e22, 1e21]) {
    for (const x of [radians, -radians]) {
      for (const name of ['sin', 'cos', 'tan'] as const) {
        const reference = Math[name](x);
        expect(Math.abs(det[name](x) - reference), name).toBeLessThanOrEqual(3e-16 * Math.abs(reference));
      }
    }
  }
});

it('keeps the saved binary64 words on every machine', () => {
  const bits = new DataView(new ArrayBuffer(8));
  const check = (value: number, word: string) => {
    bits.setFloat64(0, value);
    expect(bits.getBigUint64(0).toString(16).padStart(16, '0')).toBe(word);
  };
  check(det.exp(-700), '00d14f2b0fb9307f');
  check(det.exp(0.33), '3ff64167cbd87bf5');
  check(det.exp(709.7), '7fed75ae7a50ee14');
  check(det.log(5e-324), 'c0874385446d71c3');
  check(det.log(0.816), 'bfca07134d4c4526');
  check(det.log(1e+190), '407b57dbd2a12a4c');
  check(det.expm1(-0.375), 'bfd40373d42ce2e3');
  check(det.expm1(1e-20), '3bc79ca10c924223');
  check(det.log1p(-0.98), 'c00f4bd2b7ac1bad');
  check(det.log1p(0.4), '3fd588c2d9133490');
  for (const x of [1 / 0.001, 0.1, 30, 1 / 60]) expect(det.pow(x, 1)).toBe(x);
  check(det.pow10(-0.4), '3fd97a967f7524b2');
  check(det.pow10(2.03), '405ac9b93acdb438');
  check(det.pow10(245.5), '72e72812795f9192');
  check(det.cbrt(-6.789), 'bffe4bd5b6779cf1');
  check(det.cbrt(1.7976931348623157e+308), '554428a2f98d728b');
  check(det.asin(-0.99), 'bff6de3c6f33d51d');
  check(det.asin(0.32), '3fd4d8c07dd17d7d');
  check(det.asin(0.5000000000000001), '3fe0c152382d7367');
  check(det.asin(0.9999999999999999), '3ff921fb50442d18');
  check(det.acos(-0.678), '400286d454a32fc7');
  check(det.acos(0.426), '3ff21777baeb9ead');
  check(det.acos(0.9), '3fdcdd9f8f922e98');
  check(det.acos(0.9999999999999999), '3e50000000000000');
  check(det.atan(-123), 'bff900ae8244749e');
  check(det.atan(-0.37), 'bfd6ae291cbfa274');
  check(det.atan(0.71), '3fe3c1ca002dc877');
  check(det.atan(2.47), '3ff2fa4d35be1618');
  check(det.atan2(0.45, -1.35), '40068f095fdf593c');
  check(det.atan2(2, 0.5), '3ff5368c951e9cfd');
  check(det.atan2(-1, -9), 'c0083f5b13741c77');
  check(det.tan(-0.16), 'bfc4a815090d4add');
  check(det.tan(0.88), '3ff35ac8c3f910bf');
  check(det.tan(1.5707963267948966), '434d02967c31cdb5');
  check(det.tan(1e+40), 'bfeb2339b1756c72');
  check(det.tan(1.7976931348623157e+308), 'bf74530cfe729484');
  check(det.log2(1e-293), 'c08e6a9975d83811');
  check(det.log2(0.893), 'bfc4e5f69374fcff');
  check(det.log2(3.75), '3ffe829fb693044b');
  check(det.sin(-1e+220), '3fb1c692d366f791');
  check(det.sin(1.241), '3fee4684f61b1db6');
  check(det.cos(0.9), '3fe3e43a9692e21d');
  check(det.cos(5484.31), '3fe39ecd99af367d');
  check(det.hypot(0.25, 0.71, 1.13), '3ff5b95dd4ff9983');
  check(det.hypot(0.25, 0.71, 1.13, -1.67), '400137e9a2d51e20');
  check(det.acosh(1 + Number.EPSILON), '3e56a09e667f3bcd');
  check(det.acosh(2.5), '3ff9119c13a31bb0');
  check(det.acosh(Number.MAX_VALUE), '408633ce8fb9f87d');
  check(det.atanh(-0.375), 'bfd93b0aee21c2c8');
  check(det.atanh(0.75), '3fef2272ae325a57');
  check(det.atanh(1 - Number.EPSILON / 2), '4032b708872320e2');
  check(det.turn(0.0375).s, '3fcde189a594fbcb');
  check(det.turn(0.0375).c, '3fef1da785f71bce');
  check(det.turn(0.309).s, '3fedd386cc31bd45');
  check(det.turn(0.309).c, 'bfd72f8505091d97');
  check(det.turn(0.78).s, 'bfef6ee5ac2509fe');
  check(det.turn(0.78).c, '3fc7fc1c65037a7f');
});

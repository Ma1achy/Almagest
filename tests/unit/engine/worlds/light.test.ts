import { describe, expect, it } from 'vitest';
import { discShare, lightAt, STRIPS, KM_PER_AU, type SkyDisc, type SkyCut, type SourceSeen, type V3 } from '../../../../src/core/light/sunlight';

const OPEN: SkyCut = { x: 0, y: 1, at: -9 };
const U: V3 = [0.6, 0.6, 0.6];
/** The share by adding up a fine grid of points. */
function counted(covers: SkyDisc[], cut: SkyCut, u: number, n = 700) {
  let seen = 0, whole = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (2 * i + 1) / n - 1, y = (2 * j + 1) / n - 1, r2 = x * x + y * y;
    if (r2 >= 1) continue;
    const I = 1 - u * (1 - Math.sqrt(1 - r2));
    whole += I;
    if (x * cut.x + y * cut.y >= cut.at && covers.every(c => (x - c.x) ** 2 + (y - c.y) ** 2 >= c.r * c.r)) seen += I;
  }
  return seen / whole;
}
let state = 1;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const worst = (cases: number, make: () => [SkyDisc[], SkyCut]) => {
  let w = 0;
  for (let i = 0; i < cases; i++) {
    const [covers, cut] = make();
    w = Math.max(w, Math.abs(discShare(covers, cut, U, STRIPS).share[0] - counted(covers, cut, 0.6, 300)));
  }
  return w;
};
const disc = (r: number): SkyDisc => {
  const d = random() * (1 + r), a = random() * 2 * Math.PI;
  return { x: d * Math.cos(a), y: d * Math.sin(a), r };
};
const star = (at: V3, over: Partial<SourceSeen> = {}): SourceSeen =>
  ({ at, radiusKm: 700000, flux: [3, 2, 1], limb: [0.5, 0.6, 0.7], strips: STRIPS, ...over });
const R = 6371, MOON = 1737.4;

describe('the share of a disc by strips', () => {
  it('meets a counted disc', () => {
    expect(discShare([], OPEN, U, STRIPS).share[0]).toBeCloseTo(1, 12);
    expect(worst(150, () => [[disc(0.8 + 0.4 * random())], OPEN])).toBeLessThan(0.03);
    expect(worst(100, () => [[disc(2)], OPEN])).toBeLessThan(0.03);
    expect(worst(100, () => [[disc(0.3)], OPEN])).toBeLessThan(0.03);
    expect(worst(100, () => [[], { x: 0.6, y: 0.8, at: 2 * random() - 1 }])).toBeLessThan(0.01);
    expect(worst(150, () => [[disc(1), disc(0.6)], OPEN])).toBeLessThan(0.06);
    expect(worst(150, () => [[disc(1)], { x: 0, y: 1, at: 2 * random() - 1 }])).toBeLessThan(0.06);
  });
  it('takes an overlap away once', () => {
    const c: SkyDisc = { x: 0.7, y: 0.1, r: 0.8 };
    expect(discShare([c, { ...c }], OPEN, U, STRIPS)).toEqual(discShare([c], OPEN, U, STRIPS));
  });
  it('is nothing behind a cover as large, and points to the part still seen', () => {
    expect(discShare([{ x: 0, y: 0, r: 1.0001 }], OPEN, U, STRIPS).share).toEqual([0, 0, 0]);
    const s = discShare([{ x: 0.8, y: 0.6, r: 1 }], OPEN, U, STRIPS);
    expect(s.mid[0] * 0.8 + s.mid[1] * 0.6).toBeLessThan(-0.2);
    expect(Math.abs(s.mid[0] * 0.6 - s.mid[1] * 0.8)).toBeLessThan(1e-9);
  });
});

describe('light at a point', () => {
  const sun = star([0, 0, KM_PER_AU]), noon: V3 = [0, 0, 1];
  const moonAt = (km: number, side = 0) => ({ at: [side, 0, km] as V3, radiusKm: MOON });
  it('falls with the square of the distance and is flux at 1 AU there', () => {
    expect(lightAt(noon, 0, sun, []).light).toEqual([3, 2, 1]);
    expect(lightAt(noon, 0, star([0, 0, 2 * KM_PER_AU]), []).light[0]).toBeCloseTo(0.75, 12);
  });
  it('is exactly nothing on the night side', () => {
    for (let i = 0; i < 200; i++) {
      const z = -0.0047 - 0.995 * random(), a = random() * 7, q = Math.sqrt(1 - z * z);
      expect(lightAt([q * Math.cos(a), q * Math.sin(a), z], R, sun, []).light).toEqual([0, 0, 0]);
    }
  });
  it('fades through twilight with the disc and without a step', () => {
    let last = 0;
    for (let e = -0.006; e < 0.006; e += 0.00005) {
      const s = lightAt([Math.cos(e), 0, Math.sin(e)], R, sun, []).share[1];
      expect(s).toBeGreaterThanOrEqual(last - 1e-9);
      expect(s - last).toBeLessThan(0.03);
      last = s;
    }
    expect(last).toBe(1);
  });
  it('makes a total eclipse near, a ring far and a transit farther', () => {
    const share = (km: number) => lightAt(noon, R, sun, [moonAt(km)]).share[1];
    expect(share(356500)).toBe(0);
    const ring = share(406700);
    expect(ring).toBeGreaterThan(0.02);
    expect(ring).toBeLessThan(0.15);
    // A moon ten times as far takes the area of its disc, brighter at the centre than the mean.
    const small = 1 - share(4067000), area = (MOON / (4067000 - R) / (700000 / (KM_PER_AU - R))) ** 2;
    expect(small / area).toBeGreaterThan(1.1);
    expect(small / area).toBeLessThan(1.35);
  });
  it('has no jump at first and last contact', () => {
    for (const km of [356500, 406700, 1500000]) {
      let last = 1, jump = 0;
      const reach = 2.4 * 700000 / KM_PER_AU * km;
      for (let x = -reach; x <= reach; x += reach / 600) {
        const s = lightAt(noon, R, sun, [moonAt(km, x)]).share[1];
        jump = Math.max(jump, Math.abs(s - last));
        last = s;
      }
      expect(last).toBeCloseTo(1, 12);
      expect(jump).toBeLessThan(0.03);
    }
  });
  it('is the disc behind a companion star too', () => {
    const near = { at: [0, 0, KM_PER_AU / 2] as V3, radiusKm: 350000 };
    expect(lightAt(noon, R, sun, [near]).share[1]).toBeLessThan(0.02);
    // A star behind the source hides nothing.
    expect(lightAt(noon, R, sun, [{ at: [0, 0, 2 * KM_PER_AU], radiusKm: 2e6 }]).share[1]).toBeCloseTo(1, 12);
  });
});

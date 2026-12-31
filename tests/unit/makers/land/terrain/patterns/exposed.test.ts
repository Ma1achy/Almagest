import { expect, it } from 'vitest';
import { MIXTURES, isMixture } from '../../../../../../src/core/physics/matter/substances/tables/mixtures';
import { blend, mixed } from '../../../../../../src/makers/land/terrain/patterns/light';
import { Exposed } from '../../../../../../src/makers/land/terrain/patterns/exposed';
import { landKind } from '../../../../../../src/makers/land/terrain/patterns/place';
import { STORE } from '../../../../../../src/core/math/geometry/cube';
import { coverOf, heightsOf, packCoverShares, pageRelief, raisedM, windowRelief, soilsPresent, RELIEF_WORDS } from '../../../../../../src/engine/render/ground/relief';

const names = ['white sinter', 'orange mat', 'brown mat', 'pale soil'] as const;

it('finds the listed substance itself, and shares a colour between two that make it', () => {
  const exposed = new Exposed(names);
  names.forEach((name, i) => expect(exposed.shares(mixed(name))[i]).toBe(1));
  const rust = exposed.shares(blend({ matRust: 1 }));
  expect(rust[1]).toBeGreaterThan(0.1);
  expect(rust[2]).toBeGreaterThan(0.5);
  expect(rust[1]! + rust[2]!).toBeCloseTo(1, 9);
});

it('names the substances that the old picture of a hot spring painted, at the colours it painted them', () => {
  const place = landKind('kind-spring-air'), { soils } = place;
  expect(soils!.names.every(isMixture)).toBe(true);
  const ends = soils!.names.map(name => mixed(name as keyof typeof MIXTURES));
  const out = { sent: new Float64Array(3), rough: 0, soil: false };
  let off = 0, all = 0;
  const found = new Set<string>();
  for (let x = -110; x <= 110; x += 5.3) for (let y = -60; y <= 160; y += 5.3) {
    const heightM = soils!.exposed!(x, y, 0.1);
    const shares = [...soils!.sample() as Float64Array];
    expect(heightM).toBeCloseTo(place.bed!(x, y, 0.1), 9);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    shares.forEach((share, i) => { if (share > 0.5) found.add(soils!.names[i]!); });
    if (place.waterShare!(x, y, 0.1) > 0) continue;
    place.paint(x, y, heightM, 0, 0.1, out);
    const sent = [0, 1, 2].map(c => shares.reduce((sum, share, i) => sum + share * ends[i]![c]!, 0));
    for (let c = 0; c < 3; c++) { off += Math.abs(sent[c]! - out.sent[c]!); all += out.sent[c]!; }
  }
  console.log({ off: off / all, found: [...found] });
  expect(found).toContain('white sinter');
  expect(found).toContain('meadow grass');
  expect([...found].filter(name => name.endsWith('mat')).length).toBeGreaterThan(1);
  expect(off / all).toBeLessThan(0.35);
});

it('packs eight shares into one word that always holds the whole', () => {
  const relief = new Float32Array(RELIEF_WORDS);
  expect(packCoverShares([0, 0, 0])).toBe(0);
  const word = packCoverShares([0.31, 0.02, 0, 0.4, 0, 0, 0.27, 0]);
  coverOf(relief)[7] = word;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += word >>> 4 * i & 15;
  expect(sum).toBe(15);
  expect(soilsPresent(relief)).toBe(0b1001001);
});

it('shows a quarter of a page through the detail of the whole until its own arrives', () => {
  const height = new Float32Array(2 * STORE * STORE);
  const at = (x: number, y: number) => 3 * Math.sin(x / 9) + 2 * Math.cos(y / 7);
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) height[2 * (y * STORE + x)] = at(x - 1, y - 1);
  const whole = pageRelief({ height }, 4, 1);
  coverOf(whole).forEach((_, k, words) => { words[k] = k % STORE > STORE / 2 ? 7 : 3; });
  const corners = Array.from({ length: 25 }, (_, n) => at(32 + 8 * (n % 5), 8 * Math.floor(n / 5)) - 2);
  const quarter = windowRelief(whole, 1, { i: 5, j: 2 }, 4, 0.5, corners), heights = heightsOf(quarter);
  let off = 0;
  for (let y = 0; y <= 64; y++) for (let x = 0; x <= 64; x++) off = Math.max(off, Math.abs(heights[(y + 1) * STORE + x + 1]! - at(32 + x / 2, y / 2)));
  expect(off).toBeLessThan(0.02);
  expect(raisedM(quarter), 'corners 2 m lower lift the heights by 2 m').toBeCloseTo(2, 4);
  expect(coverOf(quarter)[40 * STORE + 40]).toBe(7);
});

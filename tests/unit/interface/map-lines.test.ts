import { expect, it } from 'vitest';
import type { Engine } from '../../../src/ui/engine';
import { mapColours } from '../../../src/ui/map-colours';
import { drawOrbits } from '../../../src/ui/map-lines';
import { Dots, EDGE, WHITE } from '../../../src/ui/screen';
import type { V3 } from '../../../src/ui/travel';
import { makeSystem } from '../../../src/universe/systems/make';
import { systemMap } from '../../../src/session/system-map';

const record = makeSystem({seed: 10, mass: 1, age: 4.6, metals: 0});
const map = systemMap(record, 0n);
const moon = map.orbits.find(o => o.kind === 'moon')!;

function projected(offset: number) {
  const d = new Dots(160, 64);
  const view = {
    f: 1, eye: [0, 0, 0], relative: (q: V3) => q,
    screen: ([x, y, z]: V3) => [x + 80, y + 32, z],
  };
  const e = { record, systemMap: () => map, projection: () => view, drawnCamera: () => ({width: 160, height: 64}) } as Engine;
  const points: V3[] = [];
  for (let i = 0; i <= 64; i++) {
    const x = Math.min(128, i * 5, (64 - i) * 5);
    const y = i <= 26 || i === 64 ? -12 : i < 32 ? -12 + 4 * (i - 26) : 12;
    points.push([offset + x - 79.5, y + .5, 1]);
  }
  drawOrbits(d, e, [{...moon, points, at: u => {
    const i = Math.floor(u * 64), a = points[i]!, b = points[i + 1]!;
    return a.map((n, j) => n + (b[j]! - n) * (u * 64 - i)) as V3;
  }}]);
  return {d, colour: mapColours(e).get(moon.id)!};
}

it('keeps a moon’s dots four pixels apart from its own position even as the start goes off screen', () => {
  for (const offset of [12, 1, -3, -19, -34]) {
    const {d, colour} = projected(offset);
    for (let x = Math.max(1, offset + 1); x < offset + 125; x++) {
      const pixel = d.data[20 * d.w + x]!;
      expect(pixel, String(x)).toBe((x - offset) % 4 === 0 ? colour : 0);
    }
  }
});

it('fills the past half continuously in the same hue with decreasing opacity back along the trail', () => {
  const {d, colour} = projected(0);
  let alpha = 255;
  for (let x = 6; x < 125; x++) {
    const pixel = d.data[44 * d.w + x]!;
    expect(pixel & 0xffffff).toBe(colour & 0xffffff);
    expect(pixel >>> 24).toBeLessThanOrEqual(alpha);
    alpha = pixel >>> 24;
  }
  expect(alpha).toBeLessThan(150);
  expect(d.data[44 * d.w + 6]).toBe(colour);
});

it('preserves the glyph edge where an orbit or planet passes under the words without covering the gaps', () => {
  const d = new Dots(40, 16);
  d.edgeText = true;
  d.rect(0, 0, d.w, d.h, WHITE);
  d.text('M   M', 3, 4);
  expect(d.data.includes(EDGE)).toBe(true);
  expect(d.data[5 * d.w + 13]).toBe(WHITE);
});

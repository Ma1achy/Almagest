import { expect, it } from 'vitest';
import { unit, type Vector3 } from '../../../../../../src/core/math/vec';
import { direction, nodeAt, texelM } from '../../../../../../src/core/math/geometry/cube';
import { laidSystem } from '../../../../../../src/universe/systems/laid';
import { surfaceOf } from '../../../../../../src/session/deep-field/dated-surface';
import { watersWorldOf } from '../../../../../../src/kinds/land/planet/living/sea/waters-of';
import { basinsOf } from '../../../../../../src/makers/land/planet-sites/living/basins';
import { basinAt, netOf, nodesOf } from '../../../../../../src/makers/land/planet-sites/living/net';
import { RIVER_STRIDE } from '../../../../../../src/makers/land/waters/rivers/inland';
import { makeSystem } from '../../../../../../src/universe/systems/make';
import { globeOf, livingSheet } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';

it('lets a basin reach across an unlabelled corner without averaging neighbouring lake levels', () => {
  const at = new Uint16Array(nodesOf(2)), nodes = { at, drains: new Uint8Array(at.length) };
  at[4] = 7;
  expect(basinAt(nodes, 2, direction(0, 0.8, 0.8))).toBe(7);
  expect(basinAt(nodes, 2, direction(0, 1, 1))).toBe(0);
  at[8] = 3;
  expect(basinAt(nodes, 2, direction(0, 0.8, 0.8))).toBe(3);
  expect(basinAt(nodes, 2, direction(0, 0.2, 0.2))).toBe(7);
  nodes.drains[5] = 1;
  expect(basinAt(nodes, 2, direction(0, 0.6, 0))).toBe(0);
  expect(basinAt(nodes, 2, direction(0, 0.4, 0))).toBe(7);
});

it('keeps one water level over the deep notch in the basin and reports the submerged bed to the water maker', () => {
  const sol = laidSystem('sol');
  const { land, radiusM } = surfaceOf(sol, sol.bodies.find(body => body.name === 'Earth')!, 0n);
  const planet = land!.planet!, globe = globeOf(planet, radiusM), earth = { planet, radiusM, globe };
  const level = 6, x = 2912, y = 2058;
  const sheet = livingSheet(earth, 0, level, x, y, 1, 2);
  expect(sheet.water[0]).toBeGreaterThan(0.5);
  expect(sheet.water[1]).toBeGreaterThan(0.5);
  expect(sheet.h[0]).toBe(sheet.h[1]);
  const waters = watersWorldOf(earth), d = direction(0, nodeAt(level, x), nodeAt(level, y + 1));
  expect(waters.closedBasinAt!(d)!.levelM).toBe(sheet.h[1]);
  expect(waters.bedHeightM(d, texelM(radiusM, level))).toBeLessThan(sheet.h[1]!);
});

it('keeps the ocean connection from the crust even when the drainage grid misses a strait', () => {
  const side = 4, net = netOf(side), heights = new Float32Array(nodesOf(side)).fill(10);
  heights[6] = heights[7] = heights[18] = -10;
  const shut = new Uint8Array(heights.length);
  expect(basinsOf(heights, { shut, h: heights }, side, undefined, net).low).toEqual([]);
  // the low place beside the strait that no corner of the crust tells of is sea as well
  const highCrust = heights.map((x, i) => i === 7 ? 10 : x);
  expect(basinsOf(heights, { shut, h: highCrust }, side, undefined, net).low).toEqual([]);
  shut[18] = 1;
  expect(basinsOf(heights, { shut, h: heights }, side, undefined, net).low).toEqual([[18]]);
});

// source: living/basins.ts, a river out of a lake is told no lower than this, so that no lake is known by it
const LEAST_RIVER_M = 0.5;
// source: OURS, the first seas of the seeds from one on, as tests/unit/session/waters/faces.test.ts takes them, and the Earth
const seas = () => {
  const sol = laidSystem('sol'), others = Array.from({ length: 40 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8 }));
  return [{ system: sol, body: sol.bodies.find(body => body.name === 'Earth')! }, ...others.flatMap(system => system.bodies.filter(body => body.make === 'sea' && body.air > 0).map(body => ({ system, body })))];
};

it('leaves every river mouth at the sea to the sea, and lets a river meet a lake at its level', () => {
  let worlds = 0;
  for (const { system, body } of seas()) {
    if (worlds === 3) break;
    const { land, radiusM } = surfaceOf(system, body, 0n), planet = land!.planet!, globe = globeOf(planet, radiusM), { rivers } = globe, { closedBasinAt } = watersWorldOf({ planet, radiusM, globe });
    if (!rivers.length) continue;
    worlds++;
    const levels = new Set(globe.basins!.level.filter(level => level > LEAST_RIVER_M).map(Math.fround));
    let mouths = 0, meets = 0;
    for (let o = 0; o < rivers.length; o += RIVER_STRIDE) {
      const ends = [0, 3].map(at => unit([0, 1, 2].map(k => rivers[o + at + k]!) as unknown as Vector3));
      if (rivers[o + 7] === 0 && rivers[o + 6]! > 10) { mouths++; expect.soft(closedBasinAt!(ends[1]!)?.levelM ?? -1, `${body.name}, the mouth of reach ${o / RIVER_STRIDE}`).toBeLessThanOrEqual(0); }
      ends.forEach((end, k) => { const levelM = rivers[o + 6 + k]!; if (levels.has(levelM)) { meets++; expect.soft(Math.fround(closedBasinAt!(end)?.levelM ?? -1), `${body.name}, end ${k} of reach ${o / RIVER_STRIDE}`).toBe(levelM); } });
    }
    console.log(body.name, 'mouths', mouths, 'ends at a lake', meets, 'lakes', levels.size);
    expect(mouths).toBeGreaterThan(0);
  }
  expect(worlds).toBe(3);
}, 120_000);

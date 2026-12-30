import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { drawnScene } from '../../../../../../../src/engine/render/drawn/placement/anchors';
import { findScenario } from '../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { defaultParams } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { buildGalaxyScene } from '../../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { vtPlace } from '../../../../../../../src/makers/cosmos/galaxy/scene/placement';

it('places hand-drawn anchors from galaxy laws and things without blob buffers', () => {
  for (const params of [
    defaultParams({ seed: 11 }),
    findScenario('barred').params,
    findScenario('elliptical').params,
    findScenario('star_bright').params,
  ]) {
    const scene = drawnScene(params, 4000, 256, 160);
    const { anchors } = scene;
    expect(anchors.n).toBeGreaterThan(1000);
    for (let i = 0; i < anchors.n; i++) {
      expect(Number.isFinite(anchors.x[i]!)).toBe(true);
      expect(Number.isFinite(anchors.y[i]!)).toBe(true);
      expect(Number.isFinite(anchors.z[i]!)).toBe(true);
    }
    const again = drawnScene(params, 4000, 256, 160);
    expect(again.anchors.x).toEqual(anchors.x);
  }
});

it('maps both merger galaxies into their own places from the dynamical tide laws', () => {
  const params = structuredClone(findScenario('antennae_merger').params);
  const { anchors } = drawnScene(params, 6000, 256, 160);
  const places = buildGalaxyScene(params).galaxies.map(g => vtPlace(g.map));
  expect(places).toHaveLength(2);
  for (const place of places) {
    let near = 0;
    for (let i = 0; i < anchors.n; i++) {
      const d = Math.hypot(
        anchors.x[i]! - place.centre[0],
        anchors.y[i]! - place.centre[1],
        anchors.z[i]! - place.centre[2],
      );
      if (d < 1.2 * place.scale) near++;
    }
    expect(near).toBeGreaterThan(200);
  }
});

it('keeps hand-drawn anchor placement and workers off the old splat generator', () => {
  for (const file of [
    'src/engine/render/drawn/placement/anchors.ts',
    'src/engine/render/drawn/page/anchors.worker.ts',
    'src/engine/render/drawn/page/export.worker.ts',
  ]) {
    const text = readFileSync(file, 'utf8');
    expect(text, file).not.toMatch(/makeGalaxyPopulation|\bg\.foreground\b/);
  }
});

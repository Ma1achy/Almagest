import { describe, expect, it } from 'vitest';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { traceReference } from '../../../../../src/engine/render/picture/reference';
import { WebSea } from '../../../../../src/engine/render/web/sea';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { addWebGasToLightScene, addWebToLightScene, type WebCameraBasis, type WebGasFilament, type WebGasHalo } from '../../../../../src/engine/render/web/light';
import { valueOf } from '../../../names/value';
import { runGpuPicture } from '../picture/wgsl-run';

function makeScene(width = 16, height = 12, bands = visibleBands): LightScene {
  const ch = valueOf(channelsOf(bands));
  return new LightScene({ width, height, focalPx: width }, bands, ch);
}

describe('cosmic web light-scene adapter', () => {
  it('conserves total luminosity across open and closed octree LOD levels and deduplicates open galaxies', () => {
    const sky = openCatalogue({ seed: 1 });
    const rows = sky.tileRows({ level: 10, cell: [0, 0, 0] });
    expect(rows.count).toBeGreaterThan(24);
    const tree = new WebTree([0, 0, 0]);
    tree.addTile({ level: 10, cell: [0, 0, 0] }, rows);
    tree.ensureBuilt();
    const root = tree.roots.reduce((best, cur) => (cur.moments.count > best.moments.count ? cur : best), tree.roots[0]!);
    expect(root.moments.count).toBeGreaterThan(24);
    const basis: WebCameraBasis = {
      eyeMpc: [root.midX, root.midY, root.midZ - 80],
      right: [1, 0, 0],
      down: [0, -1, 0],
      back: [0, 0, -1],
    };

    const sceneDirect = makeScene();
    const invDirect = valueOf(addWebToLightScene(sceneDirect, {
      tree,
      chosen: [tree.cellOf(root, true)],
      basis,
    }));

    const sceneClosed = makeScene();
    const invClosed = valueOf(addWebToLightScene(sceneClosed, {
      tree,
      chosen: [tree.cellOf(root, false)],
      basis,
    }));

    expect(root.closedMarks).toBeUndefined();
    expect(root.openMarks).toBeUndefined();
    expect(invDirect.pointCount).toBe(root.moments.count);
    expect(invClosed.pointCount).toBeLessThan(invDirect.pointCount);
    expect(invClosed.totalLightSun / invDirect.totalLightSun).toBeCloseTo(1, 5);
    expect(invClosed.totalIrradianceWm2[1] / invDirect.totalIrradianceWm2[1]).toBeGreaterThan(0.5);
    expect(invClosed.totalIrradianceWm2[1] / invDirect.totalIrradianceWm2[1]).toBeLessThan(2.0);

    const firstRow = tree.addressOf(tree.galaxiesOf(tree.cellOf(root, true))[0]!)!;
    const firstKey = `${firstRow[0]}/${firstRow[1]}/${firstRow[2]}/${firstRow[3]}/${[...firstRow.subarray(4)].filter(v => v >= 0).join('/')}`;
    const sceneDedup = makeScene();
    const invDedup = valueOf(addWebToLightScene(sceneDedup, {
      tree,
      chosen: [tree.cellOf(root, true)],
      basis,
      openGalaxies: new Set([firstKey]),
    }));
    expect(invDedup.skippedOpenCount).toBe(1);
    expect(invDedup.pointCount).toBe(invDirect.pointCount - 1);
    expect(sceneDedup.points.some(pt => pt.address === firstKey)).toBe(false);
  });

  it('emits coarse WebSea stands only for uncovered octants and hands cool filament and hot cluster gas volumes to compose.wgsl', () => {
    const sea = new WebSea(1, 1, [0, 0, 0]);
    sea.put({ level: 7, cell: [0, 0, 0] });
    const basis: WebCameraBasis = {
      eyeMpc: [128, 128, -200],
      right: [1, 0, 0],
      down: [0, -1, 0],
      back: [0, 0, -1],
    };
    const tree = new WebTree([0, 0, 0]);

    const sceneAll = makeScene();
    const invAll = valueOf(addWebToLightScene(sceneAll, { tree, chosen: [], sea, basis }));
    expect(invAll.seaCount).toBeGreaterThan(0);
    expect(invAll.totalIrradianceWm2[1]).toBeGreaterThan(0);

    sea.put({ level: 8, cell: [0, 0, 0] });
    const sceneCovered = makeScene();
    const invCovered = valueOf(addWebToLightScene(sceneCovered, { tree, chosen: [], sea, basis }));
    expect(invCovered.seaCount).toBeGreaterThan(0);
    expect(invCovered.seaCount).not.toBe(invAll.seaCount);

    const xrayBands: Bands = {
      channels: [[[0.001, 1]], [[0.0005, 1]], [[0.0002, 1]]],
      z: 0,
    };
    const gasScene = makeScene(16, 12, xrayBands);
    const cluster: WebGasHalo = {
      address: '6/0/0/0/0',
      centreMpc: [128, 128, -170],
      r200Mpc: 2.2,
      massSolar: 8e14,
      temperatureMk: 80,
    };
    const filament: WebGasFilament = {
      address: '6/0/0/0/fil-0',
      centreMpc: [130, 128, -168],
      radiusMpc: 3.5,
      overdensity: 12,
      temperatureK: 2e5,
    };
    const added = valueOf(addWebGasToLightScene(gasScene, [cluster], basis, [filament]));
    expect(added).toBe(3);
    expect(gasScene.volumes).toHaveLength(3);
    expect(gasScene.volumes[0]!.emissionWm3Sr[0]).toBeGreaterThan(gasScene.volumes[1]!.emissionWm3Sr[0]);
    expect(gasScene.volumes[0]!.extinctionPerM[0]).toBeGreaterThan(0);

    const cpu = traceReference(gasScene);
    const gpu = runGpuPicture(gasScene);
    expect(gpu.litPixels).toBeGreaterThan(0);
    let maxRelErr = 0;
    for (let i = 0; i < cpu.radianceWm2Sr.length; i++) {
      const a = cpu.radianceWm2Sr[i]!;
      const b = gpu.radianceWm2Sr[i]!;
      const scale = Math.max(Math.abs(a), Math.abs(b), 1e-30);
      maxRelErr = Math.max(maxRelErr, Math.abs(a - b) / scale);
    }
    expect(maxRelErr).toBeLessThan(1e-3);
  });
});

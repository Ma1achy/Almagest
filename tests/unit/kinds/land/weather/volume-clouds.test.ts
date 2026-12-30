import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { add, scale, unit } from '../../../../../src/core/math/vec';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { volumeTiles, type VolumeSpace } from '../../../../../src/engine/render/volume/march';
import { cloudBoxBounds, packCloudVolume } from '../../../../../src/engine/render/volume/clouds/records';
import { cloudSweepCode, cloudVolumeCode } from '../../../../../src/engine/render/volume/clouds/volume';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { localEastNorth } from '../../../../../src/makers/land/weather/math';
import { openPuffGrower } from '../../../../../src/kinds/land/weather/columns/puffs';
import plug from '../../../../../src/kinds/land/weather/plug';
import { dirAsked } from '../../../../../src/search/place-asked';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const address = '10/263/248/270/0>0/0/0/0/24222>C5';
const frame = childFrame(universeFrame(), { id: address, kind: 'body', unitPc: PC_PER_KM / 1000 });

it('exports deterministic cloud puffs from WASM and serves a cloud volume record on the clouds face', async () => {
  const grower = valueOf(await openPuffGrower());
  const words = new Float32Array([
    1.0, 3.0, 0.85, 0.35, 6, 1, 2, 0.5, 4.0, 8.0, 0.2, 6371,
  ]);
  const a = grower(words, 12345, [0, 0, 1], 10, 0.05, 1.5, 400);
  const b = grower(words, 12345, [0, 0, 1], 10, 0.05, 1.5, 400);
  const c = grower(words, 54321, [0, 0, 1], 10, 0.05, 1.5, 400);
  expect(a.clusters.length).toBeGreaterThan(0);
  expect(a.puffs.length).toBeGreaterThan(0);
  expect(a).toEqual(b);
  expect(a.puffs[0]!.eastM).not.toBe(c.puffs[0]!.eastM);

  const take = facesFor(plugs, { seed: 11, how: NONE })(plug);
  const asked = { address, moment: steps(67590) };
  const clouds = valueOf(await atPlace(take, 'clouds', asked));
  const dir = [...valueOf(dirAsked(['-30', '9.966']))] as [number, number, number];
  const up = unit(dir);
  const { east, north } = localEastNorth(up);
  const col = valueOf(clouds.column({ direction: up, cellM: 120 }));
  const box = cloudBoxBounds(east, north, up, col.surfaceM, 0, 0, 6000, 6000, 0, 6000);
  const eyeM = add(scale(up, col.surfaceM + 4000), north, -10000);
  const vol = valueOf(clouds.volume!({
    leastM: box.leastM,
    mostM: add(box.leastM, box.sizeM),
    radiusM: col.surfaceM,
  }, eyeM, visibleBands, 120));
  expect(vol).toBeDefined();
  expect(vol!.extras?.length).toBe(5);
  expect(vol!.lightGrid).toBeDefined();

  const spaceBox = cloudBoxBounds(east, north, up, col.surfaceM, 0, 0, 2000, 2000, 40000, 50000);
  const highEmpty = valueOf(clouds.volume!({
    leastM: spaceBox.leastM,
    mostM: add(spaceBox.leastM, spaceBox.sizeM),
    radiusM: col.surfaceM,
  }, eyeM, visibleBands, 120));
  expect(highEmpty).toBeUndefined();
});

it('sweeps and marches procedural puffs in WGSL with sunlit tops and shaded undersides', () => {
  const surfaceM = 6_371_000;
  const up: [number, number, number] = [0, 0, 1];
  const east: [number, number, number] = [1, 0, 0];
  const north: [number, number, number] = [0, 1, 0];
  const bounds = cloudBoxBounds(east, north, up, surfaceM, 0, 0, 3000, 3000, 500, 4000);
  const vol = packCloudVolume({
    east, north, up, surfaceM,
    leastM: bounds.leastM,
    sizeM: bounds.sizeM,
    freezeM: 4200,
    glaciationM: 7500,
    minStepM: 35,
    maxSteps: 160,
    clusters: [{
      centerEastM: 0, centerNorthM: 0, centerHeightM: 2000,
      boundRadiusM: 1800, puffFirst: 0, puffCount: 2, carveScaleM: 42, flags: 0,
    }],
    puffs: [
      { eastM: 0, northM: 0, heightM: 1800, radiusM: 850, squash: 0.85, dry: 0, baseM: 1100, extScale: 1 },
      { eastM: 180, northM: -90, heightM: 2450, radiusM: 620, squash: 0.9, dry: 0.05, baseM: 1100, extScale: 1 },
    ],
    sheets: [],
    lamps: [{ direction: unit([0.2, 0.1, 0.97]), angularRadiusRad: 0.0046, fluxNmgy: [3.3, 3.2, 3.0], kind: 0 }],
    lightGrid: {
      originM: [0, 0, 0],
      axisX: east, axisY: north, axisZ: up,
      sizeM: [6000, 6000, 3600],
      nx: 6, ny: 6, nz: 6,
      surfaceM, baseM: 500,
      skyNmgy: [0.25, 0.45, 0.88],
      groundNmgy: [0.12, 0.14, 0.16],
      localReachM: 420,
    },
  });

  const trace = (eyeM: [number, number, number], ray: [number, number, number]) => {
    const view = new FlatView();
    view.rows.next();
    view.rows.floats.set([...eyeM, 2 / 32, 0, 0, 0, -2 / 32, 1, 0, 0, 32, 0, 1, 0, 1, -ray[0], -ray[1], -ray[2], 0]);
    const space: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [vol] };
    const tiled = valueOf(volumeTiles([space], view, 32, 32, 1, 16, 1e7));
    const g = vol.lightGrid!;
    const sweepExec = new WgslExec(new WgslParser().parse(cloudSweepCode()));
    const u = new Uint32Array(4);
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < g.nz; k++) {
        u.set([0, 0, pass === 0 ? g.nz - 1 - k : k, pass]);
        sweepExec.dispatchWorkgroups('sweepLightPlane', [1, 1, 1], {
          0: {
            4: tiled.data[0]!, 5: tiled.data[1]!, 6: tiled.data[2]!, 7: tiled.data[3]!, 8: tiled.data[4]!,
            9: tiled.extras[0]!, 10: tiled.extras[1]!, 11: tiled.extras[2]!, 12: tiled.extras[3]!, 13: tiled.extras[4]!,
            14: u, 15: tiled.data[4]!,
          },
        });
      }
    }
    const code = cloudVolumeCode() + `
@group(0) @binding(14) var<storage, read_write> probeOut: array<vec4f>;
@compute @workgroup_size(1) fn probeCloud() {
  let r = marchVolume(0u, normalize(vec3f(${ray[0]}, ${ray[1]}, ${ray[2]})), 0.002, 0.5, 1e30);
  probeOut[0] = vec4f(r.light, r.transmission.x);
  probeOut[1] = vec4f(f32(r.steps), f32(r.mediumReads), f32(r.lightReads), f32(r.shadowSteps));
}`;
    const out = new Float32Array(8);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('probeCloud', 1, {
      0: {
        4: tiled.data[0]!, 5: tiled.data[1]!, 6: tiled.data[2]!, 7: tiled.data[3]!, 8: tiled.data[4]!,
        9: tiled.extras[0]!, 10: tiled.extras[1]!, 11: tiled.extras[2]!, 12: tiled.extras[3]!, 13: tiled.extras[4]!,
        14: out, 16: tiled.airData,
      },
    });
    return { light: out[0]!, t: out[3]!, steps: out[4]!, reads: out[5]!, lightReads: out[6]!, shadows: out[7]! };
  };

  const top = trace([0, 0, surfaceM + 4500], [0, 0, -1]);
  const below = trace([0, 0, surfaceM + 300], [0, 0, 1]);
  const miss = trace([2800, 2800, surfaceM + 4500], [0, 0, -1]);
  expect(top.t).toBeLessThan(0.05);
  expect(top.light).toBeGreaterThan(below.light * 1.8);
  expect(top.shadows).toBeGreaterThan(0);
  expect(top.lightReads).toBeGreaterThan(0);
  expect(miss.t).toBeCloseTo(1, 5);
  expect(miss.steps).toBeLessThan(12);
});

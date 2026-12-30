import { expect, it } from 'vitest';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import type { CausticNetData } from '../../../../../src/engine/render/clear/caustic-net';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl } from './native-clear';

function sheet(halfM: number, value: number) {
  return { centreU: 0, centreV: 0, size: 8, halfM, data: new Float32Array(64).fill(value) };
}

function sample(depthsM: number[], points: number[][]) {
  const net: CausticNetData = {
    leanUV: [0, 0], sunInWaterUpZ: [0, 0, 1],
    nearSheet: sheet(2, 1), nearDepthSheet: sheet(2.3, 1),
    farSheet: sheet(6, 1), farDepthSheet: sheet(6.9, 2),
    volSheets: depthsM.map((_, i) => sheet(3.2, i)),
    volDepthsM: new Float32Array(depthsM),
  };
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 1 }, visibleBands, valueOf(channelsOf(visibleBands)));
  scene.causticNet = { net, originM: [0, 0, 0], up: [0, -1, 0], east: [1, 0, 0], north: [0, 0, 1],
    surfaceOffsetM: 0 };
  return probeClearWgsl(`
    let pt = probe_in[idx].xyz;
    probe_out[idx] = vec4f(clr_caustic_net_floor(pt), clr_caustic_net_beam(pt), 0.0, 0.0);
  `, scene, new Float32Array(points.flat()), points.length, 1);
}

it.runIf(nativeAble)('reads the depth scale from the supplied sheets and preserves a dark gap', () => {
  const values = sample([0.12, 0.174, 0.2523], [[0, 0.12, 0, 0], [0, 0.174, 0, 0]]);
  expect(values[1]).toBeCloseTo(0, 6);
  expect(values[5]).toBeCloseTo(1, 5);
});

it.runIf(nativeAble)('blocks floor and shaft light behind either depth map even beyond the beam sheets', () => {
  // source: dive/waves.rs Nets::open, halfway through the shadow between 5 and 25 cm.
  for (const depths of [[], [0.12, 0.174]]) {
    const values = sample(depths, [[0, 1.3, 0, 0], [4, 2.3, 0, 0], [4, 2.15, 0, 0], [4, 2, 0, 0]]);
    expect(values[0]).toBe(0);
    expect(values[1]).toBe(0);
    expect(values[4]).toBe(0);
    expect(values[5]).toBe(0);
    expect(values[9]).toBeCloseTo(values[13]! / 2, 5);
    expect(values[13]).toBeCloseTo(0.96, 5);
  }
});

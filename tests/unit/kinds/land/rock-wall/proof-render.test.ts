import { describe, expect, it } from 'vitest';
import { proofLandformHistories, rockFaceFromHistory, type WorldRockHistory } from '../../../../../src/makers/land/terrain/rock-look/records';
import {
  buildProofScene,
  renderProofScene,
  type ProofSceneKind,
  type SceneCamera,
} from './render-proof';

interface ShotSpec {
  readonly id: string;
  readonly kind: ProofSceneKind;
  readonly history: WorldRockHistory;
  readonly seed: number;
  readonly cam: SceneCamera;
}

function sunVec(elevDeg: number, azDeg: number): [number, number, number] {
  const el = (elevDeg * Math.PI) / 180;
  const az = (azDeg * Math.PI) / 180;
  return [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
}

function buildShots(): readonly ShotSpec[] {
  const base = proofLandformHistories();
  const byId = (id: string) => base.find(item => item.id === id)!.history;
  const basalt = byId('basalt-wall');
  const granite = byId('granite-face');
  const sandstone = byId('canyon-side');
  const mountain = byId('folded-mountain');
  const seaCliff = byId('sea-cliff');

  const causewayShore: WorldRockHistory = { ...basalt, heightM: 0, wallHeightM: 10, wallLengthM: 160, heatWm2: 0.14, rainMmH: 0, wetShare: 0.05 };
  const lowSandstone: WorldRockHistory = { ...sandstone, heightM: 420, wallHeightM: 16, wallLengthM: 180, incisionM: 40 };
  const alpineWall: WorldRockHistory = {
    ...mountain,
    rockId: 'beddedLimestone',
    minerals: { calcite: 0.72, dolomite: 0.16, illite: 0.08, quartz: 0.04 },
    wallHeightM: 420,
    snowCover: 0.85,
  };

  return [
    {
      id: 'causeway-mid',
      kind: 'causeway',
      history: causewayShore,
      seed: 371,
      cam: { eye: [1, -1, 4.99], look: [-1.0, 15, 1.9], fovDeg: 48, sunDir: sunVec(23, 55), exposure: 0.72 },
    },
    {
      id: 'granite-mid',
      kind: 'granite',
      history: granite,
      seed: 510,
      cam: { eye: [0, -5.5, 1.8], look: [0.6, 9.5, 5.2], fovDeg: 45, sunDir: sunVec(27, 205), exposure: 0.64 },
    },
    {
      id: 'sandstone-mid',
      kind: 'sandstone',
      history: lowSandstone,
      seed: 540,
      cam: { eye: [0, -5.5, 1.75], look: [0.8, 10, 5.4], fovDeg: 46, sunDir: sunVec(28, 215), exposure: 0.64 },
    },
    {
      id: 'mountain-mid',
      kind: 'mountain',
      history: alpineWall,
      seed: 600,
      cam: { eye: [-20, -410, 16], look: [12, 185, 92], fovDeg: 40, sunDir: sunVec(28, 222), exposure: 0.68 },
    },
    {
      id: 'seacliff-mid',
      kind: 'sea-cliff',
      history: seaCliff,
      seed: 398,
      cam: { eye: [24, -14, 11], look: [-8, 110, 24], fovDeg: 46, sunDir: sunVec(30, 14), exposure: 0.60 },
    },
  ];
}

describe('Rock-wall relief metrics', () => {
  it('renders causeway, granite, sandstone, mountain, and sea-cliff with crisp shadows and form', () => {
    for (const shot of buildShots()) {
      const rec = rockFaceFromHistory(shot.seed, '10/2/3/4/0>1/2/3/0/1>A1', shot.history);
      expect(rec.ok).toBe(true);
      if (!rec.ok) continue;
      const scene = buildProofScene(shot.kind, rec.value);
      const rendered = renderProofScene(scene, shot.cam, 72, 54);
      expect(rendered.metrics.stdLuma, `${shot.id} mean=${rendered.metrics.meanLuma}`).toBeGreaterThan(0.03);
      expect(rendered.metrics.contrast2, shot.id).toBeGreaterThan(0.004);
      expect(rendered.metrics.shadowShare, shot.id).toBeGreaterThan(0.04);
    }
  });
});

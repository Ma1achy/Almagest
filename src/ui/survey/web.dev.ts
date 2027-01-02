import { catalogueOf } from '../../universe/catalogue/shared';
import { defaultCamera } from '../../engine/render/camera/flight/state';
import { mat3ToQuat } from '../../core/physics/frames/rotation';
import { universeFrame, UNIVERSE_CELL_PC } from '../../core/physics/frames/coordinates';
import { FlatScene } from '../../engine/render/debug-picture/scene';
import { emptyWebSelection, webLevel } from '../../engine/render/level/web';
import { WebTree } from '../../engine/render/web/tree';
import { webMarkPoints, webMarkWeights } from '../../engine/render/web/sample.dev';
import { makeFrame } from '../../engine/render/frame/world';
import { loadWeb } from '../../session/flight/load.dev';
import { webCentreMpc } from '../../session/flight/web';
import { placeOf } from '../../universe/catalogue/index';
import { TILE_PERIODS_MPC, webSeams } from '../../universe/web/seams.dev';
import type { Finding } from '../inspect/body-faults.dev';
import { testCondition } from '../universe/conditions.dev';
import { usage, type Request } from '../verbs.mjs';

export function surveyWeb({ flags }: Request) {
  const radiusMpc = Number(flags.n ?? 32);
  if (!(radiusMpc >= 8 && radiusMpc <= 200)) usage('Use --n from 8 to 200 Mpc for survey web');
  const [seed] = (flags.seeds ?? '1:1').split(':').map(Number);
  if (!Number.isSafeInteger(seed) || seed! < 1) usage('Use --seeds with a positive integer seed');

  const sky = catalogueOf(seed!);
  const origin = placeOf(webCentreMpc).cell;
  const root = universeFrame();
  const space = { frame: root, cell: origin };
  const tree = new WebTree(origin);
  let clock = 0;
  loadWeb(sky, 'Survey', () => ++clock, (cell, rows) => tree.addTile(cell, rows), radiusMpc, webCentreMpc);
  tree.ensureBuilt();

  const rawPoints = new Float64Array(3 * tree.count);
  for (let i = 0; i < tree.count; i++) {
    rawPoints[3 * i] = origin[0] + tree.xMpc[i]!;
    rawPoints[3 * i + 1] = origin[1] + tree.yMpc[i]!;
    rawPoints[3 * i + 2] = origin[2] + tree.zMpc[i]!;
  }
  const periods = TILE_PERIODS_MPC.filter(p => p <= Math.max(8, radiusMpc));
  const raw = webSeams(rawPoints, undefined, periods);

  // source: 1.8 * radiusMpc standoff encloses the whole sphere in a 75 deg field while opening near cells and keeping far cells coarse
  const standoffMpc = 1.8 * radiusMpc;
  const eyePlace = placeOf([webCentreMpc[0], webCentreMpc[1], webCentreMpc[2] + standoffMpc]);
  const flyPos: [number, number, number] = [
    eyePlace.cell[0] * UNIVERSE_CELL_PC + eyePlace.offset[0],
    eyePlace.cell[1] * UNIVERSE_CELL_PC + eyePlace.offset[1],
    eyePlace.cell[2] * UNIVERSE_CELL_PC + eyePlace.offset[2],
  ];
  const camera = {
    ...defaultCamera(1920, 1080),
    mode: 'fly' as const,
    fovYDeg: 75,
    flyPos,
    place: { at: { frame: root, ...eyePlace }, flyPos: [...flyPos] as [number, number, number] },
    flyQuat: mat3ToQuat([1, 0, 0, 0, 1, 0, 0, 0, 1]),
  };
  const frames = { scene: root, known: [root] };
  const selection = emptyWebSelection();
  const world = {
    roots: ['web'],
    spaces: [space],
    levels: { web: webLevel({ tree, space, camera, selection }) },
  };
  const scene = new FlatScene();
  makeFrame(world, { address: 'web', time: 0n, camera, frames }, { errorPx: 1, budget: 8192 }, scene);
  const drawn = webSeams(webMarkPoints(scene, tree, camera, frames, 0), webMarkWeights(tree, selection.chosenCells), periods);

  const stepSent = new Set<number>();
  const stepScene = new FlatScene();
  const insidePlace = placeOf([webCentreMpc[0], webCentreMpc[1], webCentreMpc[2] + 0.15 * radiusMpc]);
  const insidePos: [number, number, number] = [
    insidePlace.cell[0] * UNIVERSE_CELL_PC + insidePlace.offset[0],
    insidePlace.cell[1] * UNIVERSE_CELL_PC + insidePlace.offset[1],
    insidePlace.cell[2] * UNIVERSE_CELL_PC + insidePlace.offset[2],
  ];
  const stepTimes: number[] = [];
  for (let i = 0; i < 60; i++) {
    const cycle = i % 40;
    const k = cycle <= 20 ? cycle : 40 - cycle;
    const yaw = -0.04 + 0.004 * k;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const stepCam = {
      ...camera,
      fovYDeg: 60,
      flyPos: insidePos,
      place: { at: { frame: root, ...insidePlace }, flyPos: [...insidePos] as [number, number, number] },
      flyQuat: mat3ToQuat([c, 0, -s, 0, 1, 0, s, 0, c]),
    };
    const stepSel = emptyWebSelection();
    const stepWorld = {
      roots: ['web'],
      spaces: [space],
      levels: { web: webLevel({ tree, space, camera: stepCam, selection: stepSel, sent: stepSent }) },
    };
    const t0 = performance.now();
    makeFrame(stepWorld, { address: 'web', time: 0n, camera: stepCam, frames }, { errorPx: 1, budget: 8192 }, stepScene);
    stepSel.finish!();
    if (i >= 30) stepTimes.push(performance.now() - t0);
  }
  stepTimes.sort((a, b) => a - b);
  const choiceStepMs = stepTimes[stepTimes.length >> 1]!;

  const rows = periods.map((periodMpc, i) => {
    const r = raw.folds[i]!, d = drawn.folds[i]!;
    return {
      periodMpc,
      rawStepAtZero: r.stepAtZero,
      drawnStepAtZero: d.stepAtZero,
      rawWallRatio: r.wallRatio,
      drawnWallRatio: d.wallRatio,
      drawnWallJumpMean: d.wallJumpMean,
      drawnInteriorJumpMean: d.interiorJumpMean,
    };
  });

  const findings: Finding[] = [];
  if (radiusMpc >= 32 && drawn.worstStepAt8Mpc > 0.03) {
    findings.push({
      severity: 'warning',
      text: `Folded drawn counts at 8 Mpc step by ${(100 * drawn.worstStepAt8Mpc).toFixed(2)}% across 0.`,
      value: drawn.worstStepAt8Mpc,
      next: 'survey web --n 64',
    });
  }
  const summary = {
    seed: seed!,
    radiusMpc,
    galaxies: tree.count,
    drawnMarks: selection.drawnMarks,
    standsFor: selection.standsFor,
    levelsChosen: Object.keys(selection.levels).length,
    rawStep8Mpc: raw.worstStepAt8Mpc,
    drawnStep8Mpc: drawn.worstStepAt8Mpc,
    rawWallRatio: raw.worstWallRatio,
    drawnWallRatio: drawn.worstWallRatio,
    choiceStepMs,
  };
  const failed = flags['fail-if'] && testCondition(summary, flags['fail-if']);
  if (failed && failed.pass) {
    findings.push({
      severity: 'error',
      text: 'Survey met the failure condition ' + failed.condition + '.',
      value: Number(failed.actual),
      next: 'survey web',
    });
  }
  return {
    summary,
    levels: selection.levels,
    rows,
    findings,
    failed: !!failed && failed.pass,
    units: {
      radiusMpc: 'Mpc',
      rawStep8Mpc: 'fraction',
      drawnStep8Mpc: 'fraction',
      rawWallRatio: 'ratio',
      drawnWallRatio: 'ratio',
      choiceStepMs: 'ms',
    },
    law: 'Counts folded over catalogue tile periods of 8 to 128 Mpc show no step at 0, and tile-wall planes jump no more than interior planes, both uncut and as drawn across levels.',
  };
}

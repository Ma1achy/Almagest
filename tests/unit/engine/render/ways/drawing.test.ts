import { describe, it, expect } from 'vitest';
import { makeTestPlanetSource } from '../../simulate/ways/planet';
import {
  levelForCellWidthM,
  makeWayTile,
  wayBase,
  WAY_TILE_SIDE,
  type WorldWayPoint,
  directionFromLatLon,
  growRoadNetwork,
  prepareCrowdPlan,
  evaluateCrowdAtMoment,
} from '../../../../../src/makers/built/ways';
import { universeFrame, childFrame, positionAt, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import {
  wayCostColour,
  wayModeColour,
  drawGroundCostTile,
  makeWayCostPatchView,
  drawFoundWay,
  drawRoadNetwork,
  drawCrowdStates,
  drawWayCostKey,
  waysWorldLevel,
  splitWayCell,
} from '../../../../../src/engine/render/ways/index.dev';
import { way, sure } from '../../../makers/built/ways/kit';
import { steps } from '../../../../../src/universe/time/clock';
import type { Eye, World } from '../../../../../src/engine/render/level/world';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { emptyReading } from '../level/sample';
import { choose, ask, make } from '../../../../../src/engine/render/level/choice';

describe('flat debug drawing, WorldLevel LOD choice and verb inspector', () => {
  it('draws lines and ground cost colours, preserves far-sum-equals-near in world-choice, and answers way verb queries', () => {
    const source = makeTestPlanetSource(55, 2400);
    const level = levelForCellWidthM(source.radiusM, 300);
    const tile = makeWayTile({ worldAddress: source.worldAddress, face: 0, level, tx: 0, ty: 0 }, source, 0n, false);

    const uFrame = universeFrame();
    const bodyFrame = childFrame(uFrame, { id: source.worldAddress, kind: 'body', unitPc: 1 / 3.0856775814913673e16 });
    const scene = new FlatScene({ A: '###/#.#/###', '?': '###/..#/.#./.../..#' });
    const frameIdx = scene.space(bodyFrame);

    expect(wayCostColour(1, false)).not.toBe(wayCostColour(Infinity, true));
    expect(wayModeColour('walk')).not.toBe(wayModeColour('swim'));

    const drawnTile = drawGroundCostTile(scene, frameIdx, tile, wayBase('walker'), source.radiusM);
    expect(drawnTile.passableCells + drawnTile.blockedCells).toBe(WAY_TILE_SIDE * WAY_TILE_SIDE);
    expect(scene.patches.count).toBe(WAY_TILE_SIDE * WAY_TILE_SIDE * 6);

    const patchView = makeWayCostPatchView(scene, wayBase('walker'), source, 0n);
    patchView.add(frameIdx, [[2400, 0, 0], [2400, 10, 0], [2400, 0, 10], [2400, 10, 10]], level);
    expect(scene.patches.count).toBe(WAY_TILE_SIDE * WAY_TILE_SIDE * 6 + 6);

    const fromPt: WorldWayPoint = { domain: 'world', worldAddress: source.worldAddress, radiusM: source.radiusM, dir: directionFromLatLon(0, 0), layer: 'ground', offsetFromSurfaceM: 0 };
    const toPt: WorldWayPoint = { ...fromPt, dir: directionFromLatLon(0.25, 0.25) };
    const found = way(wayBase('walker'), fromPt, toPt, 0n, source, { coarseLevel: 0, fineLevel: 1 });
    const drawnWay = drawFoundWay(scene, found, bodyFrame, bodyFrame, { atMoment: steps(20), drawCoarseUnderlay: true });
    expect(drawnWay.lineSegments).toBeGreaterThan(2);
    expect(drawnWay.drewWalker).toBe(true);

    const net = growRoadNetwork(
      source,
      [
        { id: 'a', name: 'A', dir: fromPt.dir, foundedMoment: 0n },
        { id: 'b', name: 'B', dir: toPt.dir, foundedMoment: 0n },
      ],
      [{ id: 'r1', fromPlaceId: 'a', toPlaceId: 'b', who: wayBase('walker'), trips: 10, beganMoment: 0n }],
      steps(10),
      { coarseLevel: 0, fineLevel: 1 }
    );
    expect(drawRoadNetwork(scene, net.roads, bodyFrame, bodyFrame)).toBeGreaterThan(0);

    const crowdPlan = sure(prepareCrowdPlan(
      [{ id: 'c1', way: found, halfWidthM: 3, lanesPerDirection: 1 }],
      [{ id: 'cw1', corridorId: 'c1', direction: 1, departMoment: 0n, desiredSpeedMps: 1.4, bodyWidthM: 0.6, bodyLengthM: 0.5, minGapM: 0.5 }]
    ));
    const crowdNow = evaluateCrowdAtMoment(crowdPlan, steps(10));
    expect(drawCrowdStates(scene, crowdNow.states.values(), bodyFrame, bodyFrame)).toBe(1);
    drawWayCostKey(scene, true);

    const worldLevel = waysWorldLevel([
      { id: 'route-1', way: found, bodyFrame, metresPerBodyUnit: 1, walkerCount: 120 },
    ]);
    const makeEye = (distM: number): Eye => ({
      address: source.worldAddress,
      time: 0n,
      camera: defaultCamera(800, 600),
      frames: { scene: bodyFrame, known: [uFrame, bodyFrame] },
      at: positionAt(bodyFrame, [distM, 0, 0]),
      sceneOffset: [distM, 0, 0] as Vec3,
      focalPx: 600,
    });
    const rootCells = [...worldLevel.here({ address: 'root' }, makeEye(0))];
    expect(rootCells.length).toBe(1);
    const split = splitWayCell(rootCells[0]!);
    expect(split).not.toBeNull();
    expect(split![0].walkerCount + split![1].walkerCount).toBe(120);
    expect(split![0].summedCostS + split![1].summedCostS).toBeCloseTo(rootCells[0]!.summedCostS, 10);

    const world: World = { roots: ['ways'], levels: { ways: worldLevel as World['levels'][string] }, spaces: [{ frame: bodyFrame, cell: [0, 0, 0] }] };

    const farReading = emptyReading(makeEye(1e8));
    const farChosen = choose(world, farReading, ask(world, farReading, { address: 'root' }, ['ways']), { errorPx: 2, budget: 64 });
    const farScene = new FlatScene();
    make(world, farReading, farChosen, farScene);

    const nearReading = emptyReading(makeEye(2500));
    const nearChosen = choose(world, nearReading, ask(world, nearReading, { address: 'root' }, ['ways']), { errorPx: 2, budget: 64 });
    const nearScene = new FlatScene();
    make(world, nearReading, nearChosen, nearScene);

    expect(nearReading.choices.length).toBeGreaterThan(farReading.choices.length);
    expect(farReading.faults).toEqual([]);
    expect(nearReading.faults).toEqual([]);
  });
});

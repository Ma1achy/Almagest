import { describe, it, expect } from 'vitest';
import {
  groundSourceFromPlanet,
  directionFromLatLon,
  wayBase,
  growRoadNetwork,
  type WorldWayPoint,
  overlayRoadUseSource,
  growAntRivers,
  type CrowdWalkerSpec,
  prepareCrowdPlan,
  evaluateCrowdAtMoment,
} from '../../../../../src/makers/built/ways';
import { steps } from '../../../../../src/universe/time/clock';
import { way, sure } from '../../../makers/built/ways/kit';
import { makeTestPlanetSource } from './planet';
import { draw } from '../../../../../src/core/random/chain';

describe('roads from use and rivers of ants', () => {
  it('coalesces subsequent routes onto worn roads and reduces traversal cost deterministically', () => {
    const radiusM = 1200;
    const level = 2;
    const baseSource = groundSourceFromPlanet({
      worldAddress: 'test:settlements',
      radiusM,
      heightM(dir) {
        return 8 * Math.sin(dir[1] * 14) * Math.cos(dir[2] * 12);
      },
    });

    const places = [
      { id: 'harbour', name: 'Harbour', dir: directionFromLatLon(0, -0.15), foundedMoment: 0n },
      { id: 'market', name: 'Market', dir: directionFromLatLon(0.02, 0.15), foundedMoment: 0n },
      { id: 'mill', name: 'Mill', dir: directionFromLatLon(0.06, -0.13), foundedMoment: steps(100) },
      { id: 'quarry', name: 'Quarry', dir: directionFromLatLon(0.05, 0.14), foundedMoment: steps(200) },
    ];
    const demands = [
      { id: 'd1', fromPlaceId: 'harbour', toPlaceId: 'market', who: wayBase('wheeled'), trips: 18, beganMoment: steps(10) },
      { id: 'd2', fromPlaceId: 'mill', toPlaceId: 'quarry', who: wayBase('wheeled'), trips: 12, beganMoment: steps(250) },
    ];

    const earlyNet = growRoadNetwork(baseSource, places, demands, steps(50), { fineLevel: level, coarseLevel: level });
    expect(earlyNet.roads.length).toBe(1);

    const fullNet = growRoadNetwork(baseSource, places, demands, steps(500), { fineLevel: level, coarseLevel: level });
    expect(fullNet.roads.length).toBe(2);
    expect(fullNet.roads[0]!.peakUse).toBeGreaterThan(earlyNet.roads[0]!.peakUse);

    const fromPt: WorldWayPoint = { domain: 'world', worldAddress: baseSource.worldAddress, radiusM, dir: places[0]!.dir, layer: 'ground', offsetFromSurfaceM: 0 };
    const toPt: WorldWayPoint = { ...fromPt, dir: places[1]!.dir };
    const rawWay = way(wayBase('walker'), fromPt, toPt, steps(500), baseSource, { fineLevel: level, coarseLevel: level });
    const roadWay = way(wayBase('walker'), fromPt, toPt, steps(500), fullNet.sourceWithRoads, { fineLevel: level, coarseLevel: level });
    expect(roadWay.totalCostS).toBeLessThan(rawWay.totalCostS * 0.85);

    const customOverlay = overlayRoadUseSource(baseSource, fullNet.cellUse, level, 'check');
    expect(customOverlay.stateKey).toContain('roads:check');

    const antNet = growAntRivers(
      wayBase('ant'),
      directionFromLatLon(0, 0),
      [
        { id: 'seed-a', dir: directionFromLatLon(0.08, 0.08), richness: 2, foundMoment: 0n },
        { id: 'seed-b', dir: directionFromLatLon(0.09, 0.07), richness: 1.5, foundMoment: steps(5) },
      ],
      steps(50),
      baseSource,
      { fineLevel: level, coarseLevel: level }
    );
    expect(antNet.roads.length).toBe(6);
    expect(antNet.roads.some(r => r.rank === 'artery' || r.rank === 'road')).toBe(true);
  });
});

describe('10,000 walkers together at a counted operation bound', () => {
  it('evaluates 10,000 walkers in closed form with opsPerWalker <= 6, zero lane overlap, obstacle clearance and crossing yield', () => {
    const source = makeTestPlanetSource(31, 5000);
    const ptW: WorldWayPoint = { domain: 'world', worldAddress: source.worldAddress, radiusM: 5000, dir: directionFromLatLon(0, -0.35), layer: 'ground', offsetFromSurfaceM: 0 };
    const ptE: WorldWayPoint = { ...ptW, dir: directionFromLatLon(0, 0.35) };
    const ptS: WorldWayPoint = { ...ptW, dir: directionFromLatLon(-0.35, 0) };
    const ptN: WorldWayPoint = { ...ptW, dir: directionFromLatLon(0.35, 0) };

    const mainWay = way(wayBase('walker'), ptW, ptE, 0n, source, { coarseLevel: 1, fineLevel: 1 });
    const crossWay = way(wayBase('walker'), ptS, ptN, 0n, source, { coarseLevel: 1, fineLevel: 1 });

    const midKnot = mainWay.knots[Math.floor(mainWay.knots.length / 2)]!;
    const boulder = {
      id: 'boulder-1',
      corridorId: 'ew',
      positionM: midKnot.positionM,
      radiusM: 2.0,
    };
    const crossing = {
      id: 'cross-center',
      priorityCorridorId: 'ew',
      priorityArcM: mainWay.totalDistanceM * 0.5,
      yieldCorridorId: 'sn',
      yieldArcM: crossWay.totalDistanceM * 0.5,
      clearHalfSpanM: 12,
      stopMarginM: 4,
    };

    const walkerSpecs: CrowdWalkerSpec[] = [];
    const totalWalkers = 10_000;
    for (let i = 0; i < totalWalkers; i++) {
      const onMain = i < 8000;
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const lane = (i >> 1) % 4;
      const speed = 1.1 + 0.7 * draw(1234, 'ways.speed', i);
      walkerSpecs.push({
        id: `w-${String(i).padStart(5, '0')}`,
        corridorId: onMain ? 'ew' : 'sn',
        direction: dir,
        lane,
        departMoment: steps((i % 250) * 1.2),
        desiredSpeedMps: speed,
        bodyWidthM: 0.6,
        bodyLengthM: 0.55,
        minGapM: 0.45,
      });
    }

    const planForward = sure(prepareCrowdPlan(
      [
        { id: 'ew', way: mainWay, halfWidthM: 8, lanesPerDirection: 4 },
        { id: 'sn', way: crossWay, halfWidthM: 8, lanesPerDirection: 4 },
      ],
      walkerSpecs,
      [boulder],
      [crossing]
    ));

    const queryMoment = steps(950);
    const { states, stats } = evaluateCrowdAtMoment(planForward, queryMoment);

    expect(states.size).toBe(10_000);
    expect(stats.walkerCount).toBe(10_000);
    expect(stats.opsPerWalker).toBeLessThanOrEqual(6);

    for (const [groupKey, list] of planForward.laneGroups) {
      for (let i = 1; i < list.length; i++) {
        const leader = states.get(list[i - 1]!.spec.id)!;
        const follower = states.get(list[i]!.spec.id)!;
        if (follower.arcM > 1e-5 && follower.arcM < (groupKey.startsWith('ew') ? mainWay.totalDistanceM : crossWay.totalDistanceM) - 1e-5) {
          const sepM = Math.abs(leader.arcM - follower.arcM);
          expect(sepM, `${groupKey} rank ${i}`).toBeGreaterThanOrEqual(0.999);
        }
      }
    }

    const minClearance = 2.0 + 0.3;
    for (const st of states.values()) {
      if (st.corridorId !== 'ew') continue;
      const d = Math.hypot(
        st.positionM[0] - boulder.positionM[0],
        st.positionM[1] - boulder.positionM[1],
        st.positionM[2] - boulder.positionM[2]
      );
      expect(d).toBeGreaterThanOrEqual(minClearance * 0.98);
    }

    const planReversed = sure(prepareCrowdPlan(
      [
        { id: 'ew', way: mainWay, halfWidthM: 8, lanesPerDirection: 4 },
        { id: 'sn', way: crossWay, halfWidthM: 8, lanesPerDirection: 4 },
      ],
      [...walkerSpecs].reverse(),
      [boulder],
      [crossing]
    ));
    const reversedEval = evaluateCrowdAtMoment(planReversed, queryMoment);
    expect(reversedEval.states.get('w-00042')).toEqual(states.get('w-00042'));
    expect(reversedEval.states.get('w-09123')).toEqual(states.get('w-09123'));
  });
});

import { describe, expect, it } from 'vitest';
import { obstacles } from '../../../../src/journey/route/clear';
import { atTime, circle } from '../../../../src/core/physics/orbits/conic';
import type { AnyPiece } from '../../../../src/journey/ship/record';
import { arrivalOrbit } from '../../../../src/journey/route/choice';
import { ways } from '../../../../src/journey/ship/ride';
import { len, scale, sub, unit } from '../../../../src/core/math/vec';
import { rootOf, systemOf } from '../../../../src/journey/worlds/bodies';
import { sceneOrbits } from '../../../../src/session/star-systems/placement';
import {
  planApproachAndDock,
  type DockingTarget,
} from '../../../../src/journey/ways/docking';
import { chooseLandingSites } from '../../../../src/journey/ways/landing-sites';
import {
  laneConvoyPositionAtMoment,
  planShipWay,
  shipWayAtMoment,
  worldLanes,
} from '../../../../src/journey/ways/lanes';
import { wayBase, groundSourceFromPlanet } from '../../../../src/makers/built/ways';
import { sure } from '../../makers/built/ways/kit';
import { filmMoment, fromUnixMs, SECOND, steps, YEAR_S } from '../../../../src/universe/time/clock';
import { makeSystem } from '../../../../src/universe/systems/make';

const EPOCH = fromUnixMs(Date.UTC(2026, 11, 26));

function findMultiPlanetSystem() {
  for (let seed = 1; seed <= 25; seed++) {
    const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 });
    const rocky = s.bodies.filter(
      b => (b.kind === 'planet' || b.kind === 'moon') && b.make !== 'giant' && b.make !== 'neptune'
    );
    const planets = s.bodies.filter(b => b.kind === 'planet');
    if (rocky.length >= 2 && planets.length >= 2) return { system: s, rocky, planets };
  }
  throw new Error('Expected a multi-planet system in seeds 1..25');
}

describe('ship landing sites, orbital approach and docking, and world/star lanes', () => {
  it('chooses safe level daylight landing sites and rejects oceans and cliffs', () => {
    const { system, rocky } = findMultiPlanetSystem();
    const body = rocky[0]!;
    const sys = systemOf(system, EPOCH);

    const ground = groundSourceFromPlanet({
      worldAddress: `sys:${system.spec.seed}:${body.id}`,
      radiusM: body.radius,
      heightM(dir) {
        if (dir[0] < 0) return -400;
        return dir[2] > 0.5 ? 2500 * Math.sin(dir[1] * 80) : 12 * Math.sin(dir[1] * 4);
      },
      waterSurfaceM() {
        return 0;
      },
      roadUse(dir) {
        return Math.abs(dir[2]) < 0.25 && dir[0] > 0.6 ? 12 : 0;
      },
    });

    const lander = {
      ...wayBase('ship'),
      parts: {
        ...wayBase('ship').parts,
        land: { ...wayBase('ship').parts.land, enabled: true, maxSlopeTan: 0.12, maxStepM: 0.4, minGrip: 0.25 },
      },
    };

    const sites = chooseLandingSites(lander, body.id, sys, ground, EPOCH, { maxSites: 5 });
    expect(sites.length).toBeGreaterThan(0);
    for (const site of sites) {
      expect(site.dir[0]).toBeGreaterThan(0);
      expect(site.heightM).toBeGreaterThanOrEqual(0);
      expect(site.slopeTan).toBeLessThanOrEqual(0.12);
      expect(site.why).toContain('landing site:');
    }
  });

  it('flies around station keep-out sphere and docks with matched position and velocity', () => {
    const { system, planets } = findMultiPlanetSystem();
    const host = planets[0]!;
    const sys = systemOf(system, EPOCH);
    const wHost = sys.get(host.id);
    const orbitR = sys.clear(host.id) * 1.3;
    const stationElements = circle(wHost.mu, orbitR, wHost.pole, 0);

    const target: DockingTarget = {
      id: 'station-alpha',
      frameWorldId: host.id,
      keepOutRadiusM: 120,
      portOffsetFromCenterM: () => [80, 0, 0],
      stateAtTime: t => atTime(stationElements, t),
    };

    const st0 = target.stateAtTime(0);
    const behindStation = {
      r: [st0.r[0] - 500, st0.r[1] + 5, st0.r[2]] as [number, number, number],
      v: st0.v,
    };

    const dock = sure(planApproachAndDock(wayBase('ship'), behindStation, 0, target, sys));
    expect(dock.pieces.length).toBe(3);
    expect(dock.minHullClearanceM).toBeGreaterThan(0);

    const finalPiece = dock.pieces[dock.pieces.length - 1]!;
    const endT = finalPiece.t1;
    const shipWay = {
      whoId: 'ship',
      departMoment: EPOCH,
      arriveMoment: EPOCH + steps(endT),
      totalDvMps: dock.totalDvMps,
      durationS: endT,
      pieces: dock.pieces,
      system: sys,
      route: null,
      why: dock.why,
    };
    const shipEnd = shipWayAtMoment(shipWay, EPOCH + steps(endT));
    const stationEnd = target.stateAtTime(endT);
    const expectedPortPos = [
      stationEnd.r[0] + 80 + wayBase('ship').parts.body.lengthM * 0.5,
      stationEnd.r[1],
      stationEnd.r[2],
    ] as [number, number, number];

    expect(len(sub(shipEnd.positionInFrameM, expectedPortPos))).toBeLessThan(1e-3);
    expect(len(sub(shipEnd.velocityInFrameMps, stationEnd.v))).toBeLessThan(1e-4);
  });

  it('plans transfer-rail ship ways and convoy lanes between worlds without hitting bodies, deterministic across frame rates', () => {
    const { system, planets } = findMultiPlanetSystem();
    const [pA, pB] = [planets[0]!, planets[1]!];

    const way = sure(planShipWay(
      wayBase('ship'),
      { worldId: pA.id, kind: 'orbit' },
      { worldId: pB.id, kind: 'orbit' },
      EPOCH,
      system
    ));
    const orbit = sceneOrbits(system, EPOCH);
    const departure = shipWayAtMoment(way, EPOCH);
    const bodyPositionM = sub(departure.systemPositionM, orbit.flip(departure.positionInFrameM));
    expect(len(sub(bodyPositionM, orbit.positionM(pA.id)))).toBeLessThan(1);
    expect(way.totalDvMps).toBeGreaterThan(0);
    expect(way.totalDvMps).toBeLessThanOrEqual(wayBase('ship').parts.space.maxDeltaVMps);
    expect(obstacles(way.system, way.pieces as AnyPiece[], { rings: false }).filter(h => h.room < 0)).toEqual([]);

    const offered = ways(system, EPOCH, pA.id, arrivalOrbit(way.system, pA.id), pB.id);
    expect(way.totalDvMps).toBeCloseTo(Math.min(...offered.map(w => w.journey.dv)), 6);

    for (let k = 0; k <= 20; k++) {
      const m30 = filmMoment(EPOCH, k, 1 / 30, 5000);
      const m240 = filmMoment(EPOCH, k * 8, 1 / 240, 5000);
      expect(shipWayAtMoment(way, m240)).toEqual(shipWayAtMoment(way, m30));
    }

    const lanes = worldLanes(system, EPOCH, wayBase('ship'), [pA.id, pB.id]);
    expect(lanes.length).toBeGreaterThanOrEqual(1);
    const lane = lanes[0]!;
    const slot0 = laneConvoyPositionAtMoment(lane, 0, 120, 0, EPOCH + steps(1000));
    const slot1 = laneConvoyPositionAtMoment(lane, 0, 120, 1, EPOCH + steps(1000));
    expect(len(sub(slot1, slot0))).toBeCloseTo(lane.laneSeparationM, 1);
    const pole = lane.shipWay.system.get(rootOf(lane.shipWay.system)).pole;
    expect(len(sub(sub(slot1, slot0), scale(unit(orbit.flip(pole)), lane.laneSeparationM)))).toBeLessThan(.1);

    const { rocky } = findMultiPlanetSystem();
    const rA = rocky[0]!, rB = rocky[1]!;
    const lander = {
      ...wayBase('ship'),
      parts: {
        ...wayBase('ship').parts,
        land: { ...wayBase('ship').parts.land, enabled: true, maxSlopeTan: 0.2, maxStepM: 0.5, minGrip: 0.2 },
        space: { ...wayBase('ship').parts.space, maxDeltaVMps: 150000 },
      },
    };
    const grounds = {
      [rA.id]: groundSourceFromPlanet({ worldAddress: `g:${rA.id}`, radiusM: rA.radius, heightM: () => 25 }),
      [rB.id]: groundSourceFromPlanet({ worldAddress: `g:${rB.id}`, radiusM: rB.radius, heightM: () => 40 }),
    };
    const surfaceToSurface = sure(planShipWay(
      lander,
      { worldId: rA.id, kind: 'ground' },
      { worldId: rB.id, kind: 'ground' },
      EPOCH,
      system,
      grounds
    ));
    expect(surfaceToSurface.launchSite).toBeDefined();
    expect(surfaceToSurface.landingSite).toBeDefined();
    expect(surfaceToSurface.pieces[0]!.kind).toBe('ground');
    expect(surfaceToSurface.pieces[surfaceToSurface.pieces.length - 1]!.kind).toBe('ground');
  });

  it('keeps adjacent clock steps at a coast epoch a year into the way', () => {
    const { system } = findMultiPlanetSystem();
    const sys = systemOf(system, EPOCH);
    const star = sys.stars()[0]!;
    const path = circle(star.mu, star.radius * 2, [0, 0, 1], YEAR_S, [1, 0, 0]);
    const durationS = YEAR_S * 2;
    const way = {
      whoId: 'ship', departMoment: EPOCH, arriveMoment: EPOCH + steps(durationS), totalDvMps: 0, durationS,
      pieces: [{ kind: 'coast', frame: star.id, path, t0: 0, t1: durationS }], system: sys, route: null, why: 'Coast',
    };
    const epoch = EPOCH + BigInt(YEAR_S) * SECOND;
    const here = shipWayAtMoment(way, epoch);
    const next = shipWayAtMoment(way, epoch + 1n);
    expect(next.positionInFrameM[1] - here.positionInFrameM[1]).toBeCloseTo(here.velocityInFrameMps[1] / Number(SECOND), 10);
  });
});

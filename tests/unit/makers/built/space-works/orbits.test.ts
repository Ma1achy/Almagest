import { expect, it } from 'vitest';
import { stateAtTurn } from '../../../../../src/core/physics/orbits/ellipse';
import { unit } from '../../../../../src/core/math/vec';
import { evaluatePlacementAtMoment } from '../../../../../src/makers/built/space-works/orbits';
import { placeAt } from '../../../../../src/makers/built/ways/way';
import { orbitAxes } from '../../../../../src/universe/systems/orbits/orbit';
import { sunlikeSystem } from './home';

it('uses one position and direction for a station, its flight path and a rider at a balance point', () => {
  const { system, home } = sunlikeSystem();
  const orbit = { a: 4e8, e: .39, inc: .4, node: .2, peri: .1, phase: .72 };
  const periodS = 2e6;
  const basis = orbitAxes(system, home.id, orbit);
  const state = stateAtTurn(orbit, orbit.phase, periodS, basis);
  const station = evaluatePlacementAtMoment(system, {
    hostBodyId: home.id, orbitUse: 'balance-point', orbit, periodS,
    altitudeM: orbit.a - home.radius, orbitalRadiusM: orbit.a,
    airDensityAtOrbitKgM3: 0, scaleHeightM: 0, magnetosphereProtected: false,
  }, 0n);
  const rider = placeAt({
    frame: home.id, offset: [0, 0, 0], turn: [0, 0, 0, 1],
    way: { way: 'orbit', a: orbit.a, e: orbit.e, phase: orbit.phase, periodS, near: basis[0], on: basis[1], keeps: 'push' },
  }, 0n, 1);
  expect(station.hostOffsetM).toEqual(state.r);
  expect(station.velocityMs).toEqual(state.v);
  expect(rider.offset).toEqual(state.r);
  expect(rider.own[2]).toEqual(unit(state.v));
});

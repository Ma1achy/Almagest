import { describe, expect, it } from 'vitest';
import { parsecM } from '../../../../../../src/core/physics/constants';
import { inspectTargetThroughLens } from '../../../../../../src/engine/render/camera/flight/lens/cone';
import { plugs } from '../../../../../../src/session/plug/cards';
import type { Plug } from '../../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { placeKey } from '../../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../../src/universe/common';

const GALAXY = '10/273/448/247/0';
const SEED = 1;
const MOMENT = 0n;

describe('Long-lens seeded universe proof from one hillside', () => {
  it('resolves a moon crater, a planet of a neighbouring star and loops on a star ~300 pc away from one seeded hillside', async () => {
    const reader: Plug = { id: 'long-lens-proof', name: 'Long lens proof', ticket: '221', reads: ['ages', 'star-tree'] };
    const take = facesFor([...plugs, reader], { seed: SEED, how: NONE })(reader);

    const treeFace = await take('star-tree');
    expect(treeFace.ok).toBe(true);
    if (!treeFace.ok) return;
    const tree = await treeFace.value.of({ address: GALAXY, moment: MOMENT });
    expect(tree.ok, tree.ok ? '' : JSON.stringify(tree.error)).toBe(true);
    if (!tree.ok) return;

    const agesFace = await take('ages');
    expect(agesFace.ok).toBe(true);
    if (!agesFace.ok) return;

    const nearby = tree.value.near([-8000, 0, 0], 600, 80);
    expect(nearby.length).toBeGreaterThan(5);

    let homeStarAddress = '';
    let homeBodyId = '';
    let moonBodyId = '';
    let homeAtPc: readonly [number, number, number] = [-8000, 0, 0];

    for (const candidate of nearby) {
      const aged = await agesFace.value.of({ address: candidate.address, moment: MOMENT });
      if (!aged.ok || !aged.value.system) continue;
      const bodies = aged.value.system.system.bodies;
      const moon = bodies.find(b => b.kind === 'moon' && b.about);
      const planet = moon ? bodies.find(b => b.id === moon.about && b.kind === 'planet') : undefined;
      if (planet && moon) {
        homeStarAddress = candidate.address;
        homeBodyId = planet.id;
        moonBodyId = moon.id;
        homeAtPc = candidate.atPc;
        break;
      }
    }
    expect(homeStarAddress, 'seeded galaxy must have a planet with a moon').not.toBe('');
    const hillsideAddress = `${homeStarAddress}>${homeBodyId}`;
    const moonAddress = `${homeStarAddress}>${moonBodyId}`;

    let nextPlanetAddress = '';
    const aroundHome = tree.value.near([...homeAtPc], 60, 20);
    for (const star of aroundHome) {
      if (star.address === homeStarAddress) continue;
      const dPc = Math.hypot(
        star.atPc[0] - homeAtPc[0],
        star.atPc[1] - homeAtPc[1],
        star.atPc[2] - homeAtPc[2],
      );
      if (dPc > 0.1) {
        const aged = await agesFace.value.of({ address: star.address, moment: MOMENT });
        const planet = aged.ok ? aged.value.system?.system.bodies.find(b => b.kind === 'planet') : undefined;
        if (planet) {
          nextPlanetAddress = `${star.address}>${planet.id}`;
          break;
        }
      }
    }

    let farStarAddress = '';
    const near300 = tree.value.near([homeAtPc[0] + 300, homeAtPc[1], homeAtPc[2]], 50, 10);
    for (const star of near300) {
      const aged = await agesFace.value.of({ address: star.address, moment: MOMENT });
      const sun = aged.ok ? aged.value.system?.system.bodies.find(b => b.kind === 'star') : undefined;
      if (sun) {
        farStarAddress = placeKey({ galaxy: GALAXY, star: star.place, body: sun.id });
        break;
      }
    }
    expect(nextPlanetAddress, 'seeded neighbourhood must have a neighbouring star with a planet').not.toBe('');
    expect(farStarAddress, 'seeded galaxy must have a star near 300 pc away').not.toBe('');

    const moonCrater = await inspectTargetThroughLens(take, {
      address: moonAddress,
      observerAddress: hillsideAddress,
      moment: MOMENT,
      featureM: 1_000,
      fieldRad: 2e-5,
      glass: { preset: 'enough' },
    });
    expect(moonCrater.ok).toBe(true);
    if (moonCrater.ok) {
      expect(moonCrater.value.f32ErrorPx).toBeLessThan(0.001);
      expect(moonCrater.value.subject.stage === 'disc' || moonCrater.value.subject.stage === 'surface').toBe(true);
      expect(moonCrater.value.stretches.some(s => s.role === 'target')).toBe(true);
    }

    const nextPlanet = await inspectTargetThroughLens(take, {
      address: nextPlanetAddress,
      observerAddress: hillsideAddress,
      moment: MOMENT,
      fieldRad: 5e-10,
      glass: { preset: 'unlimited' },
    });
    expect(nextPlanet.ok).toBe(true);
    if (nextPlanet.ok) {
      expect(nextPlanet.value.f32ErrorPx).toBeLessThan(0.001);
      expect(nextPlanet.value.distancePc).toBeGreaterThan(0.1);
      expect(nextPlanet.value.subject.truePx).toBeGreaterThan(2);
      expect(nextPlanet.value.subject.stage === 'disc' || nextPlanet.value.subject.stage === 'surface').toBe(true);
    }

    const farStarLoops = await inspectTargetThroughLens(take, {
      address: farStarAddress,
      observerAddress: hillsideAddress,
      moment: MOMENT,
      featureM: 70_000,
      fieldRad: 5e-14,
      glass: { preset: 'unlimited', wavelengthUm: 0.0171 },
      lightTime: true,
    });
    expect(farStarLoops.ok).toBe(true);
    if (farStarLoops.ok) {
      expect(farStarLoops.value.f32ErrorPx).toBeLessThan(0.001);
      expect(farStarLoops.value.distanceM / parsecM).toBeGreaterThan(150);
      expect(farStarLoops.value.evaluatedMoment).toBeLessThan(MOMENT);
      expect(farStarLoops.value.flareLoopApertureM).toBeGreaterThan(1e5);
      expect(farStarLoops.value.stretches.length).toBeGreaterThanOrEqual(3);
      expect(farStarLoops.value.bodies.length).toBeGreaterThanOrEqual(1);
    }
  });
});

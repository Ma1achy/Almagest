import { describe, expect, it } from 'vitest';
import { findPlace } from '../../../../../src/app/measure/routes/places.dev';
import { failed, succeeded } from '../../../../../src/core/result';
import { solveBodyEnvironment } from '../../../../../src/makers/cosmos/magnetism/face';
import historiesPlug from '../../../../../src/makers/cosmos/interiors/plug';
import type { ClimateSample } from '../../../../../src/makers/land/climate/sample';
import agesPlug from '../../../../../src/session/ages/plug';
import deepFieldPlug from '../../../../../src/session/deep-field/plug';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { plugFaults } from '../../../../../src/session/plug/register';
import stuffsPlug from '../../../../../src/session/substances/plug';
import mineralsPlug from '../../../../../src/session/world-fields/minerals/plug';
import { groundMineralFields, planetMineralFields } from '../../../../../src/session/world-fields/minerals/fields';
import birthsPlug from '../../../../../src/universe/births/plug';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../src/universe/catalogue';
import { NONE } from '../../../../../src/universe/common';
import { totalMass } from '../../../../../src/universe/elements';
import type { Climate } from '../../../../../src/makers/land/climate/gives';
import { YEAR_STEPS } from '../../../../../src/universe/time/clock';
import type { Take } from '../../../../../src/universe/address/faces';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { openMinerals } from '../../../../../src/session/world-fields/minerals/face';

it('includes shielding by a measured local field even when the world has no equatorial dipole', async () => {
  const system = makeSystem({ seed: 1, mass: 1, age: 4.6, metals: 0, stars: 1 });
  const body = system.bodies.find(body => body.kind === 'dwarf' && body.air === 0)!;
  const environment = solveBodyEnvironment(system, body.id);
  if (!environment.ok || environment.value.kind !== 'world') expect.fail('The small body needs a magnetic environment');
  const { field } = environment.value;
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: body.id });
  const sample = async (axialQuadrupoleNT: number) => {
    const magnetism = { ...environment.value, field: { ...field, regime: 'crustal-patches',
      surfaceEquatorialDipoleT: 0, gaussG: [0, 0, axialQuadrupoleNT, 0, 0], gaussH: [0, 0, 0, 0, 0],
    } };
    const take = (async (face: string) => succeeded({ of: async () => {
      if (face === 'ages') return succeeded({ body, system: { system }, phase: 'living' });
      if (face === 'magnetism') return succeeded(magnetism);
      return failed({ kind: 'nothing-there', address, what: 'a planetary crust' });
    } })) as Take;
    const opened = await openMinerals(take, { seed: 1, how: NONE }).of({ address, moment: 0n });
    if (!opened.ok) expect.fail(opened.error.kind);
    const read = opened.value.at({ direction: [1, 0, 0], cellM: 40 });
    if (!read.ok) expect.fail(read.error.kind);
    return read.value.radiation.gcrSvYr;
  };
  expect(await sample(100_000)).toBeLessThan(await sample(0));
});

const basePlugs: readonly Plug[] = [agesPlug, birthsPlug, deepFieldPlug, historiesPlug, stuffsPlug, mineralsPlug];
const reader: Plug = { id: 'minerals-test', name: 'Minerals test', ticket: 'minerals', reads: ['ages', 'minerals'] };

const testClimatePlug: Plug = {
  id: 'test-climate',
  name: 'Test climate',
  ticket: 'climate',
  gives: {
    climate: {
      open: async () => ({
        of: async () => succeeded({
          sky: {} as Climate['sky'], forcing: {} as Climate['forcing'],
          at: ({ direction }) => {
            const lat = Math.abs(direction[2]);
            const tempK = 294 - 38 * lat * lat;
            const rain = 1.2 * (1 - 0.5 * lat);
            const sample: ClimateSample = {
              kelvin: tempK,
              monthKelvin: tempK,
              seaLevelKelvin: tempK,
              annualMeanKelvin: tempK,
              warmestMonthKelvin: tempK + 8,
              coldestMonthKelvin: tempK - 8,
              rainMmDay: (rain * 1000) / 365.25,
              rainMYr: rain,
              annualRainMYr: rain,
              annualRunoffMYr: rain * 0.45,
              evapMmDay: 1.5,
              petMmDay: 2.0,
              dryness: 0.4,
              snowKgM2: 0,
              snowCover: 0,
              snowShare: 0,
              iceGrowthKgM2Yr: 0,
              glacierIce: 0,
              seaIce: 0,
              windEastMS: 4,
              windNorthMS: 0,
              windMS: [4, 0, 0],
              windSpeedMS: 4,
              gust: 6,
              humidity: 0.65,
              soilWetness: 0.5,
              cloud: 0.4,
              heaps: 0.2,
              decks: 0.2,
              high: 0.1,
              sunlightWm2: 260,
              currentWarmingK: 0,
              riverSwell: 1,
              isSea: false,
              zone: 3,
              zoneName: 'Temperate forest',
            };
            return succeeded(sample);
          },
        }),
      }),
    },
  },
};

describe('minerals face contract on a seeded universe', () => {
  it('registers with zero plug faults and no cycles', () => {
    expect(plugFaults(basePlugs)).toEqual([]);
    expect(plugFaults([...basePlugs, testClimatePlug])).toEqual([]);
  });

  it('answers through real ages, crust, magnetism and substances on airless worlds and giants, and reports climate not-in-yet on worlds with air', async () => {
    const found = findPlace('planet');
    expect(found.ok).toBe(true);
    if (!found.ok) return;
    const { where, seed } = found.value;
    const galaxy = keyOf(where.galaxy);
    const star = where.star!.in;
    const take = facesFor(basePlugs, { seed, how: NONE })(reader);

    const agesFace = await take('ages');
    expect(agesFace.ok).toBe(true);
    if (!agesFace.ok) return;
    const starState = await agesFace.value.of({ address: placeKey({ galaxy, star }), moment: 0n });
    expect(starState.ok).toBe(true);
    if (!starState.ok) return;
    const bodies = starState.value.system!.system.bodies;

    const mineralsFace = await take('minerals');
    expect(mineralsFace.ok).toBe(true);
    if (!mineralsFace.ok) return;

    const airless = bodies.find(b => b.kind !== 'star' && b.make !== 'giant' && b.make !== 'neptune' && b.air <= 0);
    expect(airless).toBeDefined();
    if (airless) {
      const airlessAddr = placeKey({ galaxy, star, body: airless.id });
      const opened = await mineralsFace.value.of({ address: airlessAddr, moment: 0n });
      expect(opened.ok).toBe(true);
      if (opened.ok) {
        const a = opened.value.at({ direction: [1, 0, 0], cellM: 10e3 });
        const b = opened.value.at({ direction: [0, 1, 0], cellM: 10e3 });
        const aAgain = opened.value.at({ direction: [1, 0, 0], cellM: 10e3 });
        expect(a.ok && b.ok && aAgain.ok).toBe(true);
        if (a.ok && aAgain.ok) {
          expect(aAgain.value).toEqual(a.value);
          expect(totalMass(a.value.elements)).toBeCloseTo(1, 5);
          expect(a.value.formation.cellM).toBe(10e3);
        }

        const feField = groundMineralFields.find(f => f.id === 'ground.localFe')!;
        const fromFe = await feField.from!({ address: airlessAddr, moment: 0n }, take);
        expect(fromFe.ok).toBe(true);
        if (fromFe.ok) {
          const val = fromFe.value({ point: { dir: [1, 0, 0] } } as Parameters<typeof fromFe.value>[0]);
          expect(typeof val).toBe('number');
          expect(val as number).toBeGreaterThanOrEqual(0);
        }

        const regimeField = planetMineralFields.find(f => f.id === 'planet.bodyRegime')!;
        const fromRegime = await regimeField.from!({ address: airlessAddr, moment: 0n }, take);
        expect(fromRegime.ok).toBe(true);
        if (fromRegime.ok) {
          expect(fromRegime.value({} as Parameters<typeof fromRegime.value>[0])).toBe(opened.value.profile.regime);
        }
      }
    }

    const giant = bodies.find(b => b.make === 'giant' || b.make === 'neptune');
    if (giant) {
      const giantOpened = await mineralsFace.value.of({ address: placeKey({ galaxy, star, body: giant.id }), moment: 0n });
      expect(giantOpened.ok).toBe(true);
      if (giantOpened.ok) {
        const sample = giantOpened.value.at({ direction: [0, 0, 1], cellM: 50e3 });
        expect(sample.ok).toBe(true);
      }
    }

    const aired = bodies.find(b => b.kind !== 'star' && b.make !== 'giant' && b.make !== 'neptune' && b.air > 0);
    expect(aired).toBeDefined();
    if (aired) {
      const airedAddr = placeKey({ galaxy, star, body: aired.id });
      const withoutClimate = await mineralsFace.value.of({ address: airedAddr, moment: 0n });
      expect(withoutClimate).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'climate', asker: 'minerals' } });

      const takeWithClimate = facesFor([...basePlugs, testClimatePlug], { seed, how: NONE })(reader);
      const faceWithClimate = await takeWithClimate('minerals');
      expect(faceWithClimate.ok).toBe(true);
      if (faceWithClimate.ok) {
        const opened = await faceWithClimate.value.of({ address: airedAddr, moment: 0n });
        expect(opened.ok).toBe(true);
        if (opened.ok) {
          const sample = opened.value.at({ direction: [1, 0, 0], cellM: 10e3 });
          expect(sample.ok).toBe(true);
          if (sample.ok) {
            expect(sample.value.rock.length).toBeGreaterThan(0);
            expect(sample.value.formation.plateEdge).toBeDefined();
          }
        }
      }

      const beforeBirth = await mineralsFace.value.of({ address: airedAddr, moment: starState.value.born! - YEAR_STEPS });
      expect(beforeBirth).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
    }

    const starOnly = await mineralsFace.value.of({ address: placeKey({ galaxy, star }), moment: 0n });
    expect(starOnly).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  });
});

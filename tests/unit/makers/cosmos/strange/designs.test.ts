import { describe, expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import type { FaceName, Take } from '../../../../../src/universe/address/faces';
import { NONE } from '../../../../../src/universe/common';
import { atmosphereOptics, starRgbTint } from '../../../../../src/makers/cosmos/strange/air';
import {
  availableStrangeWorlds,
  FLAGSHIP_IDS,
  STRANGE_WORLDS,
  strangeWorldById,
} from '../../../../../src/makers/cosmos/strange/catalogue';
import { strangeDoctor } from '../../../../../src/makers/cosmos/strange/doctor';
import { buildWorldReading, readStrangeFromFaces } from '../../../../../src/makers/cosmos/strange/face';
import { strangeFields } from '../../../../../src/makers/cosmos/strange/fields';
import {
  coOrbitalStability,
  crumblingTailRateKgS,
  dayNightWindMS,
  metalFrostAltitudeM,
  submoonStability,
  virgaEvaporationFloorM,
} from '../../../../../src/makers/cosmos/strange/laws';
import { sampleShapeSpot, solveFigure, walkSurface } from '../../../../../src/makers/cosmos/strange/shape';
import { strangeVerb } from '../../../../../src/makers/cosmos/strange/verb';

describe('strange-worlds catalogue and records', () => {
  it('holds 30 distinct worlds, gates imagined lands off by default, and explains every world in 3 sentences', () => {
    expect(STRANGE_WORLDS).toHaveLength(30);
    expect(new Set(STRANGE_WORLDS.map(w => w.id)).size).toBe(30);
    expect(FLAGSHIP_IDS).toHaveLength(5);

    const normal = availableStrangeWorlds(0);
    expect(normal.length).toBe(29);
    expect(normal.every(w => !w.imagined)).toBe(true);
    expect(availableStrangeWorlds(1).length).toBe(30);

    const blocked = strangeWorldById('floater-isles', 0);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.kind).toBe('imagined-disabled');

    const allowed = strangeWorldById('floater-isles', 1);
    expect(allowed.ok).toBe(true);

    for (const world of STRANGE_WORLDS) {
      const reading = buildWorldReading(world);
      expect(reading.why).toHaveLength(3);
      for (const sentence of reading.why) expect(sentence.length).toBeGreaterThan(20);
      expect(reading.meanGravityMS2).toBeGreaterThan(0);
      expect(reading.escapeSpeedMS).toBeGreaterThan(0);
      const optics = atmosphereOptics(world);
      expect(optics.rayleighScaleM).toBeGreaterThan(0);
    }
  });

  it('covers metal frost, virga rain, submoon stability, co-orbital stability, crumbling tail, and star RGB tint', () => {
    const frostWorld = strangeWorldById('metal-frost');
    expect(frostWorld.ok).toBe(true);
    if (frostWorld.ok) {
      const alt = metalFrostAltitudeM(frostWorld.value);
      expect(alt).not.toBeNull();
      expect(alt!).toBeGreaterThan(1000);
      expect(alt!).toBeLessThan(8000);
      const virga = virgaEvaporationFloorM(frostWorld.value);
      expect(virga).not.toBeNull();
      expect(virga!).toBeGreaterThan(0);
    }

    const rockWorld = strangeWorldById('rock-vapour');
    expect(rockWorld.ok && dayNightWindMS(rockWorld.value)).toBeGreaterThan(500);

    const sub = strangeWorldById('submoon-cradle');
    expect(sub.ok && submoonStability(sub.value)).toBe(true);

    const trojan = strangeWorldById('trojan-pair');
    expect(trojan.ok && coOrbitalStability(trojan.value)).toBe(true);

    const crumb = strangeWorldById('crumbling-tail');
    expect(crumb.ok && crumblingTailRateKgS(crumb.value)).toBeGreaterThan(1e5);

    const cool = starRgbTint(3050);
    const hot = starRgbTint(11500);
    expect(cool[0]).toBeGreaterThan(cool[2]);
    expect(hot[2]).toBeGreaterThan(hot[0]);
  });
});

describe('non-spherical figures, effective gravity, and surface walking', () => {
  it('solves tidal-egg, fast-spinner, and contact-binary shapes with physically consistent gravity and walking', () => {
    for (const id of ['tidal-egg', 'fast-spinner', 'contact-binary'] as const) {
      const found = strangeWorldById(id);
      expect(found.ok).toBe(true);
      if (!found.ok) continue;
      const world = found.value;
      const figure = solveFigure(world.shape);
      expect(figure.kind).toBe(id === 'fast-spinner' ? 'oblate' : id);
      expect(figure.flattening).toBeGreaterThan(0.05);

      const walk = walkSurface(world, 85, 0, 0, 0, 12);
      expect(walk.ok).toBe(true);
      if (!walk.ok) continue;
      expect(walk.value.steps).toHaveLength(13);
      expect(walk.value.maxGravityMS2).toBeGreaterThan(walk.value.minGravityMS2);
      expect(walk.value.maxRadiusDeltaM).toBeGreaterThan(50_000);
      expect(walk.value.totalDistanceM).toBeGreaterThan(1_000_000);
      for (const step of walk.value.steps) {
        expect(Number.isFinite(step.effectiveGravityMS2)).toBe(true);
        expect(Number.isFinite(step.localPressurePa)).toBe(true);
        expect(step.localPressurePa).toBeGreaterThan(1);
      }
    }

    const spinner = strangeWorldById('fast-spinner');
    if (spinner.ok) {
      const pole = sampleShapeSpot(spinner.value, [0, 0, 1]);
      const eq = sampleShapeSpot(spinner.value, [1, 0, 0]);
      expect(pole.ok && eq.ok).toBe(true);
      if (pole.ok && eq.ok) {
        expect(pole.value.effectiveGravityMS2).toBeGreaterThan(eq.value.effectiveGravityMS2 * 1.2);
        expect(eq.value.localScaleHeightM).toBeGreaterThan(pole.value.localScaleHeightM * 1.2);
      }
    }
  });
});

describe('face reader, verb, doctor, and fields', () => {
  const emptyTake: Take = async <K extends FaceName>(name: K) =>
    failed({ kind: 'not-in-yet', face: name, asker: 'strange-worlds' } as const);

  it('reports part-not-in-yet honestly when no upstream faces exist', async () => {
    const read = await readStrangeFromFaces(
      { address: '10/273/448/247/0>8/12/3/0/17>A1', moment: 0n },
      17,
      emptyTake,
    );
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.error.kind).toBe('part-not-in-yet');
  });

  it('combines upstream interior face with missing-face notices', async () => {
    const mockTake = (async <K extends FaceName>(name: K) => {
      if (name === 'interior') {
        return succeeded({
          of: async () => succeeded({
            id: 'A1',
            seed: 9,
            faceSeed: 9,
            bodyClass: 'rocky',
            massKg: 6e24,
            ageGyr: 4.5,
            spinPeriodS: 10800,
            surfaceWarmthK: 310,
            surfacePressurePa: 2e5,
            shape: {
              meanRadiusM: 6.3e6,
              equatorialRadiusM: 7.1e6,
              polarRadiusM: 5.5e6,
              flattening: 0.22,
              momentOfInertiaFactor: 0.33,
              rotationalParameterQ: 0.19,
            },
            heat: {
              radiogenicW: 1e13, primordialCoolingW: 1e13, tidalW: 0, nuclearW: 0,
              coreOutflowW: 1e13, coreAdiabaticW: 5e12, coreBuoyancyFluxWm2: 0.02,
              surfaceOutflowW: 2e13, surfaceFluxWm2: 0.09, tectonicRegime: 'stagnant-lid',
              plateSpeedMmYr: 0, volcanicFluxKm3Yr: 1,
            },
            dynamo: {
              active: true, ancientActive: true, shellKind: 'iron-core',
              innerRadiusM: 1.2e6, outerRadiusM: 3.4e6, meanDensityKgM3: 11000,
              convectivePowerW: 5e12, convectiveVelocityMs: 0.001, rossbyNumber: 0.01,
            },
            zones: [{
              name: 'Diamond layer', innerRadiusM: 3.4e6, outerRadiusM: 6.3e6,
              massShare: 0.68, matter: 'silicate-rock', mineral: 'diamond',
              phase: 'solid', convection: 'conductive', burning: 'none',
              meanDensityKgM3: 3500, electricalConductivitySm: 1e-3,
              elements: {} as never,
            }],
            grid: {} as never,
          }),
        });
      }
      return failed({ kind: 'not-in-yet', face: name, asker: 'strange-worlds' } as const);
    }) as unknown as Take;

    const read = await readStrangeFromFaces(
      { address: '10/273/448/247/0>8/12/3/0/17>A1', moment: 0n },
      17,
      mockTake,
    );
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.value.record.chemistry).toBe('carbon');
      expect(read.value.figure.kind).toBe('oblate');
      expect(read.value.facesUsed).toEqual(['interior']);
      expect(read.value.missing.length).toBe(6);
      expect(read.value.why).toHaveLength(3);
    }
  });

  it('answers strange list, world, why, walk, check, doctor, and fields', async () => {
    const baseAsk = { flags: {}, seed: 1, how: NONE, moment: 0n, address: null, take: emptyTake };
    const list = await strangeVerb({ ...baseAsk, args: ['list'] });
    expect(list.ok).toBe(true);
    const check = await strangeVerb({ ...baseAsk, args: ['check'] });
    expect(check.ok && (check.value as { allOk: boolean }).allOk).toBe(true);
    const walk = await strangeVerb({ ...baseAsk, args: ['walk', 'contact-binary', '80', '0', '0', '90'] });
    expect(walk.ok).toBe(true);
    const why = await strangeVerb({ ...baseAsk, args: ['why', 'salt-stairs'] });
    expect(why.ok).toBe(true);
    const doc = await strangeDoctor({ seed: 1, address: null, moment: 0n, how: NONE }, emptyTake);
    expect(doc.state).toBe('healthy');
    expect(doc.says).toContain('29 of 30');
    const imaginedHow = { ...NONE, systems: { 'strange-body.imaginedLand': 1 } };
    const docOn = await strangeDoctor({ seed: 1, address: null, moment: 0n, how: imaginedHow }, emptyTake);
    expect(docOn.says).toContain('30 of 30');
    const imaginedWorld = await strangeVerb({ ...baseAsk, how: imaginedHow, args: ['world', 'floater-isles'] });
    expect(imaginedWorld.ok).toBe(true);
    expect(strangeFields.length).toBeGreaterThanOrEqual(6);
  });
});

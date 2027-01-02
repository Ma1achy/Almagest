import { describe, expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import rockWallPlug from '../../../../../src/kinds/land/rock-wall/plug';
import { plugCards } from '../../../../../src/core/plugs/cards';
import type { Take } from '../../../../../src/universe/address/faces';

function makeTake(missingFace?: string): Take {
  return (async (face: string) => {
    if (face === missingFace) return failed({ kind: 'not-in-yet', face, asker: 'rock-wall' });
    const wrap = <T>(value: T) => succeeded({ of: async () => succeeded(value) });
    if (face === 'ground') {
      return wrap({
        radiusM: 6_371_000,
        at: () => succeeded({
          reliefM: 42,
          figureRiseM: 0,
          normal: [0.7, 0.1, 0.707] as [number, number, number],
          rockId: 'basalt',
          looseM: 0.3,
          incisionM: 65,
          flowM3S: 2.5,
        }),
      });
    }
    if (face === 'crust') {
      return wrap({
        at: () => succeeded({
          edge: 'spreading',
          edgeM: 18_000,
          heatWm2: 0.23,
          crustMyr: 22,
          continental: false,
          driftMS: [0.02, 0, 0] as [number, number, number],
          nearVent: true,
        }),
      });
    }
    if (face === 'substances') {
      return wrap({
        at: () => succeeded({
          recipe: {} as never,
          sound: {} as never,
          wet: 0.5,
          kelvin: 282,
          age: 0.3,
          why: 'columnar volcanic wall',
          minerals: { basalt: 0.9, albite: 0.06, calcite: 0.04 },
        }),
      });
    }
    if (face === 'climate') {
      return wrap({
        sky: {} as never,
        forcing: {} as never,
        at: () => succeeded({
          kelvin: 282,
          annualRainMYr: 1.25,
          snowCover: 0,
          isSea: true,
          windSpeedMS: 9,
          soilWetness: 0.4,
        }),
      });
    }
    if (face === 'weather') {
      return wrap({
        at: () => succeeded({
          relativeHumidity: 0.78,
          sky: { precipitation: { groundRateMmH: 1.1, kind: 'rain' } },
        }),
      });
    }
    return failed({ kind: 'not-in-yet', face, asker: 'rock-wall' });
  }) as unknown as Take;
}

describe('rock-wall plug, verb, field, view, and doctor', () => {
  it('registers automatically in plugCards with view, field, verb, and reads', () => {
    expect(plugCards.some(card => card.id === 'rock-wall')).toBe(true);
    expect(rockWallPlug.reads).toEqual(['ground', 'crust', 'substances', 'climate', 'weather']);
    expect(rockWallPlug.views?.[0]?.id).toBe('rock-faces');
    expect(rockWallPlug.verbs?.[0]?.name).toBe('rock-wall');
  });

  it('answers proof, at, why, and scree actions and fails cleanly on bad args or missing faces', async () => {
    const verb = rockWallPlug.verbs![0]!;
    const baseAsk = {
      flags: {},
      seed: 42,
      how: {} as never,
      moment: 0n,
      address: '10/1/2/3/0>4/5/6/0/1>A1',
      take: makeTake(),
    };

    const proof = await verb.answer({ ...baseAsk, args: ['proof', '42'] });
    expect(proof.ok).toBe(true);
    if (proof.ok) {
      const payload = proof.value as { landforms: Array<{ id: string; scaleLadder: Array<{ cellM: number; coarseUnderFineHolds: boolean }> }> };
      expect(payload.landforms.map(x => x.id)).toEqual(['sea-cliff', 'basalt-wall', 'canyon-side', 'folded-mountain', 'granite-face']);
      for (const form of payload.landforms) {
        expect(form.scaleLadder[0]!.cellM).toBe(0.01);
        expect(form.scaleLadder.at(-1)!.cellM).toBe(5000);
        expect(form.scaleLadder.every(step => step.coarseUnderFineHolds)).toBe(true);
      }
    }

    const atRes = await verb.answer({ ...baseAsk, args: ['at', '10/1/2/3/0>4/5/6/0/1>A1', '1', '0', '0', '0.1'], flags: { why: 'yes' } });
    expect(atRes.ok).toBe(true);
    if (atRes.ok) {
      const payload = atRes.value as { profileId: string; columnWidthM: number; causes: unknown[] };
      expect(payload.profileId).toBe('basalt');
      expect(payload.columnWidthM).toBeGreaterThan(0.25);
      expect(payload.causes.length).toBeGreaterThanOrEqual(6);
    }

    const whyRes = await verb.answer({ ...baseAsk, args: ['why', '10/1/2/3/0>4/5/6/0/1>A1', '1', '0', '0', '0.5'] });
    expect(whyRes.ok).toBe(true);

    const screeRes = await verb.answer({ ...baseAsk, args: ['scree', '10/1/2/3/0>4/5/6/0/1>A1', '1', '0', '0', '0.1'] });
    expect(screeRes.ok).toBe(true);

    const badUsage = await verb.answer({ ...baseAsk, args: ['at', '10/1/2/3/0>4/5/6/0/1>A1', '0', '0', '0', '-2'] });
    expect(badUsage.ok).toBe(false);
    if (!badUsage.ok) expect(badUsage.error.kind).toBe('usage');

    const missingFace = await verb.answer({ ...baseAsk, take: makeTake('climate'), args: ['at', '10/1/2/3/0>4/5/6/0/1>A1', '1', '0', '0', '0.5'] });
    expect(missingFace.ok).toBe(false);
    if (!missingFace.ok) expect(missingFace.error.kind).toBe('not-in-yet');
  });

  it('opens the rockWallCliffField via faces and reports healthy or late in doctor', async () => {
    const fields = await rockWallPlug.fields!.open();
    expect(fields.length).toBe(1);
    const field = fields[0]!;
    expect(field.id).toBe('ground.rockWallRelief');

    const opened = await field.from!({ address: '10/1/2/3/0>4/5/6/0/1>A1', moment: 0n }, makeTake());
    expect(opened.ok).toBe(true);
    if (opened.ok) {
      const val = opened.value({ point: { dir: [1, 0, 0], altitudeM: 12, groundLevel: 14 } } as never);
      expect(typeof val).toBe('number');
      expect(Number.isFinite(val)).toBe(true);
    }

    const missingField = await field.from!({ address: '10/1/2/3/0>4/5/6/0/1>A1', moment: 0n }, makeTake('crust'));
    expect(missingField.ok).toBe(false);

    const healthy = await rockWallPlug.doctor!({ seed: 42, address: '10/1/2/3/0>4/5/6/0/1>A1', moment: 0n, how: {} as never }, makeTake());
    expect(healthy?.state).toBe('healthy');

    const late = await rockWallPlug.doctor!({ seed: 42, address: '10/1/2/3/0>4/5/6/0/1>A1', moment: 0n, how: {} as never }, makeTake('weather'));
    expect(late?.state).toBe('late');
  });
});

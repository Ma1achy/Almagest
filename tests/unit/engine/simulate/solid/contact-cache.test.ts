import { expect, it } from 'vitest';
import { profileMs } from '../../../../../src/core/tape/profile';
import { succeeded } from '../../../../../src/core/result';
import type { SolidItemAt } from '../../../../../src/engine/run/things/solid';
import type { ContactGround } from '../../../../../src/engine/simulate/solid/gives';
import { openContact } from '../../../../../src/engine/simulate/solid/face';
import { STEP_SECONDS, STILL, visitor } from '../../../../../src/engine/simulate/solid/visitor';
import type { WaterReading } from '../../../../../src/makers/land/waters/face';
import type { Faces, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const radiusM = 1000;
const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
const deckDate = steps(1);
const pitDate = steps(2);

function footing(dry = false) {
  let opened = 0, version = 0, nearby = 0, waterOpens = 0;
  const readWater: bigint[] = [];
  const readDeck: bigint[] = [];
  const heightsRead: number[] = [];
  let dates: bigint[] = [];
  const deck = { p: new Float32Array(), f: new Uint32Array(), cones: Float32Array.of(0, 0, 0, 0, 0, 1, 0.5, 0.5) };
  const faces: Pick<Faces, 'things' | 'waters' | 'changes'> = {
    changes: { of: async () => succeeded({ state: String(version), version, records: [], tileDates: dates, value: () => undefined, tile: () => undefined }) },
    waters: { of: async ({ moment }) => { waterOpens++; return succeeded({ at: () => {
      readWater.push(moment);
      return succeeded({
        surfacePresent: moment >= pitDate,
        surfaceLevelM: moment >= pitDate ? 4 : 0,
        flowVectorBodyMS: [0, 0, 0],
      } as WaterReading);
    } }); } },
    things: { of: async ({ moment: openedAt }) => {
      opened++;
      const heightM = dates.some(date => date <= openedAt) ? -3 : 0;
      const contactGround: ContactGround = {
          ...dry && { dry: true as const },
          relief: {
            radiusM, most: 0, least: -3, top: () => 0,
            heights: (_face, _level, x, _y, n) => { heightsRead.push(x); return new Float64Array((n + 1) ** 2).fill(heightM); },
          },
          nearby: () => { nearby++; return succeeded({ groups: [], caves: [] }); },
      };
      return succeeded({
        near: () => succeeded([]),
        ground: { radiusM, at: spot => succeeded({ reliefM: heightM, figureRiseM: 0, normal: spot.direction, rockId: 'rock', looseM: 0 }), contactGround },
        solids: (_at, _reach, moment = openedAt) => {
          readDeck.push(moment);
          const poseAt = (at: bigint): Pick<SolidItemAt, 'atM' | 'basis'> => ({
            atM: [at >= deckDate ? 1 : -1, 0, radiusM + 1],
            basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
          });
          return succeeded([{ name: 'deck', what: 'deck', ...poseAt(moment), poseAt, mesh: deck,
            size: 1, pieces: [{ name: 'deck', part: 0 }] }]);
        },
      });
    } },
  };
  const take = (async (name: keyof typeof faces) => succeeded(faces[name])) as Take;
  return { open: () => openContact(take), readWater, readDeck, heightsRead, opens: () => opened, waterOpens: () => waterOpens, nearby: () => nearby,
    dig: (date: bigint) => { dates = [date]; version++; } };
}

it('opens 100 strides over one place once and checks water and moving solids every stride', async () => {
  const input = footing();
  const place = await input.open();
  const face = valueOf(await place.of({ address, moment: 0n }));
  const started = profileMs();
  let who = visitor([0, 0, radiusM + 1.7], [1, 0, 0]);
  const expected = [];
  for (let stride = 0; stride < 100; stride++) {
    const moment = steps(stride * STEP_SECONDS);
    expected.push(moment);
    const contact = stride === 0 ? face : valueOf(await place.of({ address, moment }));
    who = valueOf(contact.step(who, { ...STILL, ahead: 1 }, 9.81));
  }
  const warmMs = (profileMs() - started) / 100;
  expect(input.opens()).toBe(1);
  expect(input.nearby()).toBe(1);
  expect(input.readWater).toEqual(expected);
  expect(input.readDeck).toEqual(expected);
  expect(input.heightsRead.length).toBeGreaterThan(1);

  const cold = footing();
  const coldStart = profileMs();
  let fresh = visitor([0, 0, radiusM + 1.7], [1, 0, 0]);
  for (const moment of expected) {
    const contact = valueOf(await (await cold.open()).of({ address, moment }));
    fresh = valueOf(contact.step(fresh, { ...STILL, ahead: 1 }, 9.81));
  }
  const coldMs = (profileMs() - coldStart) / 100;
  const sumStart = profileMs();
  let sum = 0;
  for (let i = 1; i <= 100_000; i++) sum += i;
  const sumMs = profileMs() - sumStart;
  expect(sum).toBe(5_000_050_000);
  expect(cold.opens()).toBe(100);
  expect(fresh.eye).toEqual(who.eye);
  console.log({ coldMs, warmMs, sumMs });
});

it('feels a just-dug pit, a rising tide and a moved deck at the requested instant', async () => {
  const input = footing();
  const place = await input.open();
  const read = async (moment: bigint) => valueOf(await place.of({ address, moment }));
  const down = (contact: Awaited<ReturnType<typeof read>>) => valueOf(contact.sweep([0, 0, radiusM + 2], [0, 0, -8], 0));
  const atDeck = (contact: Awaited<ReturnType<typeof read>>, x: number) => valueOf(contact.sweep([x, 0, radiusM + 4], [0, 0, -9], 0));
  const before = await read(pitDate - 1n);
  expect(down(before)?.atM[2]).toBeCloseTo(radiusM);
  expect(atDeck(await read(deckDate - 1n), -1)?.what).toBe('deck');
  await read(pitDate);
  input.dig(pitDate);
  const after = await read(pitDate);
  expect(down(after)?.atM[2]).toBeCloseTo(radiusM - 3);
  expect(atDeck(after, 1)?.what).toBe('deck');
  expect(atDeck(after, -1)?.what).toBe('ground');
  const who = visitor([0, 0, radiusM + 1.7], [1, 0, 0]);
  expect(valueOf(before.step(who, STILL, 9.81)).swims).toBe(false);
  expect(valueOf(after.step(who, STILL, 9.81)).swims).toBe(true);
  expect(down(await read(pitDate - 1n))?.atM[2]).toBeCloseTo(radiusM);
  expect(input.opens()).toBe(3);
});

it('loads one block in the direction of the next stride and none while standing', async () => {
  const { warmAhead } = await import('../../../../../src/engine/simulate/solid/ground/ahead');
  const { Ground } = await import('../../../../../src/engine/simulate/solid/ground/triangles');
  const { unit } = await import('../../../../../src/core/math/vec');
  let checked = 0;
  const ground = new Ground({ radiusM, least: 0, most: 0, top: () => 0,
    uncertainM: () => { checked++; return 0; },
    heights: (_face, _level, _x, _y, n) => new Float64Array((n + 1) ** 2) });
  const who = visitor([0, 0, radiusM], [1, 0, 0]);
  const ahead = unit([ground.side * ground.cellM, 0, radiusM]);
  const behind = unit([-ground.side * ground.cellM, 0, radiusM]);
  warmAhead(ground, who, STILL);
  expect(ground.made).toBe(0);
  warmAhead(ground, who, { ...STILL, ahead: 1 });
  expect(ground.made).toBe(1);
  warmAhead(ground, who, { ...STILL, ahead: 1 });
  expect(checked).toBe(1);
  ground.height(ahead);
  expect(ground.made).toBe(1);
  ground.height(behind);
  expect(ground.made).toBe(2);
});

it('carries a visitor standing on a moving placement', async () => {
  const place = await footing().open();
  const contact = valueOf(await place.of({ address, moment: deckDate }));
  const who = visitor([-1, 0, radiusM + 4.2], [1, 0, 0]);
  who.on = true;
  who.mover = 'deck';
  const carried = valueOf(contact.step(who, STILL, 9.81));
  expect(carried.eye[0]).toBeCloseTo(1, 3);
});

it('uses solid ground on a dry world without asking a planetary water face', async () => {
  const input = footing(true);
  const face = await input.open();
  const contact = valueOf(await face.of({ address, moment: 0n }));
  const who = visitor([0, 0, radiusM + 1.7], [1, 0, 0]);
  expect(valueOf(contact.step(who, STILL, 9.81)).swims).toBe(false);
  expect(contact.waterAt({ direction: [0, 0, 1], cellM: 1 })).toMatchObject({
    ok: false, error: { kind: 'nothing-there', address, what: 'surface liquid' },
  });
  expect(input.waterOpens()).toBe(0);
});

it('uses one worker water reading in a footprint and clock tick, then reads again on motion or a new tick', async () => {
  const { waterJobs, waterUnderfoot } = await import('../../../../../src/engine/simulate/solid/underfoot');
  const { NONE } = await import('../../../../../src/universe/common');
  const { Jobs } = await import('../../../../../src/engine/run/jobs/queue');
  const moments: bigint[] = [];
  const water = waterJobs(() => (async () => succeeded({ async of({ moment }: { moment: bigint }) {
    moments.push(moment);
    return succeeded({ at: () => succeeded({ surfacePresent: true, surfaceLevelM: 3, flowVectorBodyMS: [1, 0, 0] }) });
  } })) as Take)[0]!.jobs.underfoot;
  const jobs = new Jobs({ size: 1, stop() {}, async run(_, name, data) {
    expect(name).toBe('underfoot');
    return water.run(data as Parameters<typeof water.run>[0]);
  } });
  const sample = waterUnderfoot(() => jobs, { seed: 1, how: NONE });
  const read = (s: number, x = 0) => sample({ address, moment: steps(s) }, visitor([x, 0, radiusM], [1, 0, 0]));
  expect(await read(0)).toMatchObject({ ok: true, value: { surfaceLevelM: 3 } });
  await read(STEP_SECONDS);
  expect(moments).toEqual([0n]);
  await read(STEP_SECONDS, 1);
  await read(1, 1);
  expect(moments).toEqual([0n, 0n, steps(1)]);
  jobs.stop();
});

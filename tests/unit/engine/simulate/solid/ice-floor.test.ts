import { expect, it } from 'vitest';
import { iceCarriesKg } from '../../../../../src/core/physics/matter/ice-bearing';
import { failed, succeeded } from '../../../../../src/core/result';
import type { Things } from '../../../../../src/engine/run/things/gives';
import { openContact } from '../../../../../src/engine/simulate/solid/face';
import type { ContactGround } from '../../../../../src/engine/simulate/solid/gives';
import { STAND, STILL, visitor, type Visitor } from '../../../../../src/engine/simulate/solid/visitor';
import type { WaterReading } from '../../../../../src/makers/land/waters/face';
import type { Waters } from '../../../../../src/makers/land/waters/gives';
import type { Face, Faces, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';

const asked = { address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' }), moment: 0n };
const radiusM = 1e5, bedM = -40, gravityMS2 = 9.81;

async function over(ice: (eastM: number) => number) {
  const contactGround: ContactGround = {
    relief: { radiusM, most: bedM, least: bedM, top: () => bedM, heights: (_face, _level, _x, _y, n) => new Float64Array((n + 1) ** 2).fill(bedM) },
    nearby: () => succeeded({ groups: [], caves: [] }),
  };
  const ground = { radiusM, contactGround, at: () => failed({ kind: 'part-not-in-yet', what: 'ground' } as const) };
  const faces = {
    things: { of: async () => succeeded({ ground, near: () => succeeded([]), solids: () => succeeded([]) }) } as unknown as Face<Things>,
    changes: { of: async () => succeeded({ state: 'as made', version: 0, records: [], value: () => undefined, tile: () => undefined }) } as Faces['changes'],
    waters: { of: async () => succeeded({ at: ({ direction }: { direction: readonly number[] }) => {
      const iceThicknessM = ice(direction[0]! * radiusM), iceCoverShare = iceThicknessM > 0 ? 1 : 0;
      return succeeded({ surfacePresent: true, surfaceLevelM: 0, stillLevelM: 0, flowVectorBodyMS: [0, 0, 0], iceThicknessM, iceCoverShare, iceGrip: 0.12,
        iceCarriesKg: iceCarriesKg(iceThicknessM, iceCoverShare, gravityMS2) } as unknown as WaterReading);
    } }) } as unknown as Face<Waters>,
  };
  const face = await openContact((async (name: keyof typeof faces) => succeeded(faces[name])) as Take);
  const contact = await face.of(asked);
  if (!contact.ok) expect.fail(JSON.stringify(contact.error));
  return contact.value;
}

async function after(ice: (eastM: number) => number, who: Visitor, seconds: number, ahead = 0) {
  const contact = await over(ice);
  let now = who;
  for (let n = 0; n < seconds * 120; n++) {
    const next = contact.step(now, { ...STILL, ahead }, gravityMS2);
    if (!next.ok) expect.fail(JSON.stringify(next.error));
    now = next.value;
  }
  return now;
}
const stood = (heightM = STAND + 0.3, eastM = 0) => visitor([eastM, 0, radiusM + heightM], [1, 0, 0]);
const heightOf = (who: Visitor) => Math.hypot(...who.eye) - radiusM;

it('stands on thick ice at the level of the sea and walks over it', async () => {
  const still = await after(() => 0.3, stood(), 2);
  expect(still).toMatchObject({ on: true, swims: false, stands: 'ice' });
  expect(heightOf(still)).toBeCloseTo(STAND, 1);
  const walked = await after(() => 0.3, stood(), 8, 1);
  expect(walked.on).toBe(true);
  expect(walked.eye[0]).toBeGreaterThan(3);
  expect(heightOf(walked)).toBeCloseTo(STAND, 1);
});

it('falls through ice too thin for a person, and walks off the edge of the sheet into the lead', async () => {
  expect(await after(() => 0.03, stood(), 3)).toMatchObject({ on: false, swims: true });
  const off = await after(eastM => eastM < 2 ? 0.3 : 0, stood(), 12, 1);
  expect(off.eye[0]).toBeGreaterThan(2);
  expect(off.swims).toBe(true);
});

it('keeps a diver under the sheet', async () => {
  const under = await after(() => 0.3, visitor([0, 0, radiusM - 5], [1, 0, 0]), 10);
  expect(heightOf(under)).toBeLessThan(-0.3);
});

it('stops a light body on the ice and lets one too heavy for it through', async () => {
  const contact = await over(() => 0.1), up: [number, number, number] = [0, 0, 1];
  const down = (massKg: number) => contact.sweepBody([0, 0, radiusM + 1], [0, 0, -2], { r: 0.2, tall: 0, up, massKg });
  expect(down(200)).toMatchObject({ ok: true, value: { what: 'ice' } });
  expect(down(1800)).toEqual(succeeded(null));
});

import { beforeAll, expect, it, vi } from 'vitest';
import { visit } from '../../visit';
import { BareSteer } from '../../../../../src/app/flight/steer';
import { magnitude, sub, type Vector3 } from '../../../../../src/core/math/vec';
import { convert, type Frame } from '../../../../../src/core/physics/frames/coordinates';
import { cameraPlace } from '../../../../../src/engine/render/camera/flight/state';
import { goToPlace } from '../../../../../src/ui/flight/moves.dev';
import { STILL } from '../../../../../src/ui/controls/pilot';
import { Approach, legsTo, smallNamed, type Leg } from '../../../../../src/ui/flight/small.dev';
import { askSmall } from '../../../../../src/session/deep-field/small/ask';
import { commonIn } from '../../../../../src/universe/common';
import { seedOf } from '../../../../../src/core/random/universe';
import { addressOfVisit } from '../../../../../src/session/inquiry/visit-address';
import type { BareSession } from '../../../../../src/session';
import type { Plug } from '../../../../../src/session/plug/contract';

// The headless visit runs no star worker: read a star here, as a process without workers does
vi.mock('../../../../../src/search/distance/service', async original => ({
  ...await original<typeof import('../../../../../src/search/distance/service')>(),
  readStar: (await import('../../../../../src/search/distance/addressed')).starAtAddress,
}));

// The first star of universe 1, searched from the galaxy's middle outwards, with a belt, a comet and a ringed world
const STAR = { seed: 5240469955515625, in: [0, 0, 0, 0, 14084] as const };

let session: BareSession, names: { block: string; ring: string; comet: string; free: string };
let turn: () => Promise<void>;

const listed = async (action: readonly string[]) => {
  const travel = session.travel!, { take } = await session.faces();
  const told = await askSmall({ args: action, flags: {}, seed: seedOf(travel.obs), how: commonIn(travel.obs), moment: session.clock.now,
    address: addressOfVisit(session), take: take({ id: 'proof', name: 'Proof', ticket: 'small-bodies', reads: ['ages', 'small-bodies'] } satisfies Plug) });
  if (!told.ok) throw Error(JSON.stringify(told.error));
  return told.value as Record<string, any>;
};

beforeAll(async () => {
  const page = await visit({ at: null, seed: 1 });
  session = page.session;
  turn = page.turn;
  await page.settle();
  const travel = await session.visit();
  await page.settle();
  const star = [...travel.stars.nearestFirst([0, 0, 0], 2000)].find(star => star.seed === STAR.seed)!;
  travel.stars.open(travel.stars.withElements({ ...star, mass: 1, star: true }));
  // source: session/visit.ts, its hands answer only while the page turns
  let isReady = false;
  void travel.stars.ready.then(() => { isReady = true; });
  while (!isReady) await page.turn();
  expect(travel.go('')).toBe(true);
  await page.settle();
  const list = await listed(['list']);
  names = { block: `${list.belts[0].name} ${list.belts[0].count}`, ring: `${list.rings[0].name} ring 1`, comet: list.comets[0].name, free: list.wanderers[0].name };
}, 600_000);

function eyeIn(frame: Frame) {
  return convert(cameraPlace(session.camera, session.flightFrames()), frame).offset;
}

function flown(legs: readonly Leg[]) {
  const travel = session.travel!, approach = new Approach(session, travel, legs), frame = legs.at(-1)!.frame;
  const away = () => Math.min(...legs.filter(leg => leg.frame === frame).map(leg => Math.abs(magnitude(sub(eyeIn(frame), leg.atM(session.clock.now) as Vector3)) - leg.radiusM)));
  let last = eyeIn(frame), height = away(), steps = 0, worst = 0;
  const began = height;
  for (let there = false; !there && steps < 4000; steps++) {
    there = approach.advance(1 / 60);
    const now = eyeIn(frame), moved = magnitude(sub(now, last));
    worst = Math.max(worst, moved / Math.max(height, away()));
    last = now;
    height = away();
  }
  return { steps, worst, began, height };
}

it('finds one of each by name, and flies to it from its star without a cut', async () => {
  for (const [kind, name] of Object.entries(names)) {
    const travel = session.travel!;
    expect(travel.go('')).toBe(true);
    const before = eyeIn(travel.stars.frame!);
    const found = await smallNamed(session, name);
    if (!found?.ok) throw Error(`${kind} ${name}: ${JSON.stringify(found)}`);
    expect(eyeIn(travel.stars.frame!)).toEqual(before);
    const legs = legsTo(travel, found.value), trip = flown(legs), leg = legs.at(-1)!;
    const distanceM = magnitude(sub(eyeIn(leg.frame), leg.atM(session.clock.now) as Vector3));
    expect(distanceM).toBeGreaterThan(found.value.radiusM);
    expect(distanceM).toBeLessThan(6 * found.value.radiusM);
    expect(trip.worst).toBeLessThan(.3);
    expect(session.travel).toBe(travel);
    const why = await listed(['why', found.value.address]);
    expect(why.causes.length).toBeGreaterThan(1);
  }
}, 600_000);

it('goes there by the page’s go, by name', async () => {
  const travel = session.travel!;
  expect(travel.go('')).toBe(true);
  const steer = new BareSteer(session);
  session.uncapped = true;
  const answer = await goToPlace(session, steer, { async turn() { steer.step(STILL, 1 / 60); await turn(); } }, names.block.split(' '), 120, false);
  expect(answer).toMatchObject({ small: { kind: 'belt block', name: names.block } });
}, 600_000);

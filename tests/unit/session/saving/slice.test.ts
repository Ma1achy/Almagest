import { beforeEach, expect, it, vi } from 'vitest';
import { openingSaves, worldDestination, worldQuery } from '../../../../src/app/destination';
import { addressedVisit } from '../../../../src/app/flight/addressed-visit';
import { BareSteer } from '../../../../src/app/flight/steer';
import { keepWhatCame } from '../../../../src/app/flight/came-with';
import { homeWorld } from '../../../../src/app/flight/home';
import { savesOf } from '../../../../src/ui/saving/door';
import { pictureDestination, restorePicture } from '../../../../src/app/picture/door';
import { recovery } from '../../../../src/app/storage/recovery';
import { BareWorld } from '../../../../src/app/world';
import { len, sub } from '../../../../src/core/math/vec';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { readDoorLink } from '../../../../src/names/picture/doors/codec';
import type { UniverseSave } from '../../../../src/names/saving/write';
import { holdEye, readEye } from '../../../../src/session/flight/eye';
import { galaxyIn } from '../../../../src/session/galaxy/frame';
import { BareSession } from '../../../../src/session/index';
import { HOME, HOME_GALAXY_KEY, HOME_SYSTEM_KEY } from '../../../../src/universe/address/home';
import { LEFT } from '../../../../src/ui/saving/left';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { steps } from '../../../../src/universe/time/clock';
import { TODAY } from '../../../../src/universe/time/now';
import { recording } from '../../engine/render/gpu/recording';
import { valueOf } from '../../names/value';

beforeEach(() => { vi.stubGlobal('requestAnimationFrame', (next: (ms: number) => void) => { setTimeout(() => { next(performance.now()); }, 0); return 1; }); });

const REST = { forward: 0, right: 0, up: 0, roll: 0, turn: [0, 0], pan: [0, 0], near: 0, fast: false } as unknown as Parameters<BareSteer['step']>[0];

// source: app/main.ts, the page as it opens, without the frame worker and the device
async function open(kept: Map<string, string>, link?: UniverseSave) {
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  const { shelf } = openingSaves(link ? '?' : '', store), query = worldQuery(link ? '?' : '', shelf);
  const place = link ? pictureDestination(link) : valueOf(worldDestination(query, shelf)), eye = readEye(query.get('eye'));
  const canvas = recording<HTMLCanvasElement>({ addEventListener() {}, removeEventListener() {} });
  const session = new BareSession(canvas, { ...place, time: link?.moment ?? BigInt(query.get('time') ?? 0) }, () => {}, recovery(undefined));
  Object.assign(session.camera, defaultCamera(1280, 720));
  const { frame, params } = valueOf(galaxyIn(openCatalogue({ seed: place.seed }), universeFrame(), HOME, TODAY, undefined, place.how));
  session.orbitIn({ frame, params }, false);
  if (eye) holdEye(session, eye);
  const world = new BareWorld(session, query, store, () => { throw Error('The page is not opened again'); }, eye), steer = new BareSteer(session);
  const turn = async () => {
    await new Promise(done => setTimeout(done, 0));
    steer.step(REST, .05);
    steer.follow();
    session.travel?.syncClock();
    world.step(.05);
  };
  const go = async (address: string, flags = {}) => {
    const went = addressedVisit(session, async () => steer).go({ address, flags, withinS: 60, arrive: true });
    return valueOf(await went);
  };
  const chosen = async (id: string) => {
    expect(steer.go(id)).toBe(true);
    while (steer.flying) await turn();
  };
  const turns = async (n: number) => { for (let i = 0; i < n; i++) await turn(); };
  return { session, world, steer, turn, turns, go, chosen, asked: !!eye };
}
type Page = Awaited<ReturnType<typeof open>>;

function stand({ session, steer }: Page) {
  const travel = session.travel!, at = travel.place().at, ball = travel.sphere(travel.target)!, { at: eye } = session.camera.place!;
  return { address: session.address, target: travel.target, about: steer.about, mode: steer.mode, clock: session.clock.now, frame: eye.frame.id,
    at, radii: len(sub(at, ball.position)) / ball.radiusM };
}

const dated = (page: Page) => vi.waitFor(async () => { await page.turn(); expect(page.session.travel!.stars.scene?.time).toBe(page.session.clock.now); }, 20_000);

async function reopened(kept: Map<string, string>) {
  const page = await open(kept);
  expect(page.asked).toBe(true);
  Object.defineProperty(page.session, 'flat', { value: { answer: { reading: {} }, heldStars: () => [] } });
  await vi.waitFor(async () => { await page.turns(20); expect(page.session.travel?.stars.system).toBeTruthy(); expect(stand(page).target).not.toBe(''); }, 20_000);
  return page;
}

const same = (now: ReturnType<typeof stand>, then: ReturnType<typeof stand>) => {
  const { at, radii, ...rest } = now, { at: thenAt, radii: thenRadii, ...thenRest } = then;
  expect(rest).toEqual(thenRest);
  expect(radii).toBeCloseTo(thenRadii, 9);
  // source: OURS, a place some hundred million kilometres from its star is held to a few steps of a double
  expect(len(sub(at, thenAt))).toBeLessThan(.01);
};

it('comes home to Earth and turns round it, flies to the Moon, to Mars and out to the galaxy, each at the first asking', async () => {
  const page = await open(new Map());
  await page.go('Earth');
  const home = stand(page);
  expect(home).toMatchObject({ address: HOME_GALAXY_KEY, target: 'Earth', about: 'Earth', mode: 'orbit' });
  for (const id of ['Moon', 'Mars']) {
    await page.chosen(id);
    expect(stand(page)).toMatchObject({ target: id, about: id, mode: 'orbit' });
    expect(stand(page).radii).toBeCloseTo(home.radii, 6);
  }
  page.steer.leave();
  while (page.steer.flying) await page.turn();
  expect(page.session.travel).toBeUndefined();
  expect(page.session.camera.mode).toBe('orbit');
  await page.go('Mars');
  expect(stand(page)).toMatchObject({ target: 'Mars', about: 'Mars' });
});

it('stays beside its moon when the clock jumps, and a page opened later stands at the same place and clock', async () => {
  const kept = new Map<string, string>(), page = await open(kept);
  await page.go('Earth');
  await page.chosen('Moon');
  const { radii } = stand(page);
  for (const seconds of [4e4, 3e8]) {
    page.session.clock.now = steps(seconds);
    await dated(page);
    await page.turns(5);
    expect(stand(page).radii).toBeCloseTo(radii, 6);
  }
  valueOf(page.world.keep());
  const later = await reopened(kept);
  same(stand(later), stand(page));
});

it('keeps the save of a star that cannot be shown until the visitor goes somewhere', async () => {
  const kept = new Map<string, string>(), page = await open(kept);
  await page.go('Mars');
  // source: OURS, a date before the universe began
  page.session.clock.now = steps(-5e17);
  valueOf(page.world.keep());
  const left = kept.get(LEFT)!, later = await open(kept);
  Object.defineProperty(later.session, 'flat', { value: { answer: { reading: {} }, heldStars: () => [] } });
  await vi.waitFor(async () => { await later.turns(20); expect(later.session.unreached).toBeDefined(); }, 20_000);
  expect(later.session.unreached!.says).toBe('The star of the saved place cannot be shown at this date. Your save stays as it was');
  expect(later.session.travel).toBeUndefined();
  valueOf(later.world.keep());
  expect(kept.get(LEFT)).toBe(left);
  expect(new URLSearchParams(later.world.saved().hash).get('eye')).toBe(new URLSearchParams(later.world.shelf.left!.view.hash).get('eye'));
  later.steer.step({ ...REST, forward: 1 }, .05);
  expect(later.session.unreached).toBeUndefined();
  valueOf(later.world.keep());
  expect(kept.get(LEFT)).not.toBe(left);
});

it('opens a link at the same place, clock and edits', async () => {
  const page = await open(new Map());
  await page.go('Mars');
  page.session.clock.now = steps(3e8);
  await dated(page);
  const changes = await page.session.keeping();
  page.session.travel!.stars.edit({ 'Mars.name': 'Ares' });
  page.session.changesMoved();
  await page.turns(5);
  const { save } = valueOf(readDoorLink(changes.shareLink())), other = await open(new Map(), save);
  valueOf(await restorePicture(other.session, save));
  await other.turns(20);
  same(stand(other), stand(page));
  expect(other.session.travel!.stars.system!.bodies.find(body => body.id === 'Mars')!.name).toBe('Ares');

  const given = await other.session.keeping();
  expect(given.store.looking).not.toBeNull();
  expect(given.store.size).toBe(0);
  savesOf.set(other.session, other.world);
  other.world.shelf.list = [];
  valueOf(await keepWhatCame(other.session));
  const [made] = other.world.shelf.list, own = (await other.session.keeping()).store;
  expect(other.world.madeHere()).toBe(made);
  expect([own.looking, own.size]).toEqual([null, 1]);
  expect(other.session.travel!.stars.system!.bodies.find(body => body.id === 'Mars')!.name).toBe('Ares');
  expect((await keepWhatCame(other.session)).ok).toBe(false);
});

it('offers the world that a universe opened with as the way home', async () => {
  const page = await open(new Map());
  expect(homeWorld(page.session)(false)).toEqual({ address: HOME_SYSTEM_KEY + '>Earth', name: 'Earth' });
  await page.go('Mars');
  const plain = homeWorld({ obs: { universeSeed: 1 }, travel: page.session.travel } as unknown as BareSession);
  expect(plain(false)).toBeUndefined();
  expect(plain(true)).toEqual({ address: HOME_SYSTEM_KEY + '>Mars', name: 'Mars' });
  page.session.travel!.choose('Moon');
  expect(plain(true)!.name).toBe('Mars');
});

import { describe, expect, it } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import type { Metres } from '../../../../src/core/units';
import { inCell } from '../../../../src/engine/run/things/place';
import type { ThingGround } from '../../../../src/engine/run/things/gives';
import type { AnyKind } from '../../../../src/engine/run/things/kind';
import { openContact } from '../../../../src/engine/simulate/solid/face';
import type { ContactGround } from '../../../../src/engine/simulate/solid/gives';
import { openSound } from '../../../../src/engine/sound/addressed';
import { Listener } from '../../../../src/engine/sound/around/scene';
import { powerOf } from '../../../../src/engine/sound/emit';
import { PageSound } from '../../../../src/engine/sound/page';
import type { Doors } from '../../../../src/engine/sound/stage';
import type { WorkletCommand } from '../../../../src/engine/sound/mix/protocol';
import type { GroundMeasurements } from '../../../../src/kinds/land/planet/land/ground/face';
import type { Ground } from '../../../../src/kinds/land/planet/land/ground/gives';
import { template } from '../../../../src/kinds/shared/template/world';
import { addressKey } from '../../../../src/names/change/address';
import { changesFace } from '../../../../src/names/change/face';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { openThings } from '../../../../src/session/things/face';
import type { Face } from '../../../../src/universe/address/faces';
import { HOME } from '../../../../src/universe/address/home';
import { placeKey, WHOLE_UNIVERSE } from '../../../../src/universe/address/place-key';
import { NONE } from '../../../../src/universe/common';
import { around, RADIUS_M, walker } from '../../engine/sound/scape';
import { standIns } from '../../names/stand-in';

const MOMENT = 10n;
const STAR_IN = [8, 12, 3, 0, 17] as const;
const BODY_ADDR = placeKey({ galaxy: '10/273/448/247/0', star: STAR_IN, body: 'A1' });
const UNIVERSE = { seed: 7, how: NONE };

const kind: AnyKind = {
  ...template,
  id: 'test-trunk',
  wanted: () => ({}),
  reachM: () => 2,
  heightM: () => 3,
  levels: [
    { error: () => ({ lengthM: 2, light: 0 }), bytes: () => 0, corners: 3 },
    { error: () => ({ lengthM: 0, light: 0 }), bytes: () => 0, corners: 3 },
  ],
  place: {
    layers: [{ cellM: 20, reachM: 30 }],
    *items(ctx, cell) {
      const direction = inCell(cell, 0.5, 0.5);
      yield {
        n: 0,
        data: { seed: ctx.seed },
        place: {
          frame: cell.frame,
          offset: [direction[0] * 100, direction[1] * 100, direction[2] * 100],
          turn: [0, 0, 0, 1],
        },
      };
    },
  },
  solid: {
    estimateMs: 1,
    faces: () => ({ p: new Float32Array(), f: new Uint32Array(), cones: Float32Array.of(0, 0, 0, 0, 0, 3, 0.5, 0.5) }),
  },
};

function soundDoors(sent: WorkletCommand[]): Doors {
  return {
    open: async () => succeeded({
      rateHz: 48000,
      send: command => { sent.push(command); },
      wake: async () => succeeded(undefined),
      rest: async () => {},
      close: async () => {},
    }),
    maker: () => ({
      measure: async ({ make, medium, start }) => powerOf(make, medium, start),
      ask: () => {},
      stop: () => {},
    }),
  };
}

async function worldRig(store: UniverseChanges, radiusM = 100) {
  const scape = around({ windMps: 7, rainMmH: 2 });
  const contactGround: ContactGround = {
    dry: true,
    relief: {
      radiusM,
      most: 10 as Metres,
      least: -10 as Metres,
      heights: (_f, _l, _x0, _y0, n) => new Float64Array(n * n),
      top: () => 0,
      cellM: 2,
    },
    nearby: () => succeeded({ groups: [], caves: [] }),
  };
  const ground: Ground & ThingGround & Pick<GroundMeasurements, 'reliefAt'> & { readonly contactGround: ContactGround } = {
    radiusM,
    reliefAt: () => succeeded(0),
    at: () => succeeded({ reliefM: 0, figureRiseM: 0, looseM: 0, rockId: 'granite' } as never),
    thingGround: {
      ground: { body: 'A1', frame: 'ground', gravity: 10, seed: 9, radiusM },
      scene: { time: MOMENT, spheres: [] },
      metresPerUnit: 1,
    },
    contactGround,
  };
  const groundFace: Face<Ground> = { of: async () => succeeded(ground) };
  const changes = changesFace(store);
  const opened: { things?: Awaited<ReturnType<typeof openThings>>; contact?: Awaited<ReturnType<typeof openContact>>; sound?: ReturnType<typeof openSound> } = {};
  const take = standIns({
    ground: groundFace,
    changes,
    waters: { of: async () => scape.waters },
    weather: { of: async () => scape.weather },
    life: { of: async () => scape.life },
    peoples: { of: async () => scape.peoples },
    vehicles: { of: async () => scape.vehicles },
    substances: { of: async () => scape.substances },
    planet: { of: async () => succeeded({ airShares: { o2: 0.21 } }) },
    happenings: { of: async () => failed({ kind: 'nothing-there', address: BODY_ADDR, what: 'happenings' }) },
    get things() { return opened.things; },
    get contact() { return opened.contact; },
    get sound() { return opened.sound; },
  });
  const things = opened.things = await openThings(take, [kind]);
  const contact = opened.contact = await openContact(take);
  const sound = opened.sound = openSound(take, UNIVERSE);
  return { take, things, contact, sound };
}

describe('a saved edit of a building does not silence or break the rest of the world', () => {
  it('keeps openThings, openContact, openSound and PageSound working everywhere else with a registered building edit', async () => {
    const store = new UniverseChanges({ seed: UNIVERSE.seed });
    store.clock = () => MOMENT;
    const buildingAddress = {
      galaxy: HOME,
      star: { in: STAR_IN },
      body: 'A1',
      ground: { face: 0, level: 3, i: 4, j: 4 },
      thing: 'building:0:1',
    };
    store.set(buildingAddress, '@buildings.opened', true);

    const { things, contact, sound } = await worldRig(store);

    const openedThings = await things.of({ address: BODY_ADDR, moment: MOMENT });
    expect(openedThings.ok).toBe(true);
    if (!openedThings.ok) return;
    expect(openedThings.value.missing).toBeUndefined();
    const otherDirection = [...inCell({ frame: 'ground', level: 3, at: [1, 4, 4] }, 0.5, 0.5)] as [number, number, number];
    const nearElsewhere = openedThings.value.near({ direction: otherDirection, cellM: 1 }, 4, 4);
    expect(nearElsewhere.ok && nearElsewhere.value.length).toBe(1);
    const solidsElsewhere = openedThings.value.solids([otherDirection[0] * 100, otherDirection[1] * 100, otherDirection[2] * 100], 4);
    expect(solidsElsewhere.ok && solidsElsewhere.value.length).toBe(1);

    const openedContact = await contact.of({ address: BODY_ADDR, moment: MOMENT });
    expect(openedContact.ok).toBe(true);

    const wholeSound = await sound.of({ address: WHOLE_UNIVERSE, moment: MOMENT });
    expect(wholeSound.ok).toBe(true);
    if (!wholeSound.ok) return;
    const workerCheck = await wholeSound.value.universe!(BODY_ADDR);
    expect(workerCheck).toEqual(failed({
      kind: 'part-not-in-yet',
      what: `@buildings.opened at ${addressKey(buildingAddress)} on sound workers`,
    }));

    const tileAddr = placeKey({ galaxy: '10/273/448/247/0', star: STAR_IN, body: 'A1', ground: { face: 0, level: 3, i: 4, j: 4 } });
    const tileWorkerCheck = await wholeSound.value.universe!(tileAddr);
    expect(tileWorkerCheck).toEqual(failed({
      kind: 'part-not-in-yet',
      what: `@buildings.opened at ${addressKey(buildingAddress)} on sound workers`,
    }));

    const localSound = await sound.of({ address: BODY_ADDR, moment: MOMENT });
    expect(localSound.ok).toBe(true);
    if (!localSound.ok) return;
    const here = await localSound.value.around({ ...walker, atM: [0, 0, 100 + 1.7] });
    expect(here.ok).toBe(true);
    if (!here.ok) return;
    expect(new Listener(0).hear(here.value).scene.sources.length).toBeGreaterThan(0);

    const sent: WorkletCommand[] = [];
    const page = new PageSound({
      ear: () => ({ address: BODY_ADDR, atM: [0, 0, 100 + 1.7], forward: [1, 0, 0], up: [0, 0, 1] }),
      sound: (addr, moment) => sound.of({ address: addr, moment }),
    }, UNIVERSE.seed, () => MOMENT, soundDoors(sent));
    await page.press();
    page.frame(16);
    await page.settled();
    page.frame(32);
    const scenes = sent.flatMap(cmd => cmd.type === 'scene' ? [cmd.scene] : []);
    expect(scenes.at(-1)?.pathCount).toBeGreaterThan(0);
    expect(page.why).toContain(addressKey(buildingAddress));
    await page.close();
  });

  it('opens what is there and names only the missing part when an unhandled placement edit stands on one building', async () => {
    const store = new UniverseChanges({ seed: UNIVERSE.seed });
    store.clock = () => MOMENT;
    const addedBuilding = store.add({
      galaxy: HOME,
      star: { in: STAR_IN },
      body: 'A1',
      ground: { face: 0, level: 3, i: 4, j: 4 },
    }, 'building');
    const addedKey = addressKey(addedBuilding);

    const { things, contact, sound } = await worldRig(store);

    const openedWorld = await things.of({ address: BODY_ADDR, moment: MOMENT });
    expect(openedWorld.ok).toBe(true);
    if (!openedWorld.ok) return;
    expect(openedWorld.value.missing).toEqual([`placement edit at ${addedKey}`]);
    const otherDirection = [...inCell({ frame: 'ground', level: 3, at: [1, 4, 4] }, 0.5, 0.5)] as [number, number, number];
    const nearElsewhere = openedWorld.value.near({ direction: otherDirection, cellM: 1 }, 4, 4);
    expect(nearElsewhere.ok && nearElsewhere.value.length).toBe(1);

    const otherTileAddr = placeKey({ galaxy: '10/273/448/247/0', star: STAR_IN, body: 'A1', ground: { face: 1, level: 3, i: 4, j: 4 } });
    const openedOtherTile = await things.of({ address: otherTileAddr, moment: MOMENT });
    expect(openedOtherTile.ok).toBe(true);
    if (openedOtherTile.ok) expect(openedOtherTile.value.missing).toBeUndefined();

    const openedExactEdited = await things.of({ address: addedKey, moment: MOMENT });
    expect(openedExactEdited).toEqual(failed({ kind: 'part-not-in-yet', what: `placement edit at ${addedKey}` }));

    const openedContact = await contact.of({ address: BODY_ADDR, moment: MOMENT });
    expect(openedContact.ok).toBe(true);
    if (openedContact.ok) expect(openedContact.value.missing).toEqual([`placement edit at ${addedKey}`]);

    const localSound = await sound.of({ address: BODY_ADDR, moment: MOMENT });
    expect(localSound.ok).toBe(true);
    if (!localSound.ok) return;
    expect(localSound.value.missing).toEqual([`placement edit at ${addedKey}`]);
    const here = await localSound.value.around({ ...walker, atM: [0, 0, 100 + 1.7] });
    expect(here.ok).toBe(true);
    if (!here.ok) return;
    expect(new Listener(0).hear(here.value).scene.sources.length).toBeGreaterThan(0);

    const sent: WorkletCommand[] = [];
    const page = new PageSound({
      ear: () => ({ address: BODY_ADDR, atM: [0, 0, 100 + 1.7], forward: [1, 0, 0], up: [0, 0, 1] }),
      sound: (addr, moment) => sound.of({ address: addr, moment }),
    }, UNIVERSE.seed, () => MOMENT, soundDoors(sent));
    await page.press();
    page.frame(16);
    await page.settled();
    page.frame(32);
    const scenes = sent.flatMap(cmd => cmd.type === 'scene' ? [cmd.scene] : []);
    expect(scenes.at(-1)?.pathCount).toBeGreaterThan(0);
    expect(page.why).toContain(addedKey);
    await page.close();
  });

  it('still lets sound workers run when the world only has non-acoustic or future changes', async () => {
    const store = new UniverseChanges({ seed: UNIVERSE.seed });
    store.clock = () => MOMENT;
    store.set({ galaxy: HOME, star: { in: STAR_IN }, body: 'A1' }, 'name', 'Quiet Harbour');
    store.clock = () => MOMENT + 100n;
    store.set({ galaxy: HOME, star: { in: STAR_IN }, body: 'A1' }, '@stuffs.shingle.pieces.spacingM', 0.2);

    const { sound } = await worldRig(store, RADIUS_M);
    const whole = await sound.of({ address: WHOLE_UNIVERSE, moment: MOMENT });
    expect(whole.ok).toBe(true);
    if (!whole.ok) return;
    expect(await whole.value.universe!(BODY_ADDR)).toEqual(succeeded(UNIVERSE));
  });
});

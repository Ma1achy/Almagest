import { describe, expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { defaultCamera, type CameraState } from '../../../../src/engine/render/camera/flight/state';
import type { ChangeRecord } from '../../../../src/names/change/record';
import { inspectDoorLayers, markDoor, readDoor, readDoorLink } from '../../../../src/names/picture/doors/codec';
import { doorsDoctor, doorsFace, saveForPlace } from '../../../../src/names/picture/doors/face';
import { doorFields } from '../../../../src/names/picture/doors/fields';
import { drawMarksOverlay } from '../../../../src/names/picture/doors/overlay';
import { addressFromSave, cameraToPlace, dateCaption, encodeBase64, placeToCamera } from '../../../../src/names/picture/doors/save-place';
import { pictureAsked } from '../../../../src/names/picture/doors/verb';
import doorsPlug from '../../../../src/names/picture/plug';
import { decodePng, encodePng, type Picture } from '../../../../src/names/picture/png';
import { answer, type Reply } from '../../../../src/names/picture/worker';
import { placeHash, WORLD, type PlaceRecord } from '../../../../src/names/place';
import { SAVE_FORMAT } from '../../../../src/names/saving/format';
import type { UniverseSave } from '../../../../src/names/saving/write';
import { starAtAddress } from '../../../../src/search/distance/addressed';
import { FieldSource, fieldSite } from '../../../../src/search/field/site';
import type { Plug, Visit } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import { PictureAlbum } from '../../../../src/ui/picture/album';
import { HOME } from '../../../../src/universe/address/home';
import { placeKey } from '../../../../src/universe/address/place-key';
import { commonIn, NONE } from '../../../../src/universe/common';
import { SECOND } from '../../../../src/universe/time/clock';
import { valueOf } from '../value';

const ADDRESS = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
const MOMENT = 42_000n * SECOND + 123456n;
const SEED = 918273;

function canvas(width = 360, height = 260): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const value = Math.round(90 + 45 * Math.sin(x / 31) * Math.cos(y / 41));
      data[i] = value;
      data[i + 1] = Math.round(value * 0.92);
      data[i + 2] = Math.round(value * 0.84);
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function sampleSave(changes: ChangeRecord[] = []): UniverseSave {
  const camera = cameraToPlace({
    ...defaultCamera(1280, 720),
    mode: 'fly',
    flyPos: [1.25, -0.4, 2.75],
    flyQuat: [0.1, -0.2, 0.3, Math.sqrt(1 - 0.14)],
    fovYDeg: 42,
  }, 'A1');
  return {
    format: SAVE_FORMAT,
    world: WORLD,
    seed: SEED,
    start: 'barred',
    name: 'Lantern Reach',
    moment: MOMENT,
    imagined: 0.25,
    view: {
      scene: { galaxy: HOME },
      camera,
      state: ADDRESS,
    },
    changes,
    tiles: [],
  };
}

const sampleChange: ChangeRecord = {
  op: 'set',
  address: { galaxy: HOME, star: { in: [8, 12, 3, 0, 17] }, body: 'A1' },
  field: '@stars.temperature',
  value: 6100,
  since: String(MOMENT),
  order: 1,
};

describe('doors codec and face', () => {
  it('reopens a catalogue star bit for bit from its saved place and date', async () => {
    const address = '10/273/448/247/0>9/0/1/1/2';
    const save = { ...sampleSave(), seed: 1, imagined: 0, moment: 0n };
    save.view = { scene: { galaxy: HOME }, camera: cameraToPlace(defaultCamera()), state: address };
    const original = valueOf(starAtAddress({ seed: save.seed, how: commonIn(save), address, moment: save.moment }));
    const { star } = original;
    save.changes = [{ ...sampleChange, address: { galaxy: HOME, star }, since: String(save.moment) }];
    const png = valueOf(await markDoor(valueOf(await encodePng(canvas())), save));
    const restored = valueOf(await readDoor(png)).save;
    expect(restored.changes).toStrictEqual([{ ...sampleChange, address: { galaxy: HOME, star: { in: star.in } }, since: '0' }]);
    expect(restored.moment).toBe(save.moment);
    expect(addressFromSave(restored)).toBe(address);
    expect(valueOf(starAtAddress({
      seed: restored.seed, how: commonIn(restored), address: addressFromSave(restored), moment: restored.moment,
    }))).toStrictEqual(original);
  });

  it('round-trips a UniverseSave through PNG, stripped pixels, QR code, dot strip, and short links', async () => {
    const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['doors'] };
    const take = facesFor([doorsPlug, reader], { seed: SEED, how: NONE })(reader);
    const face = valueOf(await take('doors'));
    const doors = valueOf(await face.of({ address: ADDRESS, moment: MOMENT }));
    expect(doors.place).toBe(ADDRESS);

    const rawPng = valueOf(await encodePng(canvas()));
    const save = sampleSave([sampleChange]);

    const markedPng = valueOf(await doors.into(rawPng, save));
    const exact = valueOf(await doors.from(markedPng));
    expect(exact).toEqual(save);

    const strippedPixels = await decodePng(markedPng);
    expect(strippedPixels).not.toBeNull();
    const withoutChunks = valueOf(await encodePng(strippedPixels!));
    const fromAlpha = valueOf(await readDoor(withoutChunks));
    expect(fromAlpha.from).toBe('transparency');
    expect(fromAlpha.save.seed).toBe(SEED);
    expect(fromAlpha.save.moment).toBe(MOMENT);
    expect(fromAlpha.save.changes).toEqual([sampleChange]);
    expect(fromAlpha.save.view?.camera.offset).toEqual(save.view!.camera.offset);

    const qrPng = valueOf(await doors.print(rawPng, save, { design: 'qr', name: 'Lantern Reach', base: 'https://almagest.example/', hidden: false }));
    const fromQr = valueOf(await readDoor(qrPng));
    expect(fromQr.from).toBe('print');
    expect(fromQr.save).toEqual(save);

    const edgePng = valueOf(await doors.print(valueOf(await encodePng(canvas(960, 600))), save, { design: 'edge', name: 'Lantern Reach', base: 'https://almagest.example/', hidden: false }));
    const fromStrip = valueOf(await readDoor(edgePng));
    expect(fromStrip.from).toBe('print');
    expect(fromStrip.save.seed).toBe(SEED);
    expect(fromStrip.save.moment >> 32n).toBe(MOMENT >> 32n);

    const link = valueOf(doors.link(save, { base: 'https://almagest.example/' }));
    expect(link).toContain('#save=');
    expect(valueOf(doors.fromLink(link))).toEqual(save);

    const coreLink = valueOf(doors.link(save, { mode: 'core' }));
    expect(valueOf(doors.fromLink(coreLink)).changes).toEqual([]);

    const legacyPlace: PlaceRecord = { world: WORLD, universe: SEED, scene: { galaxy: HOME }, camera: save.view!.camera, moment: MOMENT };
    const legacyHash = valueOf(placeHash(legacyPlace, 'whole'));
    const fromLegacy = valueOf(readDoorLink(legacyHash));
    expect(fromLegacy.from).toBe('place-link');
    expect(fromLegacy.save.seed).toBe(SEED);
    expect(fromLegacy.save.moment).toBe(MOMENT);
  });

  it('produces identical bytes for identical inputs in any order and handles failures as Result values', async () => {
    const rawPng = valueOf(await encodePng(canvas(240, 180)));
    const save = sampleSave([sampleChange]);
    const first = valueOf(await markDoor(rawPng, save));
    const second = valueOf(await markDoor(rawPng, save));
    expect(first).toEqual(second);

    expect((await markDoor(new Uint8Array([1, 2, 3]), save)).ok).toBe(false);
    expect((await markDoor(rawPng, { ...save, seed: 0 })).ok).toBe(false);
    expect((await readDoor(rawPng)).ok).toBe(false);
    expect(readDoorLink('not-a-link').ok).toBe(false);

    const face = doorsFace(facesFor([doorsPlug], { seed: SEED, how: NONE })(doorsPlug), { seed: SEED, how: NONE });
    expect((await face.of({ address: 'not>>a>>valid>>place', moment: MOMENT })).ok).toBe(false);
  });

  it('reads changes and facts through their faces and reports not in yet when absent', async () => {
    const emptyTake = facesFor([doorsPlug], { seed: SEED, how: NONE })(doorsPlug);
    const bare = valueOf(await saveForPlace(emptyTake, { seed: SEED, how: NONE }, { address: ADDRESS, moment: MOMENT }));
    expect(bare.changesState).toBe('not in yet');
    expect(bare.factsState).toBe('not in yet');
    expect(bare.save.changes).toEqual([]);

    const changesGiver: Plug = {
      id: 'mock-changes', name: 'Mock changes', ticket: 'test',
      gives: {
        changes: {
          open: async () => ({
            of: async () => succeeded({ version: 1, state: 'one', records: [sampleChange], value: () => 6100, tile: () => undefined }),
          }),
        },
      },
    };
    const factsGiver: Plug = {
      id: 'mock-facts', name: 'Mock facts', ticket: 'test',
      gives: {
        facts: {
          open: async () => ({
            of: async asked => succeeded({ ...asked, number: null, nearby: [], name: { name: 'Amber World', full: 'Amber World (A1)' }, tags: [], numbers: [], why: () => succeeded([]) }),
          }),
        },
      },
    };
    const fullTake = facesFor([doorsPlug, changesGiver, factsGiver], { seed: SEED, how: NONE })(doorsPlug);
    const rich = valueOf(await saveForPlace(fullTake, { seed: SEED, how: NONE }, { address: ADDRESS, moment: MOMENT }));
    expect(rich.changesState).toBe('ready');
    expect(rich.factsState).toBe('ready');
    expect(rich.save.name).toBe('Amber World');
    expect(rich.save.changes).toEqual([sampleChange]);
  });

  it('round-trips camera states (orbit and fly), worker messages, doctor, fields, and marks overlay', async () => {
    const orbitCam: CameraState = { ...defaultCamera(1280, 720), mode: 'orbit', inclDeg: 35, azDeg: 60, paDeg: 10, orbitDistance: 12, zoom: 1.4, panGal: [0.5, -0.25, 0.1] };
    const backOrbit = placeToCamera(cameraToPlace(orbitCam), 1280, 720);
    expect(backOrbit.mode).toBe('orbit');
    expect(backOrbit.orbitDistance).toBeCloseTo(12, 4);
    expect(backOrbit.panGal).toEqual([0.5, -0.25, 0.1]);

    const rawPng = valueOf(await encodePng(canvas(300, 220)));
    const save = sampleSave([sampleChange]);
    const replies: Reply[] = [];
    await answer({ id: 10, do: 'mark-door', file: rawPng.slice().buffer, save }, m => replies.push(m));
    const file = (replies[0] as { file: ArrayBuffer }).file;
    await answer({ id: 11, do: 'read-door', file }, m => replies.push(m));
    expect(replies[1]).toMatchObject({ id: 11, door: { from: 'save-text', save } });

    expect(doorsDoctor({ seed: SEED, address: ADDRESS, moment: MOMENT, how: NONE }).state).toBe('healthy');
    expect(doorsDoctor({ seed: 0, address: ADDRESS, moment: MOMENT, how: NONE }).state).toBe('fails');

    const field = doorFields[0]!;
    const source = new FieldSource(SEED, NONE);
    const site = fieldSite(source.host({ ticks: String(MOMENT) }), {});
    expect(field.sample!(site)).toBeGreaterThan(10);
    const reader: Plug = { id: 'field-reader', name: 'Reader', ticket: 'test', reads: ['doors'] };
    const sampler = valueOf(await field.from!({ address: ADDRESS, moment: MOMENT }, facesFor([doorsPlug, reader], { seed: SEED, how: NONE })(reader)));
    expect(sampler(site)).toBeGreaterThan(20);

    const inspected = valueOf(await inspectDoorLayers(new Uint8Array(file)));
    expect(inspected.channels.saveText).toBe(true);
    expect(inspected.channels.placeText).toBe(true);
    expect(inspected.channels.transparency).toBe(true);

    const qrPng = valueOf(await markDoor(valueOf(await encodePng(canvas(640, 420))), save, { hidden: false, print: { design: 'qr', name: 'Mark', base: 'https://example.org/' } }));
    const overlay = drawMarksOverlay((await decodePng(qrPng))!);
    expect(overlay.tilePeriodPx).toBeGreaterThan(0);
    expect(overlay.alphaBlocks).toBeGreaterThan(0);
    expect(overlay.targetsFound).toBeGreaterThan(0);
    expect(dateCaption(0n)).toBe('2026-01-01');
    expect(addressFromSave(save)).toBe(ADDRESS);
  });

  it('answers picture verb actions (status, link, take, album, open, print, why, check, overlay) through visit', async () => {
    let currentCamera: CameraState = { ...defaultCamera(640, 480), mode: 'fly', flyPos: [3, 4, 5], flyQuat: [0, 0, 0, 1], fovYDeg: 50 };
    let currentMoment = MOMENT;
    let currentAddress = ADDRESS;
    let appliedChanges: ChangeRecord[] = [];
    const picture = canvas(480, 360);
    const png = valueOf(await encodePng(picture));
    const visit: Visit = {
      pictures: {
        album: new PictureAlbum(),
        nowMs: () => 0,
        async capture() {
          const save = sampleSave([sampleChange]);
          return succeeded({ png, widthPx: picture.width, heightPx: picture.height,
            save: { ...save, view: { ...save.view!, camera: cameraToPlace(currentCamera, 'A1') } } });
        },
        async open(save) {
          currentAddress = addressFromSave(save);
          currentMoment = save.moment;
          currentCamera = placeToCamera(save.view!.camera, currentCamera.width, currentCamera.height);
          appliedChanges = save.changes;
          return succeeded(undefined);
        },
      },
      camera: () => currentCamera,
      look: next => { currentCamera = next; },
      setMoment: next => { currentMoment = next; },
      go: async next => { currentAddress = next; return succeeded(undefined); },
      change: async () => succeeded(undefined),
    };
    const changesGiver: Plug = {
      id: 'mock-changes', name: 'Mock changes', ticket: 'test',
      gives: { changes: { open: async () => ({ of: async () => succeeded({ version: 1, state: 'one', records: [sampleChange], value: () => 6100, tile: () => undefined }) }) } },
    };
    const take = facesFor([doorsPlug, changesGiver], { seed: SEED, how: NONE })(doorsPlug);
    const ask = (args: string[], flags: Record<string, string> = {}) => pictureAsked({
      args, flags, seed: SEED, how: NONE, moment: currentMoment, address: currentAddress, take, visit,
    });

    const status = valueOf(await ask(['status'])) as { doctor: { state: string }; changesState: string };
    expect(status.doctor.state).toBe('healthy');
    expect(status.changesState).toBe('ready');

    const taken = valueOf(await ask(['take', 'Lantern', 'Vista'], { size: '480x360' })) as { id: number; pngBase64: string; link: string; changesCount: number };
    expect(taken.id).toBe(1);
    expect(taken.changesCount).toBe(1);
    expect(taken.link).toContain('#save=');

    const album = valueOf(await ask(['album', 'list'])) as { count: number; pictures: Array<{ id: number; name: string }> };
    expect(album.count).toBe(1);
    expect(album.pictures[0]!.name).toBe('Lantern Vista');

    valueOf(await ask(['album', 'rename', '1', 'Dawn', 'Ridge']));
    expect((valueOf(await ask(['album', 'show', '1'])) as { name: string }).name).toBe('Dawn Ridge');

    currentMoment = 0n;
    currentAddress = '10/1/2/3/0';
    currentCamera = defaultCamera(640, 480);

    const opened = valueOf(await ask(['open', taken.pngBase64])) as { opened: boolean; seed: number; moment: string; place: string; changesCount: number };
    expect(opened.opened).toBe(true);
    expect(opened.seed).toBe(SEED);
    expect(opened.moment).toBe(String(MOMENT));
    expect(opened.place).toBe(ADDRESS);
    expect(opened.changesCount).toBe(1);
    expect(currentMoment).toBe(MOMENT);
    expect(currentAddress).toBe(ADDRESS);
    expect(currentCamera.flyPos?.[0]).toBeCloseTo(3, 4);
    expect(appliedChanges).toEqual([sampleChange]);

    const printed = valueOf(await ask(['print', 'qr', 'Card'], { base: 'https://example.org/', size: '480x360', hidden: 'no' })) as { readable: boolean; from: string };
    expect(printed.readable).toBe(true);
    expect(printed.from).toBe('print');

    const why = valueOf(await ask(['why', '1'])) as { recoveredFrom: string; channels: { saveText: boolean } };
    expect(why.recoveredFrom).toBe('save-text');
    expect(why.channels.saveText).toBe(true);

    const checked = valueOf(await ask(['check', '1'])) as { seedMatch: boolean; momentMatch: boolean; addressMatch: boolean };
    expect(checked).toMatchObject({ seedMatch: true, momentMatch: true, addressMatch: true });

    const overlaid = valueOf(await ask(['overlay', '1'])) as { tilePeriodPx: number; pngBase64: string };
    expect(overlaid.tilePeriodPx).toBeGreaterThan(0);
    expect(overlaid.pngBase64.length).toBeGreaterThan(50);

    const deleted = valueOf(await ask(['album', 'delete', '1'])) as { deleted: number };
    expect(deleted.deleted).toBe(1);
    expect(encodeBase64(new Uint8Array([1, 2, 3]))).toBe('AQID');
  });
});

it('keeps system-specific laws in the picture and the whole link', async () => {
  const png = valueOf(await encodePng(canvas()));
  const systems = { 'cosmos.hubbleOver100': 0.74 };
  const save = { ...sampleSave([sampleChange]), systems };
  const marked = valueOf(await markDoor(png, save));
  expect(valueOf(await readDoor(marked)).save.systems).toEqual(systems);
  const { doorLink } = await import('../../../../src/names/picture/doors/codec');
  expect(valueOf(readDoorLink(valueOf(doorLink(save)))).save.systems).toEqual(systems);
});

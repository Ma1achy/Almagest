import { describe, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { defaultCamera, type CameraState } from '../../../../src/engine/render/camera/flight/state';
import type { ChangeRecord } from '../../../../src/names/change/record';
import { doorLink, markDoor } from '../../../../src/names/picture/doors/codec';
import { cameraToPlace, dateCaption } from '../../../../src/names/picture/doors/save-place';
import { decodePng, encodePng } from '../../../../src/names/picture/png';
import { WORLD } from '../../../../src/names/place';
import { SAVE_FORMAT } from '../../../../src/names/saving/format';
import { saveToJson, type UniverseSave } from '../../../../src/names/saving/write';
import { readEye } from '../../../../src/session/flight/eye';
import type { Visit } from '../../../../src/session/plug/contract';
import { PictureAlbum } from '../../../../src/ui/picture/album';
import { applyDoorSave, openDroppedFile, savedWorldViewFromDoor } from '../../../../src/ui/picture/door-drop';
import { PicturesPage } from '../../../../src/ui/picture/page';
import { pngOf } from '../../../../src/ui/picture/png.dev';
import { HOME } from '../../../../src/universe/address/home';
import { placeKey } from '../../../../src/universe/address/place-key';
import { SECOND } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

function memoryStorage(quotaBytes = Infinity): Pick<Storage, 'getItem' | 'setItem'> {
  const data = new Map<string, string>();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => {
      if (value.length > quotaBytes) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      data.set(key, value);
    },
  };
}

function sampleRgba(width = 320, height = 240): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const value = Math.round(70 + 50 * Math.sin(x / 23) * Math.cos(y / 29));
      out[i] = value; out[i + 1] = value; out[i + 2] = value; out[i + 3] = 255;
    }
  }
  return out;
}

describe('pictures as doors on the page', () => {
  it('proof: a picture saved, dropped on a fresh page, opens the exact same view on the exact same date', async () => {
    const place = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
    const moment = 86_400n * 412n * SECOND + 99_001n;
    const seed = 424242;
    const originalCamera: CameraState = {
      ...defaultCamera(1280, 720),
      mode: 'fly',
      flyPos: [-4.5, 2.25, 8.75],
      flyQuat: [0.15, -0.25, 0.05, Math.sqrt(1 - 0.0875)],
      fovYDeg: 38,
    };
    const edit: ChangeRecord = {
      op: 'set',
      address: { galaxy: HOME, star: { seed: 77, at: [0, 0, 0], light: 1, age: 4.6, metals: 0, in: [8, 12, 3, 0, 17] }, body: 'A1' },
      field: '@stars.temperature',
      value: 5900,
      since: String(moment),
      order: 1,
    };
    const save: UniverseSave = {
      format: SAVE_FORMAT,
      world: WORLD,
      seed,
      start: 'elliptical',
      name: 'First Dawn',
      moment,
      imagined: 0.5,
      view: {
        scene: { galaxy: HOME },
        camera: cameraToPlace(originalCamera, 'A1'),
        state: place,
      },
      changes: [edit],
      tiles: [],
    };

    const store = memoryStorage();
    const album = new PictureAlbum(store);
    const rawPng = valueOf(await encodePng({ width: 320, height: 240, data: sampleRgba() }));
    const downloads: Array<{ blob: Blob; name: string }> = [];
    const openedSaves: UniverseSave[] = [];

    const page = new PicturesPage({
      album,
      baseUrl: 'https://almagest.example/',
      nowMs: () => 1_767_225_600_000,
      capture: async () => succeeded({ png: rawPng, save, name: 'First Dawn' }),
      openDoor: async restored => { openedSaves.push(restored); return succeeded(undefined); },
      copyText: async () => true,
      download: (blob, name) => downloads.push({ blob, name }),
      tell: () => {},
      sound: () => {},
      touch: () => {},
      openSlot: () => {},
      back: () => {},
    });

    const entry = await page.takeAsync();
    expect(entry).not.toBeNull();
    const savedPngBytes = valueOf(album.pngOf(entry!.id));

    const dropped = valueOf(await openDroppedFile({
      name: 'first-dawn.png',
      bytes: async () => savedPngBytes,
      text: async () => '',
    }));
    expect(dropped.kind).toBe('picture');
    expect(dropped.save.seed).toBe(seed);
    expect(dropped.save.moment).toBe(moment);
    expect(dropped.save.changes).toEqual([edit]);

    const worldView = savedWorldViewFromDoor(dropped.save, 1280, 720, 1_767_225_600_000);
    const query = new URLSearchParams(worldView.hash);
    expect(Number(query.get('seed'))).toBe(seed);
    expect(query.get('at')).toBe(place);
    expect(query.get('time')).toBe(String(moment));
    expect(query.get('start')).toBe('elliptical');
    expect(query.get('how')).toContain('imagined=0.5');
    const restoredEye = readEye(query.get('eye'));
    expect(restoredEye?.camera.mode).toBe('fly');
    expect(restoredEye?.camera.flyPos?.[0]).toBeCloseTo(-4.5, 4);
    expect(restoredEye?.camera.flyPos?.[1]).toBeCloseTo(2.25, 4);
    expect(restoredEye?.camera.flyPos?.[2]).toBeCloseTo(8.75, 4);
    expect(restoredEye?.camera.fovYDeg).toBeCloseTo(38, 4);

    let freshAddress = '';
    let freshMoment = 0n;
    let freshCamera = defaultCamera(1280, 720);
    const freshChanges: Array<[string, string, unknown]> = [];
    const freshVisit: Visit = {
      camera: () => freshCamera,
      look: next => { freshCamera = next; },
      setMoment: next => { freshMoment = next; },
      go: async next => { freshAddress = next; return succeeded(undefined); },
      change: async (where, key, value) => { freshChanges.push([where, key, value]); return succeeded(undefined); },
    };

    const applied = valueOf(await applyDoorSave(dropped.save, freshVisit));
    expect(applied.place).toBe(place);
    expect(applied.moment).toBe(moment);
    expect(applied.date).toBe(dateCaption(moment));
    expect(applied.appliedChanges).toBe(1);
    expect(freshAddress).toBe(place);
    expect(freshMoment).toBe(moment);
    expect(freshCamera.flyPos?.[0]).toBeCloseTo(-4.5, 4);
    expect(freshCamera.fovYDeg).toBeCloseTo(38, 4);
    expect(freshChanges).toEqual([[place, '@stars.temperature', 5900]]);

    expect(await page.goBackAsync(entry!)).toBe(true);
    expect(openedSaves[0]).toEqual(save);
    expect(await page.printPngAsync(entry!, 'qr')).toBe(true);
    expect(downloads.some(d => d.name.endsWith('-qr.png'))).toBe(true);
  });

  it('handles album storage persistence, quota errors, zip export, dropped links/json, and deduplicated pngOf', async () => {
    const rawPng = await pngOf(sampleRgba(64, 48), 64, 48);
    const decoded = await decodePng(rawPng);
    expect(decoded?.width).toBe(64);
    expect(decoded?.height).toBe(48);

    const save: UniverseSave = {
      format: SAVE_FORMAT,
      world: WORLD,
      seed: 19,
      moment: 10n * SECOND,
      changes: [],
      tiles: [],
    };
    const marked = valueOf(await markDoor(rawPng, save));
    const link = valueOf(doorLink(save));

    const droppedLink = valueOf(await openDroppedFile({ name: 'door.txt', bytes: async () => new Uint8Array(), text: async () => `https://example.org/${link}` }));
    expect(droppedLink.kind).toBe('link');
    expect(droppedLink.save.seed).toBe(19);

    const droppedJson = valueOf(await openDroppedFile({ name: 'save.json', bytes: async () => new Uint8Array(), text: async () => saveToJson(save) }));
    expect(droppedJson.kind).toBe('save');
    expect(droppedJson.save.seed).toBe(19);

    const bad = await openDroppedFile({ name: 'junk.txt', bytes: async () => new Uint8Array([9, 8, 7]), text: async () => 'hello' });
    expect(bad.ok).toBe(false);

    const store = memoryStorage();
    const album = new PictureAlbum(store);
    const added = valueOf(album.add({
      name: 'Quiet Star', place: '10/273/448/247/0', seed: 19, moment: String(save.moment),
      date: dateCaption(save.moment), changesCount: 0, widthPx: 64, heightPx: 48,
      whenMs: 1_767_225_600_000, link, pngBase64: Buffer.from(marked).toString('base64'),
    }));

    const reloaded = new PictureAlbum(store);
    expect(reloaded.list).toHaveLength(1);
    expect(reloaded.of(added.id)?.name).toBe('Quiet Star');
    expect(valueOf(reloaded.rename(added.id, 'Bright Star')).name).toBe('Bright Star');

    const zipped = valueOf(await reloaded.exportZip());
    expect(zipped.type).toBe('application/zip');
    expect(zipped.size).toBeGreaterThan(marked.length);

    const tightAlbum = new PictureAlbum(memoryStorage(20));
    const fullErr = tightAlbum.add({
      name: 'Too Big', place: '10/273/448/247/0', seed: 19, moment: '0',
      date: '2026-01-01', changesCount: 0, widthPx: 64, heightPx: 48,
      whenMs: 1, link,
    });
    expect(fullErr).toMatchObject({ ok: false, error: { kind: 'storage full' } });

    const backed = vi.fn();
    const page = new PicturesPage({
      album: reloaded,
      nowMs: () => 1,
      openDoor: async () => succeeded(undefined),
      download: () => {},
      tell: () => {},
      sound: () => {},
      touch: () => {},
      openSlot: () => {},
      back: backed,
    });
    const detailRows = page.rows(String(added.id));
    const deleteRow = detailRows.find(row => row.id === 'picture-delete')!;
    deleteRow.run!();
    expect(reloaded.list).toHaveLength(1);
    page.rows(String(added.id)).find(row => row.id === 'picture-delete')!.run!();
    expect(reloaded.list).toHaveLength(0);
    expect(backed).toHaveBeenCalledOnce();
  });
});

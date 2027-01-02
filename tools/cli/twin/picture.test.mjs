import { expect, it } from 'vitest';
import { settings } from '../session/driver.mjs';
import { bareTwin } from './page.mjs';

it('opens a dropped picture on a fresh page with its place, ticks and edits', async () => {
  const [{ defaultCamera }, { cameraToPlace }, { encodePng }, { markDoor, readDoor }, { SAVE_FORMAT }, { HOME }, { keyOf }, { SECOND }, { parse }] = await Promise.all([
    import('../../../src/engine/render/camera/flight/state'),
    import('../../../src/names/picture/doors/save-place'),
    import('../../../src/names/picture/png'),
    import('../../../src/names/picture/doors/codec'),
    import('../../../src/names/saving/format'),
    import('../../../src/universe/address/home'),
    import('../../../src/universe/rows'),
    import('../../../src/universe/time/clock'),
    import('../../../src/ui/verbs.mjs'),
  ]);
  const address = keyOf(HOME), moment = SECOND * 17n, size = 320;
  const png = await encodePng({ width: size, height: size, data: new Uint8ClampedArray(size * size * 4).fill(255) });
  expect(png.ok).toBe(true);
  const save = {
    format: SAVE_FORMAT, seed: 1, moment,
    view: { state: address, scene: { galaxy: HOME }, camera: cameraToPlace({ ...defaultCamera(), mode: 'fly', flyPos: [1, 2, 3] }) },
    changes: [{ op: 'set', address: { galaxy: HOME }, field: 'pitchOffsetDeg', value: 1, since: String(moment), order: 1 }],
    tiles: [],
  };
  const marked = await markDoor(png.value, save);
  expect(marked.ok).toBe(true);
  const decoded = await readDoor(marked.value);
  expect(decoded).toMatchObject({ ok: true, value: { save: { seed: 1, moment, changes: [{ field: 'pitchOffsetDeg', value: 1 }] } } });
  const visit = await bareTwin({ size: '800x600' }, settings.define, undefined, true);
  try {
    await visit.turn();
    const before = await visit.run(parse(['where']));
    expect(before.address).toBe(address);
    const root = document.getElementById('viewport-root');
    const choice = document.querySelectorAll('button').find(button => button.ariaLabel === 'Pictures');
    expect(choice).toBeDefined();
    choice.click();
    await visit.turn();
    expect(document.querySelectorAll('button').some(button => button.ariaLabel === 'Open a picture')).toBe(true);
    const file = new File([marked.value], 'almanac.png', { type: 'image/png' });
    const dropped = new Event('drop', { cancelable: true });
    Object.defineProperty(dropped, 'dataTransfer', { value: { files: [file] } });
    window.dispatchEvent(dropped);
    expect(dropped.defaultPrevented).toBe(true);
    const until = AbortSignal.timeout(10_000);
    while (root.style.visibility !== 'hidden' && !until.aborted) await visit.turn();
    const voice = document.querySelectorAll('div').find(element => element.className === 'voice')?.textContent;
    const status = await visit.run(parse(['picture', 'status']));
    expect(root.style.visibility, JSON.stringify({ voice, status, faults: visit.faults })).toBe('hidden');
    expect(status).toMatchObject({ seed: 1, place: address, moment: String(moment), changesState: 'ready', changesCount: 1 });
    expect((await visit.run(parse(['where']))).flyPos).toEqual([1, 2, 3]);
    await expect(visit.run(parse(['picture', 'take']))).rejects.toThrow('The processor twin draws no pixels');
    expect(await visit.run(parse(['picture', 'album', 'list']))).toMatchObject({ pictures: [] });
    expect(visit.faults).toEqual([]);
  } finally {
    await visit.close();
  }
}, 60_000);

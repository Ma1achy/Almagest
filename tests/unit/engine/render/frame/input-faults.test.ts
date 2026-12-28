import { afterEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../../../src/core/workers/spawn';
import { normaliseFilm } from '../../../../../src/engine/render/film/rig';
import { embedViewportMetadata } from '../../../../../src/engine/render/frame/export';
import { gamutTable } from '../../../../../src/engine/render/gpu/gamut';
import { packLevel, unpackLevel } from '../../../../../src/engine/run/surface/prebuilt';

afterEach(() => { vi.restoreAllMocks(); });

it('returns a damaged viewport and a short colour table by name', async () => {
  expect(await embedViewportMetadata(new Blob(['short']), '{}')).toMatchObject({ ok: false, error: { kind: 'missing end', bytes: 5 } });
  expect(gamutTable(new Uint8Array(4))).toMatchObject({ ok: false, error: { kind: 'length', bytes: 4 } });
});

it('names damaged meshes and the parts replaced when loading a camera', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const bytes = packLevel('odd', { index: new Uint32Array(), words: new Uint32Array(), error: {} } as never);
  const data = new Uint8Array(bytes);
  data[data.indexOf(91)] = 0;
  expect(unpackLevel('odd', bytes)).toBeUndefined();
  expect(workerFaults.join()).toContain('saved mesh is damaged');
  normaliseFilm('rig:garbage');
  normaliseFilm('rig:fd50.ae1.missing.scan');
  normaliseFilm('rig:nope.ae1.trix.scan');
  expect(workerFaults.join()).toContain('film device is unknown');
  expect(workerFaults.join()).toContain('film is unavailable');
  expect(workerFaults.join()).toContain('camera parts are unavailable');
});

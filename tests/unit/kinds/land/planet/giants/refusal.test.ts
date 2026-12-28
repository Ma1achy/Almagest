import { valueOf } from '../../../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { layMap, layPiece } from '../../../../../../src/kinds/land/planet/giants/jobs/work';
import { pieceSoon } from '../../../../../../src/kinds/land/planet/giants/look';
import { pack, unpackWhole } from '../../../../../../src/kinds/land/planet/giants/pack';

it('returns a fault before making levels from broken weather', async () => {
  const file = (valueOf(await pack({ rows: 2, planes: 3, data: new Uint8Array(2), cloud: 1, dye: 1, low: 0, high: 1 }))).buffer;
  expect(await layMap({ file, radiusKm: 1, steep: 1 })).toMatchObject({ ok: false, error: { kind: 'read', name: 'weather map' } });
  expect(await layPiece(new ArrayBuffer(0))).toMatchObject({ ok: false, error: { name: 'piece of weather' } });
  expect(await layPiece(new ArrayBuffer(100))).toMatchObject({ ok: false, error: { kind: 'read' } });
  expect(await pieceSoon('absent')).toMatchObject({ ok: false, error: { name: 'absent' } });
});

afterEach(() => vi.unstubAllGlobals());

it('refuses a short whole piece and a damaged stream before decoding its planes', async () => {
  expect(await unpackWhole(new ArrayBuffer(7))).toMatchObject({ error: { kind: 'read', name: 'whole weather piece' } });
  const head = new Float32Array(18);
  head.set([1, 1, 3]);
  expect(await unpackWhole(head.buffer)).toMatchObject({ error: { kind: 'read', name: 'weather' } });
});

it('returns the cause when weather compression cannot start', async () => {
  vi.stubGlobal('CompressionStream', undefined);
  const packed = await pack({ rows: 1, planes: 1, data: new Uint8Array(2), cloud: 1, dye: 1, low: 0, high: 1 });
  expect(packed).toMatchObject({ error: { kind: 'read', name: 'compressed weather', cause: expect.any(TypeError) } });
});

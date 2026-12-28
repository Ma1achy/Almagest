import { afterEach, expect, it, vi } from 'vitest';
import { VoteService } from '../../../../../src/makers/cosmos/galaxy-morphology-votes/service';
import { decodeCatalogueBytes, gunzip } from '../../../../../src/makers/cosmos/galaxy-morphology-votes/decode';
import { galaxyAt } from '../../../../../src/makers/cosmos/galaxy-morphology-votes/fields';
import { filter, ofType, randomOf } from '../../../../../src/makers/cosmos/galaxy-morphology-votes/tools';
import { valueOf } from '../../../names/value';

afterEach(() => vi.unstubAllGlobals());

it('shares an interrupted request, retains its cause and releases the failed read', async () => {
  const cause = Error('offline');
  const get = vi.fn().mockRejectedValueOnce(cause).mockResolvedValueOnce(new Response(null, { status: 503 }));
  const service = new VoteService('votes', undefined, get);
  const first = service.catalogue();
  expect(service.catalogue()).toBe(first);
  expect(await first).toMatchObject({ ok: false, error: { kind: 'download', cause } });
  expect(await service.catalogue()).toMatchObject({ ok: false, error: { kind: 'http', status: 503 } });
  expect(get).toHaveBeenCalledTimes(2);
});

it('distinguishes unsupported compression, corrupt streams, short ids and leftover bytes', async () => {
  const header = { n: 1, fields: [], idbytes: 1 };
  const short = new Uint8Array(7);
  short[6] = 128;
  expect(decodeCatalogueBytes(short, header)).toMatchObject({ ok: false, error: { kind: 'identifier', row: 0 } });
  expect(decodeCatalogueBytes(short, { ...header, n: 0, idbytes: 7 })).toMatchObject({ ok: false, error: { kind: 'length', expected: 0 } });
  expect(decodeCatalogueBytes(short, { ...header, n: 2 })).toMatchObject({ ok: false, error: { kind: 'length', actual: 7 } });
  expect(await gunzip(short)).toMatchObject({ ok: false, error: { kind: 'decompression' } });
  vi.stubGlobal('DecompressionStream', undefined);
  expect(await gunzip(short)).toMatchObject({ ok: false, error: { kind: 'unsupported' } });
});

it('distinguishes bad queries from a valid search with no hits', () => {
  const cat = valueOf(decodeCatalogueBytes(new Uint8Array(), { n: 0, fields: [], idbytes: 0 }));
  const unknown = 'absent' as never;
  expect(galaxyAt(cat, -1)).toMatchObject({ ok: false, error: { kind: 'row', index: -1 } });
  for (const result of [filter(cat, { type: unknown }), ofType(cat, unknown), randomOf(cat, unknown, () => 0)])
    expect(result).toMatchObject({ ok: false, error: { kind: 'type' } });
  expect(filter(cat, { limit: NaN })).toMatchObject({ ok: false, error: { kind: 'number' } });
  expect(filter(cat, { where: [{ field: unknown }] })).toMatchObject({ ok: false, error: { kind: 'field' } });
  expect(filter(cat, { cone: { ra: 0, dec: 91, radiusArcsec: 1 } })).toMatchObject({ ok: false, error: { kind: 'cone' } });
  expect(valueOf(filter(cat, {})).total).toBe(0);
});

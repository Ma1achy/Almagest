import { afterEach, expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { Shores, shoresKey, SURF_KEY } from '../../../../../src/engine/render/waters/shores';
import { WaterFinder } from '../../../../../src/engine/render/waters/surface/find.gpu';
import * as grain from '../../../../../src/makers/land/waters/shore/grain';
import { makeSurfTiles } from '../../../../../src/makers/land/waters/shore/make-surf-tiles';
import * as net from '../../../../../src/makers/land/waters/shore/net';

vi.mock('../../../../../src/makers/land/waters/shore/grain', async real => { const is = await real<typeof grain>(); return { ...is, shoreGrainTile: vi.fn(is.shoreGrainTile) }; });
vi.mock('../../../../../src/makers/land/waters/shore/net', async real => { const is = await real<typeof net>(); return { ...is, shoreNetLevels: vi.fn(is.shoreNetLevels) }; });
afterEach(() => { vi.unstubAllGlobals(); });

it('opens the finder of the water without a tile of the surf, and takes both once when a hand has made them', () => {
  vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2 });
  const writeTexture = vi.fn(), device = { createTexture: () => ({ createView: () => ({}), destroy() {} }), createSampler: () => ({}), queue: { writeTexture } } as unknown as GPUDevice;
  const finder = new WaterFinder(device, { ok: false, error: {} } as never, { bytes: 0, destroy() {} } as never);
  expect(finder.bytes).toBe(4 * 64 ** 3 + net.shoreNetLevels().reduce((sum, { length }) => sum + length, 0));
  vi.mocked(net.shoreNetLevels).mockClear();
  new WaterFinder(device, { ok: false, error: {} } as never, { bytes: 0, destroy() {} } as never);
  expect(grain.shoreGrainTile).not.toHaveBeenCalled();
  expect(net.shoreNetLevels).not.toHaveBeenCalled();
  expect(writeTexture).not.toHaveBeenCalled();
  const sent = structuredClone(makeSurfTiles());
  finder.fill(sent);
  finder.fill(sent);
  expect(writeTexture).toHaveBeenCalledTimes(1 + net.NET_LEVELS);
  const bytes = ({ buffer, byteOffset, byteLength }: ArrayBufferView) => Buffer.from(buffer as ArrayBuffer, byteOffset, byteLength), written = writeTexture.mock.calls.map(([, data]) => bytes(data as ArrayBufferView));
  expect(written[0]!.equals(bytes(grain.shoreGrainTile()))).toBe(true);
  net.shoreNetLevels().forEach((level, n) => { expect(written[1 + n]!.equals(level), 'level ' + n).toBe(true); });
});

it('lays no shore before the tiles of the surf are there', async () => {
  const at = { middle: [1, 0, 0], out: [0, 1, 0], along: [0, 0, 1], atM: [0, 0] }, map = { rows: new Float32Array(32), frame: at, radiusM: 6e6, heightM: 1, periodS: 8, way: [1, 0], levelM: 0, windOutMS: 0 };
  const held: string[] = [], out = { volumes: { hold: ({ key }: { key: string }) => { held.push(key); } } } as never, wake = vi.fn(), shores = new Shores(wake);
  const waters = { shoreAt: async () => succeeded(map) } as never, tile = { face: 0, level: 20, i: 9, j: 9 };
  shores.begin();
  shores.want(0, 'sea', tile, 6e6, 10, waters);
  await vi.waitFor(() => expect(wake).toHaveBeenCalled());
  expect(shores.wants).toBe(true);
  shores.lay(out, 0n, 9.8, undefined);
  expect(held).toEqual([]);
  shores.lay(out, 0n, 9.8, new Float32Array(4));
  expect(held).toEqual(expect.arrayContaining([SURF_KEY, shoresKey(0)]));
});

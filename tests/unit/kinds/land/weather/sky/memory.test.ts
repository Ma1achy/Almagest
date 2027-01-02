import { afterEach, expect, it, vi } from 'vitest';
import { MatterBuffers } from '../../../../../../src/engine/render/picture/matter-stage.gpu';
import { PointPlaces } from '../../../../../../src/engine/render/picture/point-places';
import { VolumeStore } from '../../../../../../src/engine/render/picture/volume-store';
import { cloudBlock } from '../../../../../../src/engine/render/volume/clouds/block';
import { reserveSky } from '../../../../../../src/engine/render/volume/clouds/reserve';
import { residentSky } from '../../../../../../src/engine/render/volume/clouds/resident';
import type { VolumeSpace } from '../../../../../../src/engine/render/volume/march/layout';
import { boundOf } from '../../../../../../src/kinds/land/weather/sky/prepare';
import { valueOf } from '../../../../names/value';
import { spanCount } from '../../../../../../src/kinds/land/weather/march/sky';
import { BILLOW_SIDE, BLURRED_SIDE } from '../../../../../../src/kinds/land/weather/sky/layer';
import { lastSharp, needsLumps, setAt, skyPlan, texelFor } from '../../../../../../src/kinds/land/weather/sky/plan';
import { recording } from '../../../../helpers/gpu';

afterEach(() => vi.unstubAllGlobals());

function pictureBytes(bytes: number) {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4 });
  let made = 0;
  const device = recording<GPUDevice>({
    createBuffer({ label, size }: GPUBufferDescriptor) {
      if (label === 'Skies') made = size;
      return { size, destroy() {} };
    },
  });
  const buffers = new MatterBuffers(device), volumes = new VolumeStore(), points = new PointPlaces(16);
  points.arrange([], 10);
  volumes.place({ key: 'sky', sky: true, revision: 0, data: new Float32Array(), room: Math.ceil(bytes / 16) });
  buffers.begin(points, volumes, new Uint32Array(4), 512 << 20);
  buffers.destroy();
  return made;
}

it('reserves a second sky only inside the 128 MiB allocation guard', () => {
  const made = pictureBytes(110 << 20);
  expect(made >= 110 << 20).toBe(true);
  expect(made <= 128 << 20).toBe(true);
});

it('fits the whole lit sky and its reader on low Earth and the Earth and Mars discs', () => {
  for (const [radiusKm, heightKm, lensDeg] of [[6371, 637.1, 50], [6371, 12104.9, 40], [3389.372, 6439.807, 40]] as const) {
    const view = { set: setAt(heightKm), roomy: true }, focalPx = 540 / Math.tan(lensDeg * Math.PI / 360);
    const seen = { ...view, texelKm: texelFor(view, radiusKm, heightKm / focalPx) };
    const plan = skyPlan({ ...seen, sharp: lastSharp(seen, radiusKm) }, radiusKm);
    const c: [number, number, number] = [1, 0, 0];
    const sheets = plan.pages.map(({ size, halfKm }) => ({ size, halfKm, c, words: new Uint32Array(), spans: new Float32Array() }));
    const vols = plan.depths.map(({ cells, levels, halfKm, topKm }) => ({ c, halfKm, topKm, nx: cells, nz: levels, depths: new Float32Array() }));
    const billows = new Float32Array(2 * (needsLumps(seen) ? BILLOW_SIDE : BLURRED_SIDE) ** 3);
    const reservation = reserveSky(boundOf({ radiusKm, topKm: 19, hours: 48, eyeDir: c, flowKmH: [0, 0, 0],
      starDir: c, sheets, vols, billows, isHalved: true }), spanCount);
    const space = { volumes: [residentSky(reservation, 1)] } as unknown as VolumeSpace;
    const store = new VolumeStore();
    store.place(valueOf(cloudBlock(space, 'sky', 1))!.block);
    const bytes = 16 * store.sky.vec4s;
    expect(bytes).toBeLessThan(128 << 20);
    expect(pictureBytes(bytes) >= bytes).toBe(true);
  }
});

import { expect, it } from 'vitest';
import { universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { parsecM } from '../../../../../../src/core/physics/constants';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { FlatStars } from '../../../../../../src/engine/render/debug-picture/points/stars';
import { makeFrame } from '../../../../../../src/engine/render/frame/world';
import type { OpenGalaxy } from '../../../../../../src/engine/render/level/galaxies';
import { visibleBands } from '../../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../../src/engine/render/picture/contract';
import { galaxyScene } from '../../../../../../src/engine/render/picture/galaxy';
import { GalaxyColours } from '../../../../../../src/engine/render/volume/galaxies/part-colour';
import { interstellar } from '../../../../../../src/engine/render/volume/scene/interstellar';
import { interstellarJobs, type GalaxyMatterAsk, type GalaxySpectrumAsk } from '../../../../../../src/engine/render/volume/scene/jobs';
import type { LuminousSpace } from '../../../../../../src/engine/render/volume/scene/radiance';
import { TreeChip } from '../../../../../../src/engine/render/volume/tree/chip';
import { madeGalaxy } from '../../../../../../src/engine/render/web/galaxy-work';
import { DEBUG } from '../../../../../../src/engine/run/config/debug-overlay';
import { Jobs } from '../../../../../../src/engine/run/jobs/queue';
import { galaxyIn } from '../../../../../../src/session/galaxy/frame';
import { addressOf } from '../../../../../../src/session/galaxy/address';
import { plugs } from '../../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { openCatalogue } from '../../../../../../src/universe/catalogue';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';
import { observed } from '../galaxies/run';

const universe = { seed: 1, how: NONE }, address = '10/273/448/247/0';
const ask = { ...universe, address, ticks: '0', revision: 0 };
const { matter, spectrum } = interstellarJobs.jobs;

it('keeps the frames and power of the root when the populated tree arrives before finer matter', async () => {
  const { frame, params } = valueOf(galaxyIn(openCatalogue(universe), universeFrame(), addressOf(address)));
  const radiusM = 6 * frame.unitPc * parsecM, galaxy: OpenGalaxy = { address, frame, radiusM };
  const camera = defaultCamera(960, 600), frames = { scene: frame, known: [frame] };
  const request = { address, time: 0n, camera, frames, debug: DEBUG, pictureBands: visibleBands, viewChanged: true };
  const out = new FlatScene(), channels = valueOf(channelsOf(visibleBands));
  const coarse = await matter.run({ ...ask, side: 64 });
  const jobs = new Jobs({ size: 4, stop() {}, run: async (_, job, data) =>
    job === 'matter' && (data as GalaxyMatterAsk).side === 64 ? coarse
      : job === 'spectrum' ? spectrum.run(data as GalaxySpectrumAsk) : new Promise<never>(() => {}) });
  const take = facesFor(plugs, universe)(plugs.find(p => p.id === 'interstellar')!);
  let ready!: () => void;
  const wake = new Promise<void>(done => { ready = done; });
  let wakes = 0;
  const world = interstellar({ ...universe, take, wake: () => { if (++wakes === 2) ready(); }, cause: () => 0 }, jobs);
  const draw = () => {
    world.begin!(request);
    const level = world.levels({ request, camera, bodies: null });
    const reading = makeFrame({ roots: ['homes'], levels: { ...level, homes: {
      here: () => [{ address, galaxy, radiusM, distanceM: radiusM, camera }],
      size: () => ({ radiusM, distanceM: radiusM, errorM: 0 }),
      attached: () => world.roots, children: () => [], flat() {},
    } } }, request, { errorPx: 1, budget: 256 }, out, true);
    expect([...reading.faults, ...world.faults!]).toEqual([]);
    const index = (out.spaces as LuminousSpace[]).findIndex(space => space.light);
    if (index < 0) return;
    const light = (out.spaces[index] as LuminousSpace).light!, part = light.parts[0]!;
    const scene = new LightScene({ width: camera.width, height: camera.height, focalPx: reading.eye.focalPx }, visibleBands, channels);
    valueOf(galaxyScene(scene, light, frame.unitPc, index, [0, 0, 0], { observed: { revision: 0, bands: observed }, colours: new GalaxyColours(), shelf: out.volumes }));
    expect(scene.customVolumes).toHaveLength(1);
    const rows = out.volumes.get(part.tree)!.data, words = new Uint32Array(rows.buffer, rows.byteOffset, rows.length);
    const nodes = words[TreeChip.float('lists', 'nodes')]!;
    const news = out.volumes.take([]).blocks.map(block => block.key);
    return { frames: [out.spaces[index]!.frame, out.spaces[part.frame]!.frame], part, nodes, news, power: scene.customVolumes[0]!.params.slice(0, 3) };
  };
  expect(draw()).toBeUndefined();
  await wake;
  const root = draw()!;
  expect(root.part.side).toBe(64);
  expect(root.nodes).toBeGreaterThan(0);
  galaxy.stars = new FlatStars(frame, madeGalaxy(params));
  const full = draw()!;
  expect(full.frames).toEqual(root.frames);
  expect(full.part.matter).toBe(root.part.matter);
  expect(full.news).toEqual([full.part.tree]);
  expect(full.nodes).toBeGreaterThan(root.nodes);
  for (const [band, power] of root.power.entries()) {
    expect(power).toBeGreaterThan(0);
    expect(Math.abs(full.power[band]! / power - 1)).toBeLessThan(0.01);
  }
  jobs.stop();
}, 120000);

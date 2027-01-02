import { valueOf } from '../../../names/value';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { parsecM } from '../../../../../src/core/physics/constants';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { airPart, cameraBands } from '../../../../../src/engine/render/volume/air/part';
import { airMaterial, skyProfile } from '../../../../../src/engine/render/volume/air/profile';
import { airExtentKm, airHead, starLight } from '../../../../../src/engine/render/volume/air/record';
import { starKelvin } from '../../../../../src/engine/render/light/sky/bands';
import { galaxyPart } from '../../../../../src/engine/render/volume/galaxies/part';
import { nebulaBlock } from '../../../../../src/engine/render/volume/nebulae/rows';
import type { DrawnNebula } from '../../../../../src/engine/render/volume/nebulae/contract';
import { transport, transportProgram } from '../../../../../src/kinds/land/planet/living/air/transport';
import { BODIES } from '../../../../../src/makers/built/towns/wind/body';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { BASE_GALAXY_RECORDS, proceduralParamsFromRecord } from '../../../../../src/makers/cosmos/galaxy/laws/records';
import { buildGalaxyStructureContext } from '../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { oldEarthAir } from '../../../kinds/land/weather/earth-air';
import { openGalaxy } from '../volume/galaxies/run';

async function airAt(sunDeg: number, thin: boolean) {
  const air = oldEarthAir(), angle = sunDeg * Math.PI / 180;
  // source: weather/pictures.test.ts, Mars orbit and surface albedo
  const au = thin ? 1.524 : 1;
  const eastNorthUp: Vector3 = [Math.cos(angle), 0, Math.sin(angle)];
  const lamp = { id: 'sun', eastNorthUp, radiusRad: air[8]! / au, fluxWm2Um: [...air.slice(14, 18)].map(f => f / (au * au)), reflected: false };
  const profile = thin ? skyProfile(WORLDS.dry, airMaterial(WORLDS.dry)!, { ...lamp, radiusM: BODIES.mars!.R, albedo: [.052, .068, .17, .27], oxygenCdM2: 0 }) : air;
  const cells = { width: 8, layers: 4, data: new Float32Array(64 * 17), cellM: 500, layerM: 250, sea: false, ice: false, rain: false };
  return valueOf(valueOf(transport(valueOf(await transportProgram()), profile, [lamp], cells, 2, 11)).pack!());
}

export function skyRays() {
  const ctx = buildGalaxyStructureContext(proceduralParamsFromRecord(BASE_GALAXY_RECORDS[1]!), true);
  const { matter, colour, cells, chip } = openGalaxy(ctx, 64);
  const channels = valueOf(channelsOf(visibleBands));
  const bands = { key: 'bands', revision: 1, data: colour };
  const skies = new Map<string, Float32Array>();
  return async ({ sunDeg, thin = false, nebula = false, water = false, star = false, second = false }:
    { sunDeg?: number; thin?: boolean; nebula?: boolean; water?: boolean; star?: boolean; second?: boolean }) => {
    const scene = new LightScene({ width: 8, height: 4, focalPx: 20 }, visibleBands, channels), view = new FlatView();
    const gas: DrawnNebula = { address: 'shell', map: 'shell', at: [1.5, 0, .25], radius: .1, radiusPc: 100, phase: [0, 0, 0], dustToGas: 0,
      groupsW: [[0, 0, 0], [1, 2, 3], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]] };
    const shell = nebulaBlock('shell', 1, { key: 'shell', list: [gas] }, bands, 1, { first: key => key === 'shell' ? 0 : undefined, sheet: () => undefined });
    cells.hold(nebula ? { key: 'shell', count: 1, rows: Float64Array.from([...gas.at, gas.radius]) } : undefined);
    chip.sync();
    const { radius } = matter;
    // source: test inputs in W m^-2 sr^-1 before escape, including two overlapping galaxies in the water case
    const scaleWm2Sr = 1e-7;
    for (const address of second ? ['stars', 'companion'] : ['stars']) scene.add({ kind: 'custom-volume', address, emitterId: 0, frame: 0, unitM: ctx.units.kpcPerUnit * 1000 * parsecM, hookId: galaxyPart.hookId,
      least: [-radius, -radius, -radius], edge: 2 * radius, params: [scaleWm2Sr, scaleWm2Sr, scaleWm2Sr, 0], more: [0, 0, 0, 0],
      blocks: [{ key: 'matter', revision: 1, data: matter.rows }, bands, { key: 'tree', revision: 1, data: chip.data }, ...nebula ? [shell] : []] });
    view.rows.upTo(2);
    view.rows.floats.set(defaultViewRows(scene.view));
    view.rows.floats[0] = 1.5;
    if (sunDeg !== undefined) {
      const key = [sunDeg, thin].join();
      const data = skies.get(key) ?? await airAt(sunDeg, thin);
      skies.set(key, data);
      const outerKm = airExtentKm(data), radiusM = 1000 * data[airHead.float('globe', 'radiusKm')]!;
      const extent = radiusM + outerKm * 1000;
      view.rows.floats.set(defaultViewRows(scene.view), view.rows.stride);
      view.rows.floats[view.rows.stride + 2] = radiusM + 2;
      scene.add({ kind: 'custom-volume', address: 'air', frame: 1, emitterId: 0, unitM: 1, hookId: airPart.hookId,
        least: [-extent, -extent, -extent], edge: 2 * extent, params: [1, 0, 0, outerKm], more: [0, 0, 1, 0],
        blocks: [{ key: 'air', revision: 1, data }, cameraBands(channels, 1, starKelvin(starLight(data)))] });
    }
    if (water) scene.add({ kind: 'volume', address: 'water', shape: { type: 'slab', fromM: 0, toM: 100 },
      emissionWm3Sr: [0, 0, 0], extinctionPerM: [.4, .2, .15], scatteringWm3Sr: [.1, .2, .2] });
    if (star) scene.add({ kind: 'point', address: 'star', centreM: [0, 0, parsecM], radiusM: 0, irradianceWm2: [1, 1, 1] });
    return { scene, view, deep: [galaxyPart], body: [airPart.cloudless], runs: Number(sunDeg !== undefined) };
  };
}

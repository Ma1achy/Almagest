import { direction as cubeDirection, faceOf } from '../../../core/math/geometry/cube';
import { BoundedMap } from '../../../core/memory/cache';
import { failed, succeeded, type Fault, type Result } from '../../../core/result';
import { nextTurn } from '../../../core/workers/turn';
import { PATCH_M } from '../../../makers/life/biospheres';
import { greatCircleDistanceM, unitDir, WAY_LAYERS, type GroundSample, type WayLayer, type WayReading } from '../../../makers/built/ways/ground-sample';
import type { WayGroundPlace, Ways } from '../../../makers/built/ways/gives';
import { WAY_BASE_LIST } from '../../../makers/built/ways/record';
import { readWay, WAY_INSPECTION_CELL_M, type FoundWay, type WayEnd } from '../../../makers/built/ways/routes/search';
import { cellToDirection, levelForCellWidthM, wayCellWidthM, WayTileStore, type ReadWayCells, type WayCellRecord } from '../../../makers/built/ways/tiles';
import type { Answer, AnswerFault, Face, Faces, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';
import { overIce, wayTerrainFromGround } from './terrain';

type Life = Extract<Awaited<ReturnType<Faces['life']['of']>>, { readonly ok: true }>['value'];
type WeatherSample = Extract<ReturnType<Extract<Awaited<ReturnType<Faces['weather']['of']>>, { readonly ok: true }>['value']['at']>, { readonly ok: true }>['value'];

const hasWayTerrain = <T extends object>(ground: T): ground is T & WayGroundPlace =>
  'wayTerrain' in ground && typeof ground.wayTerrain === 'object' && ground.wayTerrain !== null;

const hasNormalAndLoose = (ground: { readonly normal?: unknown; readonly looseM?: unknown }): ground is { readonly normal: [number, number, number]; readonly looseM: number } =>
  Array.isArray(ground.normal) && ground.normal.length === 3 && typeof ground.looseM === 'number' && Number.isFinite(ground.looseM);

function cellKey(direction: [number, number, number], radiusM: number, cellM: number) {
  const { face, u, v } = faceOf(direction);
  const steps = Math.max(1, Math.round(2 * radiusM / Math.max(1, cellM)));
  const ix = Math.min(steps - 1, Math.max(0, Math.floor((u + 1) * 0.5 * steps)));
  const iy = Math.min(steps - 1, Math.max(0, Math.floor((v + 1) * 0.5 * steps)));
  return { key: `${face}:${ix}:${iy}`, dir: cubeDirection(face, (2 * (ix + 0.5)) / steps - 1, (2 * (iy + 0.5)) / steps - 1) };
}

class LazyWayStore extends WayTileStore {
  private readonly cells: BoundedMap<string, WayCellRecord>;

  constructor(maxCells = 8192) {
    super(1, false);
    this.cells = new BoundedMap<string, WayCellRecord>(maxCells, { onEvict: () => { this.stats.evicted++; } });
  }

  override readDownTo<E extends Fault>(): ReadWayCells<E> {
    return {
      cell: (coord, source, when) => {
        const key = `${source.worldAddress}${source.stateKey ? '@' + source.stateKey : ''}/${coord.face}/${coord.level}/${coord.gx}/${coord.gy}@${when}`;
        const hit = this.cells.get(key);
        if (hit) {
          this.stats.hits++;
          return succeeded(hit);
        }
        this.stats.misses++;
        const dir = cellToDirection(coord.face, coord.level, coord.gx, coord.gy);
        const read = source.sample(dir, wayCellWidthM(source.radiusM, coord.level), when);
        this.stats.samplesRead++;
        if (!read.ok) return read;
        const sample = read.value;
        const blockedWallShare = sample.building?.blockedWall && sample.building.doorWidthM === 0 ? 1 : 0;
        const record: WayCellRecord = { dir, sample, blockedWallShare, meanHeightM: sample.heightM };
        this.cells.set(key, record);
        this.stats.made++;
        return succeeded(record);
      },
    };
  }
}

export async function openWays(take: Take): Promise<Face<Ways>> {
  return { async of(asked): Promise<Result<Ways, AnswerFault>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for the way' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body }), place = { ...asked, address };
    const land = await atPlace(take, 'ground', place);
    if (!land.ok) return land;
    const water = await atPlace(take, 'waters', place);
    if (!water.ok) return water;
    const air = await atPlace(take, 'weather', place);
    if (!air.ok) return air;
    const { radiusM } = land.value;
    let openedLife: Answer<Life> | undefined;
    const trees = new BoundedMap<string, Answer<{ readonly share: number; readonly heightM: number }>>(4096);
    const weatherCache = new BoundedMap<string, Answer<WeatherSample>>(4096);
    const windCache = new BoundedMap<string, Answer<readonly [number, number, number]>>(4096);
    const stores = new Map<string, WayTileStore>();
    const weatherCellM = Math.min(10_000, Math.max(100, radiusM / 50));
    const readLife = async (): Promise<Answer<Life>> => openedLife ??= await atPlace(take, 'life', place);
    return succeeded({ async between({ from, to, mover, layer, heightM }): Promise<Result<FoundWay, AnswerFault>> {
      const who = WAY_BASE_LIST.find(base => base.id === mover);
      if (!who) return failed({ kind: 'outside-law', law: 'mover', says: `Unknown mover ${mover}` });
      const startLayer = layer ?? (who.parts.land.enabled ? 'ground' : who.parts.air.enabled ? 'air' : who.parts.water.canSwim ? 'water' : 'burrow');
      if (!WAY_LAYERS.includes(startLayer) || heightM !== undefined && !Number.isFinite(heightM))
        return failed({ kind: 'outside-law', law: 'way layer', says: 'Choose a way layer and a finite height in metres.' });
      if (![from, to].every(direction => direction.every(Number.isFinite) && Math.hypot(...direction) > 0))
        return failed({ kind: 'outside-law', law: 'way direction', says: 'Supply two nonzero directions.' });
      // source: search.ts keeps one level up to 28 cells across; 12 cells keeps open-ground A* inside its expansion budget.
      const arcM = greatCircleDistanceM(unitDir(from), unitDir(to), radiusM);
      const level = levelForCellWidthM(radiusM, Math.max(WAY_INSPECTION_CELL_M, arcM / 12));
      const targetResolutionM = wayCellWidthM(radiusM, level);
      const startSpot = { direction: unitDir(from), cellM: targetResolutionM };
      const probe = land.value.at(startSpot);
      if (!probe.ok) return probe;
      const wetProbe = water.value.at(startSpot);
      if (!wetProbe.ok) return wetProbe;
      const needsTrees = who.parts.air.enabled || who.parts.climb.enabled || who.parts.fear.exposureWeight > 0;
      const life = hasWayTerrain(probe.value) || !needsTrees ? undefined : await readLife();
      if (life && !life.ok && life.error.kind !== 'nothing-there'
        && !(life.error.kind === 'part-not-in-yet' && life.error.what === 'life without air')) {
        return life;
      }
      const point = (dir: typeof from, layer: WayLayer): WayEnd => ({
        domain: 'world', worldAddress: address, radiusM, dir: unitDir(dir), layer, offsetFromSurfaceM: heightM,
      });
      const coverAt = (direction: [number, number, number], cellM: number): Answer<{ readonly share: number; readonly heightM: number }> => {
        if (!life || !life.ok) return succeeded({ share: 0, heightM: 0 });
        const patchM = Math.max(PATCH_M, cellM);
        const { key, dir } = cellKey(direction, radiusM, patchM);
        const treeKey = `${key}:${Math.round(patchM)}`;
        const known = trees.get(treeKey);
        if (known) return known;
        const spot = { direction: dir, cellM: patchM };
        const reading: Answer<{ readonly share: number; readonly heightM: number }> = life.value.cover
          ? life.value.cover(spot)
          : (() => {
            const web = life.value.web(spot);
            return web.ok ? succeeded({ share: web.value.cover.share, heightM: web.value.cover.heightM }) : web;
          })();
        trees.set(treeKey, reading);
        return reading;
      };
      const drift = startLayer === 'air' || startLayer === 'water';
      const needsWaterFlow = drift && who.parts.water.canSwim;
      const needsWind = drift && who.parts.air.enabled;
      const source: WayReading<AnswerFault> = {
        worldAddress: address,
        radiusM,
        ...(drift ? { drift: true as const } : {}),
        sample(direction, cellM): Result<GroundSample, AnswerFault> {
        const spot = { direction, cellM };
        const ground = land.value.at(spot);
        if (!ground.ok) return ground;
        const wet = water.value.at(spot);
        if (!wet.ok) return wet;
        let wayTerrain = hasWayTerrain(ground.value) ? ground.value.wayTerrain : undefined;
        if (!wayTerrain) {
          if (!hasNormalAndLoose(ground.value)) return failed({ kind: 'part-not-in-yet', what: 'ground and obstacles for ways' });
          const cover = wet.value.bodyKind === 'sea' ? succeeded({ share: 0, heightM: 0 }) : coverAt(direction, cellM);
          if (!cover.ok) return cover;
          wayTerrain = wayTerrainFromGround(ground.value, wet.value, cover.value.share, cover.value.heightM, direction, cellM);
        }
        const surfaceAirM = Math.max(0, wet.value.surfacePresent ? Math.max(ground.value.reliefM, wet.value.surfaceLevelM) : ground.value.reliefM);
        const airCellM = Math.max(cellM, weatherCellM);
        const wCell = cellKey(direction, radiusM, airCellM);
        const altitudeBandM = Math.max(0, Math.round(surfaceAirM / 100) * 100);
        const wKey = `${wCell.key}:${Math.round(airCellM)}:${altitudeBandM}`;
        let weather = weatherCache.get(wKey);
        if (!weather) {
          weather = air.value.at({ direction: wCell.dir, cellM: airCellM, heightM: altitudeBandM });
          weatherCache.set(wKey, weather);
        }
        if (!weather.ok) return weather;
        let windMS: [number, number, number] | undefined;
        if (needsWind) {
          const windBandM = Math.max(0, Math.round((surfaceAirM + (heightM ?? 0)) / 100) * 100);
          const vKey = `${wCell.key}:${Math.round(airCellM)}:${windBandM}`;
          let wind = windCache.get(vKey);
          if (!wind) {
            wind = air.value.windMS({ direction: wCell.dir, cellM: airCellM, heightM: windBandM });
            windCache.set(vKey, wind);
          }
          if (!wind.ok) return wind;
          windMS = [...wind.value];
        }
        const { temperatureK: kelvin, pressurePa } = weather.value;
        const airDensityKgM3 = pressurePa === 0 ? 0 : weather.value.densityKgM3;
        if (typeof airDensityKgM3 !== 'number' || !Number.isFinite(airDensityKgM3))
          return failed({ kind: 'part-not-in-yet', what: 'air density for ways' });
        const { surfaceLevelM } = wet.value;
        const carried = wet.value.surfacePresent && wet.value.iceCarriesKg >= who.parts.body.massKg;
        const surfacePresent = wet.value.surfacePresent && !carried;
        const waterFlowMps: [number, number, number] = surfacePresent && needsWaterFlow ? [...wet.value.flowVectorBodyMS] : [0, 0, 0];
        const { figureRiseM } = ground.value, groundM = carried ? surfaceLevelM : ground.value.reliefM;
        return succeeded({ ...carried ? overIce(wayTerrain, surfaceLevelM, wet.value.iceGrip) : wayTerrain, heightM: groundM, figureRiseM,
          waterSurfaceM: surfacePresent ? surfaceLevelM : null,
          waterDepthM: surfacePresent ? Math.max(0, surfaceLevelM - groundM) : 0,
          waterFlowMps, pressurePa, kelvin, airDensityKgM3, ...(windMS && { windMS }) });
      } };
      const storeKey = `${heightM ?? 0}:${needsTrees ? 1 : 0}:${needsWaterFlow ? 1 : 0}:${needsWind ? 1 : 0}:${who.parts.body.massKg}`;
      let store = stores.get(storeKey);
      if (!store) {
        store = new LazyWayStore(8192);
        stores.set(storeKey, store);
      }
      await nextTurn();
      const result = readWay(who, point(from, startLayer), point(to, startLayer), asked.moment, source, {
        targetResolutionM,
        fineLevel: level,
        coarseLevel: level,
        store,
        maxExpansionsPerSolve: 1800,
      });
      if (result.ok) return result;
      if (result.error.kind !== 'no-way') return failed(result.error);
      return failed({ kind: 'outside-law', law: 'way', says: result.error.why });
    } });
  } };
}

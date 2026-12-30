import { globeSoon } from '../../deep-field/globe';
import { len, unit } from '../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { worldFor } from '../../../engine/run/fields/near';
import { broadGroundM } from '../../../kinds/land/planet/living/ground/broad';
import { groundCauses } from '../../../kinds/land/planet/living/ground/changes';
import { doseHandoffAtPlace } from '../../../makers/cosmos/magnetism/face';
import { sampleClimateAt } from '../../../makers/land/climate';
import { groundRelief } from '../../../makers/land/planet-sites/land/ground/relief';
import { finerClimate } from '../../../makers/land/planet-sites/living/globe';
import { globeOf } from '../../../makers/land/planet-sites/living/ground/relief';
import { livingPlanet } from '../../../makers/land/planet-sites/living/of-body';
import {
  buildWorldProfile,
  placeMatter,
  radiativeWarmthK,
  type PlaceMatterRecord,
} from '../../../makers/land/minerals';
import type { Minerals } from '../../../makers/land/minerals/gives';
import { climateOver } from '../../../search/field/site';
import { landOf, lives } from '../../star-systems/scene';
import type { VerbAsk, VerbFault } from '../../plug/contract';
import type { AnswerFault, Spot } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { Body, StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { TOP_METRE } from './reserves';
import { crustFromGrid, hostMagnetismForBody, worldMagnetismFor } from './site-causes';
import { dirFromLatLon, mapWorld, openHill, targetMetric } from './survey';

type Dir = readonly [number, number, number];

const say = (text: string): Result<never, VerbFault> => failed({ kind: 'usage', say: text });

function selectBody(system: StarSystem | undefined, kindFlag: string | undefined): Result<{ readonly system: StarSystem; readonly body: Body }, VerbFault> {
  if (!system) return say('Visit a star first with go star');
  const worlds = system.bodies.filter(b => b.kind !== 'star');
  if (kindFlag) {
    const found = worlds.find(b => b.id === kindFlag);
    return found ? succeeded({ system, body: found }) : say(`No body ${kindFlag} here`);
  }
  const solid = worlds.filter(b => b.make !== 'giant' && b.make !== 'neptune');
  const chosen = solid.find(b => b.make === 'sea') ?? solid.find(b => b.air > 0) ?? solid[0] ?? worlds[0];
  return chosen ? succeeded({ system, body: chosen }) : say('No planet, moon or small body here');
}

function parseDepthFlag(raw: string | undefined): Result<number, VerbFault> {
  if (raw === undefined) return succeeded(0);
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 1
    ? succeeded(value)
    : say('Give --depth as a share from 0 to 1');
}

function parseCellFlag(raw: string | undefined): Result<number | undefined, VerbFault> {
  if (raw === undefined) return succeeded(undefined);
  const value = Number(raw);
  return Number.isFinite(value) && value > 0
    ? succeeded(value)
    : say('Give --cell as a positive size in metres');
}

function parseGridFlag(raw: string | undefined): Result<readonly [rows: number, cols: number], VerbFault> {
  if (raw === undefined) return succeeded([12, 24] as const);
  const rows = Number(raw);
  if (!Number.isInteger(rows) || rows < 2 || rows > 90) return say('Give --grid between 2 and 90 latitude bands');
  return succeeded([rows, rows * 2] as const);
}

function buildDirectSampler(
  system: StarSystem,
  body: Body,
  moment: Moment,
  depthShare: number,
): Result<{ readonly sampler: Minerals; readonly heightAt?: (dir: Dir) => number }, VerbFault> {
  const planet = livingPlanet(system, body);
  const isGiant = planet.giant || body.make === 'giant' || body.make === 'neptune';
  const hasAir = !isGiant && (planet.pressure > 0 || body.air > 0);
  const globe = !isGiant && lives(system, body) ? globeOf(planet, body.radius) : undefined;
  const dryWorld = !isGiant && !globe ? worldFor(landOf(system, body), body.radius) : undefined;
  const dryHeight = dryWorld ? groundRelief(dryWorld, 0) : undefined;
  const heightAt = globe
    ? (dir: Dir) => broadGroundM(planet, globe, [dir[0], dir[1], dir[2]])
    : dryHeight
      ? (dir: Dir) => dryHeight([dir[0], dir[1], dir[2]])
      : undefined;
  const climate = globe
    ? globe.seasonal
    : hasAir && dryWorld
      ? climateOver(dryWorld, planet)
      : undefined;
  const groundAt = globe
    ? (dir: Dir) => groundCauses(planet, globe, dir)
    : undefined;
  const crustAt = globe?.crust
    ? (dir: Dir) => crustFromGrid(globe.crust!, body.radius, dir)
    : undefined;

  const worldMag = worldMagnetismFor(system, body, moment);
  const hostMagnetism = hostMagnetismForBody(system, body, moment);

  const built = buildWorldProfile({ system, body, moment, groundAt, crustAt, hostMagnetism });
  if (!built.ok) return say(`No minerals there: ${built.error.kind}`);
  const profile = built.value;

  const sampler: Minerals = {
    bodyId: body.id,
    radiusM: body.radius,
    profile,
    at(spot: Spot): Result<PlaceMatterRecord, AnswerFault> {
      const l = len(spot.direction);
      if (!(l > 0 && Number.isFinite(l) && Number.isFinite(spot.cellM) && spot.cellM > 0)) {
        return failed({ kind: 'outside-law', law: 'minerals', says: 'Give a finite direction and positive cell size in metres' });
      }
      const dir = unit(spot.direction, l);
      const heightM = spot.heightM ?? heightAt?.(dir) ?? 0;
      const year = climate ? sampleClimateAt(climate, dir, heightM, moment, globe && finerClimate(globe, [dir[0], dir[1], dir[2]])) : undefined;
      const handoff = worldMag ? doseHandoffAtPlace(worldMag.field, worldMag.wind, [dir[0], dir[1], dir[2]]) : undefined;
      const sampled = placeMatter(profile, {
        dir,
        cellM: spot.cellM,
        depthShare,
        elevationM: heightM,
        ground: groundAt?.(dir),
        crust: crustAt?.(dir),
        temperatureK: year?.annualMeanKelvin ?? (isGiant ? profile.warmthK : radiativeWarmthK(profile.warmthK, dir)),
        rainMYr: year?.annualRainMYr ?? 0,
        runoffMYr: year?.annualRunoffMYr ?? 0,
        dipoleSurfaceT: handoff?.dipoleSurfaceT ?? 0,
        ...handoff && { magneticLatRad: handoff.magneticLatRad },
        windDensityCm3: handoff?.windDensityCm3 ?? 6.5,
        ...hostMagnetism?.beltDoseSvYr !== undefined && { hostBeltDoseSvYr: hostMagnetism.beltDoseSvYr },
      });
      return sampled.ok ? sampled : failed({ kind: 'outside-law', law: 'minerals', says: sampled.error.kind });
    },
  };
  return succeeded({ sampler, heightAt });
}

async function openForVerb(
  ask: VerbAsk,
  body: Body,
  system: StarSystem,
  depthShare: number,
): Promise<Result<{ readonly sampler: Minerals; readonly heightAt?: (dir: Dir) => number }, VerbFault>> {
  const planet = livingPlanet(system, body);
  const isGiant = planet.giant || body.make === 'giant' || body.make === 'neptune';
  if (!isGiant && lives(system, body)) {
    const held = await globeSoon(planet, body.radius);
    if (!held.ok) return held;
  }
  const heightAt = (() => {
    if (isGiant) return undefined;
    if (lives(system, body)) {
      const globe = globeOf(planet, body.radius);
      return (dir: Dir) => broadGroundM(planet, globe, [dir[0], dir[1], dir[2]]);
    }
    const world = worldFor(landOf(system, body), body.radius);
    const fn = groundRelief(world, 0);
    return (dir: Dir) => fn([dir[0], dir[1], dir[2]]);
  })();

  if (depthShare === 0 && ask.address && ask.take) {
    const parsed = placeParts(ask.address);
    if (parsed.ok && parsed.value.star) {
      const bodyAddress = placeKey({ galaxy: parsed.value.galaxy, star: parsed.value.star, body: body.id });
      const face = await ask.take('minerals');
      if (face.ok) {
        const opened = await face.value.of({ address: bodyAddress, moment: ask.moment });
        if (opened.ok) return succeeded({ sampler: opened.value, heightAt });
      }
    }
  }
  return buildDirectSampler(system, body, ask.moment, depthShare);
}

export async function mineralsVerb(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const first = ask.args[0]?.toLowerCase();
  if (first === 'reserves' || first === 'resources') {
    const address = ask.flags.address ?? ask.address;
    if (!address) return say('Give a body address with --address');
    const opened = await atPlace(ask.take, 'minerals', { address, moment: ask.moment });
    if (!opened.ok) return opened;
    const craft = { maxDepthM: Number(ask.flags.dig ?? TOP_METRE.maxDepthM), minGradeShare: Number(ask.flags.grade ?? TOP_METRE.minGradeShare) };
    const missing = failed({ kind: 'part-not-in-yet', what: 'ore and soil reserves in this surface' } as const);
    if (first === 'reserves') return opened.value.survey?.(craft) ?? missing;
    const point = readDirection(ask.args.slice(1));
    if (!point.ok) return point;
    const cell = parseCellFlag(ask.flags.cell);
    if (!cell.ok) return cell;
    const spot = { direction: [...point.value] as Spot['direction'], cellM: cell.value ?? 1000 };
    const read = opened.value.groundResources?.(spot, craft) ?? missing;
    return read.ok ? succeeded({ address, moment: String(ask.moment), spot, ...read.value }) : read;
  }
  const depth = parseDepthFlag(ask.flags.depth);
  if (!depth.ok) return depth;
  const cell = parseCellFlag(ask.flags.cell);
  if (!cell.ok) return cell;

  if (ask.flags.address) {
    if (ask.flags.kind || first === 'map' || first === 'hill') return say('Use --address with latitude and longitude for a point reading');
    const point = readDirection(ask.args);
    if (!point.ok) return point;
    const opened = await atPlace(ask.take, 'minerals', { address: ask.flags.address, moment: ask.moment });
    if (!opened.ok) return opened;
    const sampler = opened.value;
    return mineralPoint(sampler, point.value, cell.value, undefined, depth.value);
  }
  const picked = selectBody(ask.system, ask.flags.kind);
  if (!picked.ok) return picked;
  const { system, body } = picked.value;
  if (first === 'map' || first === 'hill') {
    const metric = targetMetric(ask.args[1] ?? 'iron');
    if (!metric.ok) return metric;
    const opened = await openForVerb(ask, body, system, depth.value);
    if (!opened.ok) return opened;
    if (first === 'map') {
      const grid = parseGridFlag(ask.flags.grid);
      if (!grid.ok) return grid;
      return mapWorld(opened.value.sampler, metric.value, grid.value[0], grid.value[1], cell.value, opened.value.heightAt);
    }
    return openHill(opened.value.sampler, metric.value, opened.value.heightAt);
  }

  const point = readDirection(ask.args);
  if (!point.ok) return point;
  const opened = await openForVerb(ask, body, system, depth.value);
  if (!opened.ok) return opened;
  return mineralPoint(opened.value.sampler, point.value, cell.value, opened.value.heightAt?.(point.value));
}

function readDirection(args: readonly string[]): Result<Dir, VerbFault> {
  const [lat, lon] = args.map(Number);
  if (args.length !== 2 || !(Math.abs(lat!) <= 90) || !Number.isFinite(lon!)) {
    return say('Give latitude and longitude in degrees, or use minerals map [WHAT] or minerals hill [WHAT]');
  }
  return succeeded(dirFromLatLon(lat!, lon!));
}

function mineralPoint(sampler: Minerals, dir: Dir, requestedM?: number, heightM?: number, depthShare = 0) {
  const cellM = requestedM ?? Math.max(1e3, sampler.radiusM / 128);
  const spot: Spot = { direction: [...dir], cellM, heightM };
  const sampled = depthShare === 0 ? sampler.at(spot)
    : 'atDepth' in sampler && typeof sampler.atDepth === 'function'
      ? (sampler as import('./face').DepthMinerals).atDepth(spot, depthShare)
      : failed({ kind: 'part-not-in-yet', what: 'minerals below the surface at this address' });
  if (!sampled.ok) return sampled;
  return succeeded({
    body: sampler.bodyId,
    regime: sampler.profile.regime,
    cellM,
    ...heightM !== undefined && { elevationM: Math.round(heightM) },
    ...sampled.value,
  });
}

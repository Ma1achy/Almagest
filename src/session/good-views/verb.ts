import { PI, unit } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { placeKey, placeParts, type PlaceKey, type PlaceParts } from '../../universe/address/place-key';
import { moment as toMoment, nearestSteps, type Moment } from '../../universe/time/clock';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { viewFaultWords } from './faults';
import type { ViewOfferQuery, ViewSpotQuery } from './gives';
import { tileCenterDirection } from './sample';

const RAD_PER_DEG = PI / 180;
const usage = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

function parseOptionalNumber(raw: string | undefined, name: string, positiveOnly = false): Result<number | undefined, VerbFault> {
  if (raw === undefined || raw === '') return succeeded(undefined);
  const value = Number(raw);
  if (!Number.isFinite(value) || (positiveOnly && !(value > 0))) {
    return usage(`Give --${name} a valid${positiveOnly ? ' positive' : ''} number.`);
  }
  return succeeded(value);
}

function parseDirectionFlag(raw: string): Result<Vec3, VerbFault> {
  const parts = raw.split(',').map(Number);
  if (parts.length !== 3 || !parts.every(Number.isFinite)) {
    return usage('Give --direction as three comma-separated numbers X,Y,Z.');
  }
  const length = Math.hypot(parts[0]!, parts[1]!, parts[2]!);
  if (!(length > 1e-12)) return usage('Give a non-zero surface direction.');
  return succeeded(unit([parts[0]!, parts[1]!, parts[2]!], length));
}

function parseLatLon(latRaw: string, lonRaw: string): Result<Vec3, VerbFault> {
  const latDeg = Number(latRaw);
  const lonDeg = Number(lonRaw);
  if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg) || Math.abs(latDeg) > 90) {
    return usage('Give latitude in [-90, 90] and finite longitude in degrees.');
  }
  const lat = latDeg * RAD_PER_DEG;
  const lon = lonDeg * RAD_PER_DEG;
  return succeeded([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]);
}

function resolveAddress(
  firstArg: string | undefined,
  restArgs: readonly string[],
  flagAddress: string | undefined,
  visitedAddress: string | null,
): Result<{ readonly address: PlaceKey; readonly parts: PlaceParts; readonly coordArgs: readonly string[] }, VerbFault> {
  if (flagAddress) {
    const parsed = placeParts(flagAddress);
    if (!parsed.ok || !parsed.value.body) return usage('Give a world place key in --address (galaxy>star>body).');
    const coordArgs = firstArg !== undefined ? [firstArg, ...restArgs] : restArgs;
    return succeeded({ address: flagAddress, parts: parsed.value, coordArgs });
  }
  if (firstArg) {
    const parsed = placeParts(firstArg);
    if (parsed.ok && parsed.value.body) {
      return succeeded({ address: firstArg, parts: parsed.value, coordArgs: restArgs });
    }
  }
  if (visitedAddress) {
    const parsed = placeParts(visitedAddress);
    if (parsed.ok && parsed.value.body) {
      const coordArgs = firstArg !== undefined ? [firstArg, ...restArgs] : restArgs;
      return succeeded({ address: visitedAddress, parts: parsed.value, coordArgs });
    }
  }
  return usage('Choose a world place key (galaxy>star>body) or visit a world first.');
}

function resolveMoment(atFlag: string | undefined, baseMoment: Moment): Result<Moment, VerbFault> {
  if (atFlag === undefined || atFlag === '') return succeeded(baseMoment);
  const seconds = Number(atFlag);
  if (!Number.isFinite(seconds)) return usage('Give --at in seconds.');
  return succeeded(toMoment(nearestSteps(seconds)));
}

function resolveSpotDirection(
  coordArgs: readonly string[],
  directionFlag: string | undefined,
  parts: PlaceParts,
  fallbackDefault: boolean,
): Result<Vec3 | undefined, VerbFault> {
  if (directionFlag) return parseDirectionFlag(directionFlag);
  if (coordArgs.length === 2) return parseLatLon(coordArgs[0]!, coordArgs[1]!);
  if (coordArgs.length !== 0) return usage('Give both LAT and LON in degrees, or use --direction X,Y,Z.');
  if (parts.ground) return succeeded(tileCenterDirection(parts.ground));
  return succeeded(fallbackDefault ? [1, 0, 0] : undefined);
}

export async function goodViewsVerb(ask: VerbAsk): Promise<Result<object, VerbFault>> {
  const [action = 'offers', first, ...rest] = ask.args;
  if (action !== 'offers' && action !== 'score' && action !== 'why' && action !== 'hours' && action !== 'check') {
    return usage('Use good-views offers, score, why, hours, or check.');
  }

  const target = resolveAddress(first, rest, ask.flags.address, ask.address);
  if (!target.ok) return target;
  const date = resolveMoment(ask.flags.at, ask.moment);
  if (!date.ok) return date;

  const cellRead = parseOptionalNumber(ask.flags.cell, 'cell', true);
  if (!cellRead.ok) return cellRead;
  const mostRead = parseOptionalNumber(ask.flags.most, 'most', true);
  if (!mostRead.ok) return mostRead;
  const radiusRead = parseOptionalNumber(ask.flags.distance, 'distance', true);
  if (!radiusRead.ok) return radiusRead;
  const spanRead = parseOptionalNumber(ask.flags.span, 'span', true);
  if (!spanRead.ok) return spanRead;
  const bearingRead = parseOptionalNumber(ask.flags.bearing, 'bearing', false);
  if (!bearingRead.ok) return bearingRead;
  const fovRead = parseOptionalNumber(ask.flags.fov, 'fov', true);
  if (!fovRead.ok) return fovRead;
  const heightRead = parseOptionalNumber(ask.flags.height, 'height', true);
  if (!heightRead.ok) return heightRead;

  const opened = await atPlace(ask.take, 'good-views', { address: target.value.address, moment: date.value });
  if (!opened.ok) return opened;
  const views = opened.value;
  const unavailable = views.unavailable.map(entry => ({
    face: entry.face,
    fault: viewFaultWords(entry.fault),
  }));

  if (action === 'offers' || action === 'check') {
    const dirRead = resolveSpotDirection(target.value.coordArgs, ask.flags.direction, target.value.parts, false);
    if (!dirRead.ok) return dirRead;
    const cellM = cellRead.value ?? Math.max(16, Math.min(400, views.radiusM * 0.00012));
    const query: ViewOfferQuery = {
      most: mostRead.value ?? 10,
      cellM,
      ...(dirRead.value && { around: { direction: dirRead.value, cellM } }),
      ...(radiusRead.value !== undefined && { radiusM: radiusRead.value }),
      ...(spanRead.value !== undefined && { spanHours: spanRead.value }),
    };
    const offers = await views.offers(query);
    if (!offers.ok) return offers;
    if (action === 'check') {
      const likedCount = offers.value.filter(mark => mark.score.liked).length;
      const top = offers.value[0];
      return succeeded({
        address: views.address,
        momentTicks: String(date.value),
        dayS: views.dayS,
        offerCount: offers.value.length,
        likedCount,
        topScore: top?.score.total ?? null,
        topReason: top?.reason ?? null,
        unavailable,
        movedVisitor: false,
        changedLight: false,
      });
    }
    return succeeded({
      address: views.address,
      momentTicks: String(date.value),
      dayS: views.dayS,
      unavailable,
      offers: offers.value,
    });
  }

  if (action === 'why' && target.value.coordArgs.length === 0 && !ask.flags.direction && !target.value.parts.ground) {
    const offers = await views.offers({
      most: 1,
      ...(cellRead.value !== undefined && { cellM: cellRead.value }),
      ...(spanRead.value !== undefined && { spanHours: spanRead.value }),
    });
    if (!offers.ok) return offers;
    const best = offers.value[0];
    if (!best) return failed({ kind: 'nothing-there', address: views.address, what: 'any scored view offer' });
    return succeeded({
      address: best.address,
      worldAddress: best.worldAddress,
      momentTicks: String(best.hour.moment),
      reason: best.reason,
      score: best.score,
      stand: best.stand,
      lens: best.lens,
      hour: best.hour,
      events: best.events,
      causes: best.causes,
      unavailable,
    });
  }

  const dirRead = resolveSpotDirection(target.value.coordArgs, ask.flags.direction, target.value.parts, true);
  if (!dirRead.ok) return dirRead;
  const spot: ViewSpotQuery = {
    direction: dirRead.value!,
    cellM: cellRead.value ?? Math.max(16, Math.min(200, views.radiusM * 0.00005)),
    ...(bearingRead.value !== undefined && { bearingDeg: bearingRead.value }),
    ...(fovRead.value !== undefined && { fovYDeg: fovRead.value }),
    ...(heightRead.value !== undefined && { eyeHeightM: heightRead.value }),
    ...(spanRead.value !== undefined && { spanHours: spanRead.value }),
  };

  if (action === 'hours') {
    const readings = await views.hoursAt(spot);
    if (!readings.ok) return readings;
    const best = [...readings.value].sort((a, b) => b.score.total - a.score.total)[0] ?? null;
    return succeeded({
      address: placeKey({ galaxy: target.value.parts.galaxy, star: target.value.parts.star, body: target.value.parts.body }),
      momentTicks: String(date.value),
      dayS: views.dayS,
      direction: spot.direction,
      unavailable,
      best,
      readings: readings.value,
    });
  }

  const mark = await views.at(spot);
  if (!mark.ok) return mark;
  if (action === 'why') {
    return succeeded({
      address: mark.value.address,
      worldAddress: mark.value.worldAddress,
      momentTicks: String(mark.value.hour.moment),
      reason: mark.value.reason,
      score: mark.value.score,
      stand: mark.value.stand,
      lens: mark.value.lens,
      hour: mark.value.hour,
      events: mark.value.events,
      causes: mark.value.causes,
      unavailable,
    });
  }
  return succeeded({
    address: mark.value.address,
    momentTicks: String(mark.value.hour.moment),
    unavailable,
    mark: mark.value,
  });
}

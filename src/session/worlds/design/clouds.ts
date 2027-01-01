import { each } from '../../../core/math/geometry/components';
import { add, dot, unit, type Vector3 } from '../../../core/math/vec';
import { eastNorth } from '../../../core/physics/frames/stand';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { failed, succeeded } from '../../../core/result';
import { convertVector } from '../../../core/physics/frames/coordinates';
import { turnedFrame, type Sphere } from '../../../engine/simulate/worlds/scene';
import { cloudClock, packPuffVolume, puffAt, puffGone, type Born } from '../../../engine/render/volume/clouds/puffs';
import { packDenseVolume } from '../../../engine/render/volume/clouds/dense';
import type { VolumeBoundRecord } from '../../../engine/render/volume/march/layout';
import type { AtmosphericBox, CloudBrick, CloudColumn, Clouds, Medium } from '../../../engine/render/volume/clouds/gives';
import { alongAxes, altitudeOver, figureRiseM, placedOver, toBall } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import { PAINT_UM } from '../../../makers/land/planet-sites/land/paint';
import { siteOf, there } from '../../../makers/land/planet-sites/site-place';
import { recordedSite, type RisingSteam } from '../../../makers/land/terrain/site';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { lightHere, starsOver } from '../../surface/sphere';
import type { Moment } from '../../../universe/time/clock';
import type { Design } from './index';

// source: ESTIMATE, drops of steam fog over hot water are 4 to 10 um across the radius; index of water at 0.55 um
const DROP_RADIUS_UM = 6, WATER_INDEX = 1.333;
const WATER_KG_M3 = 1000, M_PER_KM = 1000;
// source: OURS, a box of steam holds its block of densities so many times finer than its own cells; the first box is at most so many half widths of the steam
const FINER = 8, WIDEST_BOX = 8;
const CLEAR: Medium = { waterKgM3: 0, iceShare: 0, extinctionPerKm: 0, dustOpticalDepth: 0, rainPerKm: 0, radiusUm: 0, refractiveIndex: 0, cover: 0 };

function mediumOf(lossPerM: number): Medium {
  if (!(lossPerM > 0)) return CLEAR;
  // source: large drops take twice their cross-section, so mass = 2/3 density radius extinction
  const waterKgM3 = 2 / 3 * WATER_KG_M3 * DROP_RADIUS_UM * 1e-6 * lossPerM;
  return { ...CLEAR, waterKgM3, extinctionPerKm: lossPerM * M_PER_KM, radiusUm: DROP_RADIUS_UM, refractiveIndex: WATER_INDEX, cover: 1 };
}

function near({ middle: [x, y], halfM }: RisingSteam, atX: number, atY: number, reachM: number) {
  return Math.max(Math.abs(atX - x), Math.abs(atY - y)) < halfM + reachM;
}

interface Rising { readonly steam: RisingSteam; readonly born?: readonly Born[]; readonly untilS?: number; readonly middle: Vector3; at(direction: Vector3): readonly [x: number, y: number, here: boolean] }
const BIRTH_WORDS = 14;
// source: OURS, the air of a design stands still, for it has no weather of its own yet
const STILL: Vector3 = [0, 0, 0];
async function trailBehind(craft: string, design: Design, sphere: Sphere, moment: Moment): Promise<Answer<Rising | undefined>> {
  const [{ AHEAD_S, trailSoon }, { smokeFrom }, { flightSeconds, fromFlight }] = await Promise.all([import('../../../kinds/built/plume/jobs'), import('../../../makers/built/made/plumes/smoke'), import('./flights')]);
  const timeS = flightSeconds(moment), nowS = cloudClock(moment), made = await trailSoon(craft, timeS);
  if (!made.ok) return made;
  const scene = { ...design.scene, time: moment }, ground = turnedFrame(scene, sphere), all = made.value, { radiusM } = sphere;
  const onGround = (i: number) => convertVector(fromFlight([all[i]!, all[i + 1]!, all[i + 2]!]), ground.parent!, ground) as Vector3;
  const born = Array.from({ length: all.length / BIRTH_WORDS }, (_, n): Born => { const i = BIRTH_WORDS * n, atM = onGround(i + 2);
    return { bornS: nowS + all[i + 1]! - timeS, atM, drift: onGround(i + 5), grow: all[i + 8]!, wideM: all[i + 9]!, covers: all[i + 10]!, longM: all[i + 11]!, until: all[i + 12]!, burnt: all[i + 13]!, windMS: STILL }; }).filter(one => !puffGone(one, nowS)).sort((a, b) => a.bornS - b.bornS);
  if (!born.length) return succeeded(undefined);
  const up = unit(born.at(-1)!.atM), [x, y] = eastNorth(up);
  const puffsAt = (timeOf: (one: Born) => number) => smokeFrom(born.flatMap(one => { const puff = puffAt(one, timeOf(one)); return puff ? [dot(puff.atM, x), dot(puff.atM, y), altitudeOver(sphere, puff.atM), puff.radiusM, puff.lossPerM] : []; }), 0);
  // source: OURS, the trail is as far across as it will be before it is made again, when the puffs that are yet to be born are a second old
  const whole = puffsAt(({ bornS }) => Math.max(nowS, bornS + 1)), now = puffsAt(() => nowS), steam = whole && { ...whole, lossPerM: now?.lossPerM ?? (() => 0) };
  return succeeded(steam && { steam, born, untilS: nowS + AHEAD_S, ...flatOver(steam, { x, y, up }, radiusM) });
}
function flatOver({ middle: [midX, midY] }: RisingSteam, { x, y, up }: { readonly x: Vector3; readonly y: Vector3; readonly up: Vector3 }, radiusM: number): Pick<Rising, 'middle' | 'at'> {
  return { middle: unit(add(add(up, x, midX / radiusM), y, midY / radiusM)), at: direction => [radiusM * dot(direction, x), radiusM * dot(direction, y), dot(direction, up) > 0] };
}
async function risingOver(design: Design, sphere: Sphere, moment: Moment): Promise<Answer<Rising | undefined>> {
  const { land, smoke, radiusM } = sphere, site = land && siteOf(land.made), place = site && recordedSite(site.site, PAINT_UM);
  if (place?.steam) return succeeded({ steam: place.steam, at: direction => place.flat(direction), middle: unit(there({ R: radiusM, from: [0, 0] }, ...place.steam.middle, 0)) });
  if (smoke && 'flight' in smoke) return trailBehind(smoke.flight, design, sphere, moment);
  const steam = smoke && (await import('../../../makers/built/made/plumes/smoke')).smokeOf(smoke.line);
  return succeeded(steam && { steam, ...flatOver(steam, smoke, radiusM) });
}

export async function designClouds(asked: PlaceAsked, design: Design, body: string | undefined, take: Take): Promise<Answer<Clouds>> {
  const sphere = design.scene.spheres.find(({ id }) => id === body);
  const found = sphere ? await risingOver(design, sphere, asked.moment) : succeeded(undefined);
  if (!found.ok) return found;
  const rising = found.value;
  if (!sphere || !rising) return failed({ kind: 'nothing-there', address: asked.address, what: 'clouds or steam in this design' });
  const light = await lightHere(take, asked);
  if (!light.ok) return light;
  const { radiusM } = sphere;
  const { steam, at, middle, born, untilS = 0 } = rising;
  const column = (spot: Spot): Answer<CloudColumn> => {
    const { cellM } = spot, up = unit(spot.direction), [x, y, here] = at(up);
    const varying = here && near(steam, x, y, VT_INTERIOR * cellM);
    return succeeded({
      up, cellM, surfaceM: radiusM + figureRiseM(sphere.land?.datum, radiusM, up), varying, nearby: column,
      topM: varying ? steam.topM : 0, boundariesM: varying ? [0, steam.lowM, steam.topM] : [0],
      empty: (lowM, highM) => !varying || highM <= steam.lowM || lowM >= steam.topM,
      sample(lowM, highM, direction = up, widthM = cellM) {
        const [eastM, northM, there] = at(direction);
        return there && near(steam, eastM, northM, 0) ? mediumOf(steam.lossPerM(eastM, northM, (lowM + highM) / 2, Math.max(widthM, highM - lowM))) : CLEAR;
      },
      incident: (heightM, bands, eyeM) => light.value.incident({ direction: up, cellM, heightM, eyeM }, bands),
    });
  };
  const middleM = placedOver(sphere, middle, (steam.lowM + steam.topM) / 2), ball = toBall(sphere), middleInBallM = alongAxes(middleM, ball);
  // source: OURS, the one box that holds the middle of a small steam gives all of it, so that no joint cuts it
  const holds = (centreM: Vector3, reachM: number) => centreM.every((x, i) => middleM[i]! >= x - reachM / Math.sqrt(3) && middleM[i]! < x + reachM / Math.sqrt(3));
  const spanM = 2 * Math.hypot(steam.halfM * Math.SQRT2, (steam.topM - steam.lowM) / 2) + 8 * steam.finestM;
  const [east, north] = eastNorth(middle), stepRad = 1e-6;
  const [midX, midY] = at(middle), [xE, yE] = at(unit(add(middle, east, stepRad))), [xN, yN] = at(unit(add(middle, north, stepRad)));
  const [xOfE, yOfE, xOfN, yOfN] = [xE - midX, yE - midY, xN - midX, yN - midY].map(x => x / (stepRad * radiusM)) as [number, number, number, number];
  // source: OURS, the square of the smoke stands turned in that of the block, which is as wide as it needs for it
  const wideM = steam.halfM * Math.max(Math.abs(xOfE) + Math.abs(yOfE), Math.abs(xOfN) + Math.abs(yOfN));
  const star = starsOver(design, sphere, asked.moment)[0]?.positionM ?? middle;
  const volume = (box: AtmosphericBox, _eyeM: Vector3, _bands: Bands, cellM: number): Answer<VolumeBoundRecord | undefined> => {
    const edgeM = box.mostM[0] - box.leastM[0];
    if (edgeM > WIDEST_BOX * steam.halfM) return succeeded(undefined);
    // source: OURS, a trail is walked by steps of a third of its narrowest puff
    if (born) return succeeded(packPuffVolume({ born, toBall: ball, up: middle, cellM: Math.max(Math.min(...born.map(({ wideM }) => wideM)) / 3, cellM / FINER), untilS }, radiusM, star));
    const fineM = Math.max(steam.finestM, cellM / FINER);
    return succeeded(packDenseVolume({ up: unit(alongAxes(middle, ball)), halfM: wideM, lowM: steam.lowM, topM: steam.topM, cellM: fineM,
      extinctionPerKm: (eastM, northM, heightM) => M_PER_KM * steam.lossPerM(midX + xOfE * eastM + xOfN * northM, midY + yOfE * eastM + yOfN * northM, heightM, fineM) },
    radiusM, { leastM: each(i => middleInBallM[i]! - spanM / 2), sizeM: [spanM, spanM, spanM] }, alongAxes(star, ball)));
  };
  return succeeded({ holds, moment: asked.moment, widestM: WIDEST_BOX * steam.halfM, finestM: 1.5 * steam.finestM * FINER, column, volume,
    brick: (): Answer<CloudBrick> => failed({ kind: 'part-not-in-yet', what: 'the mass of this steam by cells' }) });
}

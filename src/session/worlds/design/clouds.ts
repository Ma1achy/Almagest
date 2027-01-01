import { each } from '../../../core/math/geometry/components';
import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { eastNorth } from '../../../core/physics/frames/stand';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { failed, succeeded } from '../../../core/result';
import { convertVector } from '../../../core/physics/frames/coordinates';
import { turnedFrame, type Sphere } from '../../../engine/simulate/worlds/scene';
import { packDenseVolume } from '../../../engine/render/volume/clouds/dense';
import type { VolumeBoundRecord } from '../../../engine/render/volume/march/layout';
import type { AtmosphericBox, CloudBrick, CloudColumn, Clouds, Medium } from '../../../engine/render/volume/clouds/gives';
import { PAINT_UM } from '../../../makers/land/planet-sites/land/paint';
import { siteOf, there } from '../../../makers/land/planet-sites/site-place';
import { recordedSite, type RisingSteam } from '../../../makers/land/terrain/site';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { lightHere, starsOver } from '../../surface/sphere';
import type { Moment } from '../../../universe/time/clock';
import { sceneOfDesign, type Design } from './index';
import { flamesOver } from './flames';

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

interface Rising { readonly steam: RisingSteam; readonly middle: Vector3; at(direction: Vector3): readonly [x: number, y: number, here: boolean] }
// source: OURS, of the trail of a craft the part that is seen from beside it; farther back it thins out and is left away
const TRAIL_M = 2500;
async function trailBehind(craft: string, design: Design, sphere: Sphere, moment: Moment): Promise<Answer<Rising | undefined>> {
  const [{ trailSoon }, { smokeFrom }, { flightSeconds, fromFlight }] = await Promise.all([import('../../../kinds/built/plume/jobs'), import('../../../makers/built/made/plumes/smoke'), import('./flights')]);
  const made = await trailSoon(craft, flightSeconds(moment));
  if (!made.ok) return made;
  const scene = { ...design.scene, time: moment }, ground = turnedFrame(scene, sphere), all = made.value, { radiusM } = sphere;
  const last = all.length - 5;
  if (last < 0) return succeeded(undefined);
  const placeOf = (i: number) => convertVector(fromFlight([all[i]!, all[i + 1]!, all[i + 2]!]), ground.parent!, ground) as Vector3;
  const head = placeOf(last), up = unit(head), [x, y] = eastNorth(up), puffs: number[] = [];
  for (let i = 0; i <= last; i += 5) {
    const at = placeOf(i);
    if (len(sub(at, head)) < TRAIL_M) puffs.push(dot(at, x), dot(at, y), len(at) - radiusM, all[i + 3]!, all[i + 4]!);
  }
  const steam = smokeFrom(puffs, 0);
  return succeeded(steam && { steam, ...flatOver(steam, { x, y, up }, radiusM) });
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
  const { steam, at, middle } = rising;
  const column = (spot: Spot): Answer<CloudColumn> => {
    const { cellM } = spot, up = unit(spot.direction), [x, y, here] = at(up);
    const varying = here && near(steam, x, y, VT_INTERIOR * cellM);
    return succeeded({
      up, cellM, surfaceM: radiusM, varying, nearby: column,
      topM: varying ? steam.topM : 0, boundariesM: varying ? [0, steam.lowM, steam.topM] : [0],
      empty: (lowM, highM) => !varying || highM <= steam.lowM || lowM >= steam.topM,
      sample(lowM, highM, direction = up, widthM = cellM) {
        const [eastM, northM, there] = at(direction);
        return there && near(steam, eastM, northM, 0) ? mediumOf(steam.lossPerM(eastM, northM, (lowM + highM) / 2, Math.max(widthM, highM - lowM))) : CLEAR;
      },
      incident: (heightM, bands, eyeM) => light.value.incident({ direction: up, cellM, heightM, eyeM }, bands),
    });
  };
  const middleM = scale(middle, radiusM + (steam.lowM + steam.topM) / 2);
  // source: OURS, the one box that holds the middle of a small steam gives all of it, so that no joint cuts it
  const holds = (centreM: Vector3, reachM: number) => centreM.every((x, i) => middleM[i]! >= x - reachM / Math.sqrt(3) && middleM[i]! < x + reachM / Math.sqrt(3));
  const spanM = 2 * Math.hypot(steam.halfM * Math.SQRT2, (steam.topM - steam.lowM) / 2) + 8 * steam.finestM;
  const [east, north] = eastNorth(middle), stepRad = 1e-6;
  const [midX, midY] = at(middle), [xE, yE] = at(unit(add(middle, east, stepRad))), [xN, yN] = at(unit(add(middle, north, stepRad)));
  const [xOfE, yOfE, xOfN, yOfN] = [xE - midX, yE - midY, xN - midX, yN - midY].map(x => x / (stepRad * radiusM)) as [number, number, number, number];
  // source: OURS, the square of the smoke stands turned in that of the block, which is as wide as it needs for it
  const wideM = steam.halfM * Math.max(Math.abs(xOfE) + Math.abs(yOfE), Math.abs(xOfN) + Math.abs(yOfN));
  const star = starsOver(design, sphere, asked.moment)[0]?.positionM ?? middle;
  const scene = sceneOfDesign(design, asked.moment), flames = flamesOver(scene, turnedFrame(scene, sphere));
  const volume = (box: AtmosphericBox, _eyeM: Vector3, _bands: Bands, cellM: number): Answer<VolumeBoundRecord | undefined> => {
    const edgeM = box.mostM[0] - box.leastM[0];
    if (edgeM > WIDEST_BOX * steam.halfM) return succeeded(undefined);
    const fineM = Math.max(steam.finestM, cellM / FINER);
    return succeeded(packDenseVolume({ up: middle, halfM: wideM, lowM: steam.lowM, topM: steam.topM, cellM: fineM, flames,
      extinctionPerKm: (eastM, northM, heightM) => M_PER_KM * steam.lossPerM(midX + xOfE * eastM + xOfN * northM, midY + yOfE * eastM + yOfN * northM, heightM, fineM) },
    radiusM, { leastM: each(i => middleM[i]! - spanM / 2), sizeM: [spanM, spanM, spanM] }, star));
  };
  return succeeded({ holds, widestM: WIDEST_BOX * steam.halfM, finestM: 1.5 * steam.finestM * FINER, column, volume,
    brick: (): Answer<CloudBrick> => failed({ kind: 'part-not-in-yet', what: 'the mass of this steam by cells' }) });
}

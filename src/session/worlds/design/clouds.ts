import { WATER_VAPOUR } from '../../../core/physics/matter/vapour';
import { each } from '../../../core/math/geometry/components';
import { add, scale, unit, type Vector3 } from '../../../core/math/vec';
import { eastNorth } from '../../../core/physics/frames/stand';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { failed, succeeded } from '../../../core/result';
import { packDenseVolume } from '../../../engine/render/volume/clouds/dense';
import type { VolumeBoundRecord } from '../../../engine/render/volume/march/layout';
import type { AtmosphericBox, CloudBrick, CloudColumn, Clouds, Medium } from '../../../engine/render/volume/clouds/gives';
import { PAINT_UM } from '../../../makers/land/planet-sites/land/paint';
import { siteOf, there } from '../../../makers/land/planet-sites/site-place';
import { recordedSite, type RisingSteam } from '../../../makers/land/terrain/site';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { lightHere, starsOver } from '../../surface/sphere';
import type { Design } from './index';

// source: ESTIMATE, drops of steam fog over hot water are 4 to 10 um across the radius; index of water at 0.55 um
const DROP_RADIUS_UM = 6;
const WATER_KG_M3 = 1000, M_PER_KM = 1000;
// source: OURS, a box of steam holds its block of densities so many times finer than its own cells; the first box is at most so many half widths of the steam
const FINER = 8, WIDEST_BOX = 8;
const CLEAR: Medium = { waterKgM3: 0, iceShare: 0, extinctionPerKm: 0, dustOpticalDepth: 0, rainPerKm: 0, radiusUm: 0, refractiveIndex: 0, cover: 0 };

function mediumOf(lossPerM: number): Medium {
  if (!(lossPerM > 0)) return CLEAR;
  // source: large drops take twice their cross-section, so mass = 2/3 density radius extinction
  const waterKgM3 = 2 / 3 * WATER_KG_M3 * DROP_RADIUS_UM * 1e-6 * lossPerM;
  return { ...CLEAR, waterKgM3, extinctionPerKm: lossPerM * M_PER_KM, radiusUm: DROP_RADIUS_UM, refractiveIndex: WATER_VAPOUR.refractiveIndex, cover: 1 };
}

function near({ middle: [x, y], halfM }: RisingSteam, atX: number, atY: number, reachM: number) {
  return Math.max(Math.abs(atX - x), Math.abs(atY - y)) < halfM + reachM;
}

export async function designClouds(asked: PlaceAsked, design: Design, body: string | undefined, take: Take): Promise<Answer<Clouds>> {
  const sphere = design.scene.spheres.find(({ id }) => id === body);
  const site = sphere?.land && siteOf(sphere.land.made);
  const place = site && recordedSite(site.site, PAINT_UM), steam = place?.steam;
  if (!sphere || !steam) return failed({ kind: 'nothing-there', address: asked.address, what: 'clouds or steam in this design' });
  const light = await lightHere(take, asked);
  if (!light.ok) return light;
  const { radiusM } = sphere;
  const at = (direction: Vector3) => place.flat(direction);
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
  const middle = unit(there({ R: radiusM, from: [0, 0] }, ...steam.middle, 0)), middleM = scale(middle, radiusM + (steam.lowM + steam.topM) / 2);
  // source: OURS, the one box that holds the middle of a small steam gives all of it, so that no joint cuts it
  const holds = (centreM: Vector3, reachM: number) => centreM.every((x, i) => middleM[i]! >= x - reachM / Math.sqrt(3) && middleM[i]! < x + reachM / Math.sqrt(3));
  const spanM = 2 * Math.hypot(steam.halfM * Math.SQRT2, (steam.topM - steam.lowM) / 2) + 8 * steam.finestM;
  const [east, north] = eastNorth(middle), stepRad = 1e-6;
  const [midX, midY] = at(middle), [xE, yE] = at(unit(add(middle, east, stepRad))), [xN, yN] = at(unit(add(middle, north, stepRad)));
  const [xOfE, yOfE, xOfN, yOfN] = [xE - midX, yE - midY, xN - midX, yN - midY].map(x => x / (stepRad * radiusM)) as [number, number, number, number];
  const star = starsOver(design, sphere, asked.moment)[0]?.positionM ?? middle;
  const volume = (box: AtmosphericBox, _eyeM: Vector3, _bands: Bands, cellM: number): Answer<VolumeBoundRecord | undefined> => {
    const edgeM = box.mostM[0] - box.leastM[0];
    if (edgeM > WIDEST_BOX * steam.halfM) return succeeded(undefined);
    const fineM = Math.max(steam.finestM, cellM / FINER);
    return succeeded(packDenseVolume({ up: middle, halfM: steam.halfM * Math.SQRT2, lowM: steam.lowM, topM: steam.topM, cellM: fineM,
      extinctionPerKm: (eastM, northM, heightM) => M_PER_KM * steam.lossPerM(midX + xOfE * eastM + xOfN * northM, midY + yOfE * eastM + yOfN * northM, heightM, fineM) },
    radiusM, { leastM: each(i => middleM[i]! - spanM / 2), sizeM: [spanM, spanM, spanM] }, star));
  };
  return succeeded({ holds, widestM: WIDEST_BOX * steam.halfM, finestM: 1.5 * steam.finestM * FINER, column, volume,
    brick: (): Answer<CloudBrick> => failed({ kind: 'part-not-in-yet', what: 'the mass of this steam by cells' }) });
}

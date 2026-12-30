import { len, unit, type Vector3 } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { CloudBrick, CloudColumn, Clouds, Medium } from '../../../engine/render/volume/clouds/gives';
import { PAINT_UM } from '../../../makers/land/planet-sites/land/paint';
import { siteOf } from '../../../makers/land/planet-sites/site-place';
import { recordedSite, type RisingSteam } from '../../../makers/land/terrain/site';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { lightHere } from '../../surface/sphere';
import type { Design } from './index';

// source: ESTIMATE, drops of steam fog over hot water are 4 to 10 um across the radius; index of water at 0.55 um
const DROP_RADIUS_UM = 6, WATER_INDEX = 1.333;
const WATER_KG_M3 = 1000, M_PER_KM = 1000;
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
  const holds = (centreM: Vector3, reachM: number) => {
    const [eastM, northM, here] = at(centreM), heightM = len(centreM) - radiusM;
    return reachM > radiusM / 2 || here && steam.holds(eastM, northM, heightM, reachM);
  };
  return succeeded({ holds, finestM: steam.finestM, column,
    brick: (): Answer<CloudBrick> => failed({ kind: 'part-not-in-yet', what: 'the mass of this steam by cells' }) });
}

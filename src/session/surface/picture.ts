import { plumbUp } from '../../makers/land/planet-sites/land/ground/datum';
import { soilFields } from '../../engine/render/matter/surface/soil';
import { cragPatch, cragSite } from '../../kinds/land/planet/land/page/crag';
import { log2 } from '../../core/math/det';
import { axisOf, CELLS, faceOf, finestLevel, texelM } from '../../core/math/geometry/cube';
import { clamp, cross, dot, len, scale, sub, unit } from '../../core/math/vec';
import { failed, succeeded } from '../../core/result';
import { globeSoon } from '../deep-field/globe';
import { held as mapHeld } from '../../makers/land/planet-sites/living/ground/relief';
import { siteGridOnly, siteOf } from '../../makers/land/planet-sites/site-place';
import { siteSoon } from '../../makers/land/terrain/site';
import type { Answer, Face, Take, UniverseAsked } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import type { GroundSamples, PictureOf, SurfaceHere } from '../../engine/render/matter/gives';
import { ageOf, groundRows } from '../../engine/render/matter/surface/ground-rows';
import { worldFor } from '../../engine/run/fields/near';
import { placeOf } from '../../kinds/land/planet/land/placement';
import { makePage } from '../../kinds/land/planet/land/page/index';
import { groundSky } from '../../kinds/land/planet/land/page/sky';
import { groundSamples } from '../../kinds/land/planet/land/page/samples';
import { samplePatch } from '../../kinds/land/planet/land/ground/patch';
import { spotRead } from './spots';
import { pictureSphere } from './sphere';
import { patchMesh, SIDE } from '../things/ground';

function triangle(page: GroundSamples, u: number, v: number) {
  const { tile, pointsM } = page, across = 2 ** tile.level;
  const x = clamp(((u + 1) * across / 2 - tile.i) * SIDE, 0, SIDE);
  const y = clamp(((v + 1) * across / 2 - tile.j) * SIDE, 0, SIDE);
  const i = Math.min(SIDE - 1, Math.floor(x)), j = Math.min(SIDE - 1, Math.floor(y));
  const row = SIDE + 1, a = i + j * row, s = x - i, t = y - j;
  const corners = s + t <= 1 ? [a, a + 1, a + row] : [a + row + 1, a + row, a + 1];
  const weights = s + t <= 1 ? [1 - s - t, s, t] : [s + t - 1, 1 - s, 1 - t];
  const p = pointsM[corners[0]!]!, q = pointsM[corners[1]!]!, r = pointsM[corners[2]!]!;
  const normal = unit(cross(sub(q, p), sub(r, p)));
  return { corners, weights, facet: 2 * (i + SIDE * j) + Number(s + t > 1), normal: dot(normal, p) < 0 ? scale(normal, -1) : normal, p };
}

export function groundPicture(take: Take, universe?: UniverseAsked): Face<PictureOf> {
  return { async of(asked): Promise<Answer<PictureOf>> {
    const { address } = asked, parts = placeParts(address);
    if (!parts.ok || !parts.value.body || placeKey(parts.value) !== address)
      return failed({ kind: 'nothing-there', address, what: 'ground address' });
    if (parts.value.thing) return failed({ kind: 'part-not-in-yet', what: 'material on a thing' });
    const target = await pictureSphere(take, asked, parts.value);
    if (!target.ok) return target;
    const { sphere, design } = target.value, { land, radiusM } = sphere;
    if (!land) return failed({ kind: 'nothing-there', address, what: 'solid ground' });
    const maker = await siteSoon(siteOf(land.made)?.site ?? '');
    if (!maker.ok) return failed({ kind: 'not-loaded', face: 'ground', why: maker.error.message });
    const mapped = land.planet && !land.planet.giant && !siteGridOnly(land) ? land.planet : undefined;
    const place = placeOf(sphere);
    let held: GroundSamples | undefined;
    const recipes = new Map<string, ReturnType<typeof groundRows>>();
    const palette = (names: readonly string[]): Answer<{ rows: ReturnType<typeof groundRows>; age: number }> => {
      const key = names.join('/');
      let rows = recipes.get(key);
      if (!rows) recipes.set(key, rows = groundRows(names, place));
      const missing = names.find((name, i) => !rows[i] && name !== 'shade');
      if (missing) return failed({ kind: 'part-not-in-yet', what: 'ground recipe for ' + missing });
      return succeeded({ rows, age: ageOf(place) });
    };
    return succeeded({ design, palette, ...mapped && { mapSoon: () => globeSoon(mapped, radiusM, address) }, ...!design && { rockAt: spot => spotRead('rock', take, universe, asked, spot) }, surface({ direction, cellM }, drawn): Answer<SurfaceHere> {
      if (!(cellM > 0 && Number.isFinite(cellM) && len(direction) > 0 && Number.isFinite(len(direction))))
        return failed({ kind: 'outside-law', law: 'ground', says: 'Give a finite direction and a positive cell width in metres' });
      const up = unit(direction);
      const face = drawn?.tile.face ?? faceOf(up).face, axis = axisOf(face);
      const front = up[axis]! * (face & 1 ? -1 : 1);
      if (front <= 0) return failed({ kind: 'nothing-there', address, what: 'ground on this face' });
      const u = up[(axis + 1) % 3]! / front, v = up[(axis + 2) % 3]! / front;
      const level = drawn?.tile.level ?? parts.value.ground?.level ??
        clamp(Math.round(log2(texelM(radiusM, 0) * CELLS / SIDE / cellM)), 0, finestLevel(radiusM));
      const across = 2 ** level, index = (x: number) => Math.min(across - 1, Math.floor((x + 1) * across / 2));
      const tile = { face, level, i: index(u), j: index(v) };
      const wanted = drawn?.tile ?? parts.value.ground;
      if (level < 0 || level > finestLevel(radiusM) || wanted && (wanted.face !== face || wanted.i !== tile.i || wanted.j !== tile.j))
        return failed({ kind: 'nothing-there', address, what: 'ground tile in this direction' });
      if (!drawn && (!held || held.tile.face !== face || held.tile.level !== level || held.tile.i !== tile.i || held.tile.j !== tile.j)) {
        if (mapped && !mapHeld(mapped, radiusM)) return failed({ kind: 'part-not-in-yet', what: 'the map of this world' });
        const site = cragSite(land.made);
        const page = site ? cragPatch(site, radiusM, tile, SIDE) : land.place || land.made
          ? makePage(worldFor(land, radiusM), face, level, tile.i, tile.j) : samplePatch(worldFor(land, radiusM), tile, SIDE);
        held = groundSamples(land, radiusM, tile, page, patchMesh(radiusM, tile, page));
      }
      const page = drawn ?? held!;
      if (page.radiusM !== radiusM) return failed({ kind: 'outside-law', law: 'ground', says: 'Supply the ground for this body and date' });
      if (page.pointsM.length !== (SIDE + 1) ** 2 || page.shares.length !== page.pointsM.length * page.names.length)
        return failed({ kind: 'outside-law', law: 'ground', says: 'Supply a material share for each substance at every corner' });
      const { corners, weights, facet, normal, p } = triangle(page, u, v);
      const { names, shares } = page;
      const portions: Record<string, number> = {};
      let best = -1, share = 0;
      for (let k = 0; k < names.length; k++) {
        const part = corners.reduce((sum, at, n) => sum + shares[at * names.length + k]! * weights[n]!, 0);
        if (part > 0) portions[names[k]!] = part;
        if (part > share && names[k] !== 'shade') { best = k; share = part; }
      }
      const stuffId = names[best];
      if (!stuffId) return failed({ kind: 'part-not-in-yet', what: 'substance shares for this page' });
      const materials = palette(names);
      if (!materials.ok) return materials;
      const recipe = materials.value.rows[best]!, distanceM = dot(normal, p) / dot(normal, up);
      const pointM = scale(up, distanceM);
      const groundFields = page.rows && soilFields(page.rows, corners, weights, portions);
      const weather = groundFields?.kelvin && { wet: groundFields.wet, kelvin: groundFields.kelvin };
      return succeeded({ stuffId, triangle: facet, groundFields, ...weather && { weather }, normal, recipe, roughness: recipe.rough, coveredM: texelM(radiusM, level) * CELLS / SIDE,
        pointM, ...drawn ? { sky: groundSky(drawn, pointM, normal) } : { page }, heightM: distanceM - radiusM,
        cause: { edge: 1 - share, own: share, up: dot(normal, plumbUp(land.datum, up)), age: ageOf(place) },
        placement: { index: best, reason: stuffId + ' has the largest material share on this triangle (' + share + ')' } });
    } });
  } };
}

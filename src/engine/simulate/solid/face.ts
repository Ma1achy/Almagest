import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault, Face, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { Contact, ContactGround, LandContact, Stopped } from './gives';
import { Space, TOO_LONG, UNMADE, type Body, type Put } from './space';
import { along, len, sub, unit } from './geometry/vec';
import { sorted, type Bodies } from './geometry/bodies';
import type { Faces } from '../../run/things/solid';
import { atPlace } from '../../run/fields/addressed';
import { placedShapes } from './placed-shape';
import { bodyOf, step, stepOf, STEP_SECONDS, type Visitor, type Wish } from './visitor';
import { NOT_MADE } from './ground/triangles';

const hasContactGround = <T extends object>(value: T): value is T & { readonly contactGround: ContactGround } =>
  'contactGround' in value && typeof value.contactGround === 'object' && value.contactGround !== null;

export async function openContact(take: Take): Promise<Face<Contact>> {
  return { async of(asked): Promise<Result<Contact, AnswerFault>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for contact' });
    const { galaxy, star, body } = parts.value;
    const place = { ...asked, address: placeKey({ galaxy, star, body }) };
    const land = await atPlace(take, 'ground', place);
    if (!land.ok) return land;
    if (!hasContactGround(land.value)) return failed({ kind: 'part-not-in-yet', what: 'ground shapes and caves' });
    const { contactGround } = land.value;
    const placed = await atPlace(take, 'things', place);
    if (!placed.ok) return placed;
    const water = await atPlace(take, 'waters', place);
    if (!water.ok) return water;
    const indexed = new WeakMap<Faces, Bodies>();
    const when = stepOf(asked.moment);

    const near = (atM: Vec3, radiusM: number): Result<LandContact & { readonly puts: readonly Put[] }, AnswerFault> => {
      if (!atM.every(Number.isFinite) || !Number.isFinite(radiusM) || radiusM < 0)
        return failed({ kind: 'outside-law', law: 'contact range', says: 'Supply a finite position and nonnegative radius in metres.' });
      const nearLand = contactGround.nearby(atM, radiusM);
      if (!nearLand.ok) return nearLand;
      const parts = placed.value.solids(atM, radiusM);
      if (!parts.ok) return parts;
      const puts: Put[] = [];
      for (const item of parts.value) {
        let bodies = indexed.get(item.mesh);
        if (!bodies) indexed.set(item.mesh, bodies = sorted(item.mesh));
        for (const part of placedShapes(item, bodies)) if (len(sub(part.at, atM)) <= part.r + radiusM) puts.push(part);
      }
      return succeeded({ ...nearLand.value, puts });
    };

    const spaceAt = (atM: Vec3, radiusM: number): Result<Space, AnswerFault> => {
      const scenery = near(atM, radiusM);
      if (!scenery.ok) return scenery;
      const { puts, ...land } = scenery.value;
      const space = new Space({ ...land, relief: contactGround.relief });
      space.puts = puts;
      if (land.movers?.length) space.at(when);
      return succeeded(space);
    };

    const sweepBody = (atM: Vec3, wayM: Vec3, body: Body): Result<Stopped | null, AnswerFault> => {
      if (!wayM.every(Number.isFinite) || !Number.isFinite(body.r) || body.r < 0 ||
          !Number.isFinite(body.tall) || body.tall < 0 ||
          body.tall > 0 && (body.r === 0 || !body.up.every(Number.isFinite) || !(len(body.up) > 0)))
        return failed({ kind: 'outside-law', law: 'contact sweep', says: 'Supply a finite movement and body size in metres.' });
      const region = spaceAt(along(atM, wayM, 0.5), len(wayM) / 2 + body.r + body.tall);
      if (!region.ok) return region;
      const touch = region.value.sweep(atM, wayM, { ...body, up: unit(body.up) });
      if (!touch) return succeeded(null);
      if (touch.what === UNMADE) return failed({ kind: 'part-not-in-yet', what: 'ground along the sweep' });
      if (touch.what === TOO_LONG) return failed({ kind: 'outside-law', law: 'contact sweep', says: 'Use a shorter sweep.' });
      const stuff = touch.stuff ?? region.value.matterAt(touch, body.r).what;
      return succeeded({ atM: touch.at, normal: touch.n, what: touch.what, stuffId: typeof stuff === 'string' ? stuff : touch.what, stuff });
    };

    const motion = (who: Visitor, wish: Wish, gravityMS2: number, eyesM?: number): Result<Visitor, AnswerFault> => {
      if (!Number.isFinite(gravityMS2) || gravityMS2 < 0 || !who.eye.every(Number.isFinite) || !(len(who.eye) > 0))
        return failed({ kind: 'outside-law', law: 'contact motion', says: 'Give a position away from the centre and nonnegative gravity.' });
      const direction = unit(who.eye), { body } = bodyOf(who);
      if (contactGround.relief.uncertainM?.(direction) === NOT_MADE)
        return failed({ kind: 'part-not-in-yet', what: 'ground under the visitor' });
      const waterPlace = water.value.at({ direction, cellM: 2 * body.r });
      if (!waterPlace.ok) return waterPlace;
      const { surfacePresent, surfaceLevelM, flowVectorBodyMS } = waterPlace.value;
      const waterHere = { surfaceM: surfacePresent ? surfaceLevelM : undefined, flowMS: flowVectorBodyMS };
      const region = spaceAt(who.eye, 2 * (body.r + body.tall) + (len(who.v) + len(flowVectorBodyMS)) * STEP_SECONDS);
      if (!region.ok) return region;
      const next = { ...who, step: when - 1 };
      step({ space: region.value, gravity: gravityMS2, water: waterHere, eyes: eyesM }, next, wish);
      return succeeded(next);
    };

    return succeeded({ near, sweepBody, step: motion,
      sweep: (atM, wayM, r) => sweepBody(atM, wayM, { r, tall: 0, up: unit(atM) }),
      waterAt: spot => water.value.at(spot),
    });
  } };
}

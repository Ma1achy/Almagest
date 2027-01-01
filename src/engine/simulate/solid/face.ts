import type { WalkingWater, Underfoot } from './underfoot';
import { WALKER_KG } from '../../../core/physics/dynamics/stride';
import { iceFloor } from './ice-floor';
import { BoundedMap } from '../../../core/memory/cache';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault, Face, PlaceAsked, Take } from '../../../universe/address/faces';
import { steps } from '../../../universe/time/clock';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import type { Contact, ContactGround, LandContact, Stopped } from './gives';
import { Space, TOO_LONG, UNMADE, type Body, type Group, type Put } from './space';
import { along, len, sub, unit } from './geometry/vec';
import { sorted, type Bodies } from './geometry/bodies';
import type { Things } from '../../run/things/gives';
import type { Faces } from '../../run/things/solid';
import { atPlace } from '../../run/fields/addressed';
import { placedShapes } from './placed-shape';
import { bodyOf, step, stepOf, STEP_SECONDS, WIDE, type Visitor, type Wish } from './visitor';
import { Ground, NOT_MADE } from './ground/triangles';
import { changeWindow, inWindow } from './ground/changes';
import { warmAhead } from './ground/ahead';
import { holdNearby } from './ground/nearby';

const hasContactGround = <T extends object>(value: T): value is T & { readonly contactGround: ContactGround } =>
  'contactGround' in value && typeof value.contactGround === 'object' && value.contactGround !== null;

interface Scenery {
  readonly placed: Things;
  readonly contactGround: ContactGround;
  readonly ground: Ground;
  readonly landNear: ReturnType<typeof holdNearby>;
}

export interface WalkingContact {
  step(...args: Parameters<Contact['step']>): ReturnType<Contact['step']> | Promise<ReturnType<Contact['step']>>;
}

export function openContact(take: Take): Promise<Face<Contact>>;
export function openContact(take: Take, sample: Underfoot): Promise<Face<WalkingContact>>;
export async function openContact(take: Take, sample?: Underfoot): Promise<Face<Contact | WalkingContact>> {
  async function sceneryAt(place: PlaceAsked): Promise<Result<Scenery, AnswerFault>> {
    const placed = await atPlace(take, 'things', place);
    if (!placed.ok) return placed;
    const land = placed.value.ground;
    if (!hasContactGround(land)) return failed({ kind: 'part-not-in-yet', what: 'ground shapes and caves' });
    const { contactGround } = land;
    const ground = new Ground(contactGround.relief);
    return succeeded({ placed: placed.value, contactGround, ground, landNear: holdNearby(contactGround, ground) });
  }
  const scenery = new BoundedMap<string, { window: ReturnType<typeof changeWindow>; placed: ReturnType<typeof sceneryAt> }>(4);
  const indexed = new WeakMap<Faces, Bodies>();

  return { async of(asked): Promise<Result<Contact | WalkingContact, AnswerFault>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for contact' });
    const { galaxy, star, body } = parts.value;
    const place = { ...asked, address: placeKey({ galaxy, star, body }) };
    const changes = await atPlace(take, 'changes', place);
    if (!changes.ok) return changes;
    let known = scenery.get(place.address);
    if (!known || !inWindow(known.window, changes.value.version, asked.moment)) {
      known = { window: changeWindow(changes.value, asked.moment), placed: sceneryAt(place) };
      scenery.set(place.address, known);
    }
    const staticContact = await known.placed;
    if (!staticContact.ok) {
      if (scenery.peek(place.address) === known) scenery.delete(place.address);
      return staticContact;
    }
    const { placed, contactGround, ground, landNear } = staticContact.value;
    const water = contactGround.dry || sample ? succeeded(undefined) : await atPlace(take, 'waters', place);
    if (!water.ok) return water;
    const when = stepOf(asked.moment);

    const near = (atM: Vec3, radiusM: number, readLand = contactGround.nearby): Result<LandContact & { readonly puts: readonly Put[] }, AnswerFault> => {
      if (!atM.every(Number.isFinite) || !Number.isFinite(radiusM) || radiusM < 0)
        return failed({ kind: 'outside-law', law: 'contact range', says: 'Supply a finite position and nonnegative radius in metres.' });
      const nearLand = readLand(atM, radiusM);
      if (!nearLand.ok) return nearLand;
      const parts = placed.solids(atM, radiusM, asked.moment);
      if (!parts.ok) return parts;
      const puts: Put[] = [];
      for (const item of parts.value) {
        let bodies = indexed.get(item.mesh);
        if (!bodies) indexed.set(item.mesh, bodies = sorted(item.mesh));
        const poseAt = item.poseAt;
        const mover = poseAt && { address: item.name, pose(step: number) {
          const { atM, basis } = poseAt(asked.moment + steps((step - when) * STEP_SECONDS));
          return { at: atM, turn: basis };
        } };
        for (const part of placedShapes(item, bodies)) {
          if (len(sub(part.at, atM)) <= part.r + radiusM) puts.push(mover ? { ...part, mover } : part);
        }
      }
      return succeeded({ ...nearLand.value, puts });
    };

    const spaceAt = (atM: Vec3, radiusM: number, ice: Group | undefined, walking = false): Result<Space, AnswerFault> => {
      const scenery = near(atM, radiusM, walking ? landNear : contactGround.nearby);
      if (!scenery.ok) return scenery;
      const { puts, ...land } = scenery.value;
      const space = new Space({ ...land, groups: ice ? [...land.groups, ice] : land.groups, relief: contactGround.relief }, ground);
      space.puts = puts;
      if (land.movers?.length) space.at(when);
      return succeeded(space);
    };

    const sweepBody = (atM: Vec3, wayM: Vec3, body: Body): Result<Stopped | null, AnswerFault> => {
      if (!wayM.every(Number.isFinite) || !Number.isFinite(body.r) || body.r < 0 ||
          !Number.isFinite(body.tall) || body.tall < 0 ||
          body.tall > 0 && (body.r === 0 || !body.up.every(Number.isFinite) || !(len(body.up) > 0)))
        return failed({ kind: 'outside-law', law: 'contact sweep', says: 'Supply a finite movement and body size in metres.' });
      const middleM = along(atM, wayM, 0.5), reachM = len(wayM) / 2 + body.r + body.tall;
      const wet = body.massKg === undefined ? undefined : water.value?.at({ direction: unit(atM), cellM: 2 * (body.r || WIDE) });
      if (wet && !wet.ok) return wet;
      const ice = wet && iceFloor(contactGround.relief, wet.value, atM, reachM, body.massKg!);
      const region = spaceAt(middleM, reachM, ice);
      if (!region.ok) return region;
      const touch = region.value.sweep(atM, wayM, { ...body, up: unit(body.up) });
      if (!touch) return succeeded(null);
      if (touch.what === UNMADE) return failed({ kind: 'part-not-in-yet', what: 'ground along the sweep' });
      if (touch.what === TOO_LONG) return failed({ kind: 'outside-law', law: 'contact sweep', says: 'Use a shorter sweep.' });
      const stuff = touch.stuff ?? region.value.matterAt(touch, body.r).what;
      return succeeded({ atM: touch.at, normal: touch.n, what: touch.what, stuffId: typeof stuff === 'string' ? stuff : touch.what, stuff });
    };

    const motion = (who: Visitor, wish: Wish, gravityMS2: number, eyesM?: number, sampled?: WalkingWater): Result<Visitor, AnswerFault> => {
      if (!Number.isFinite(gravityMS2) || gravityMS2 < 0 || !who.eye.every(Number.isFinite) || !(len(who.eye) > 0))
        return failed({ kind: 'outside-law', law: 'contact motion', says: 'Give a position away from the centre and nonnegative gravity.' });
      const direction = unit(who.eye), { body } = bodyOf(who);
      if (contactGround.relief.uncertainM?.(direction) === NOT_MADE)
        return failed({ kind: 'part-not-in-yet', what: 'ground under the visitor' });
      const waterPlace = water.value?.at({ direction, cellM: 2 * body.r });
      if (waterPlace && !waterPlace.ok) return waterPlace;
      const liquid = sampled ?? waterPlace?.value;
      const waterHere = liquid && { surfaceM: liquid.surfacePresent ? liquid.surfaceLevelM + (liquid.figureRiseM ?? 0) : undefined, flowMS: liquid.flowVectorBodyMS };
      const flowMS = waterHere ? len(waterHere.flowMS) : 0;
      const reachM = 2 * (body.r + body.tall) + (len(who.v) + flowMS) * STEP_SECONDS;
      const region = spaceAt(who.eye, reachM, liquid && iceFloor(contactGround.relief, liquid, who.eye, reachM, WALKER_KG), true);
      if (!region.ok) return region;
      const next = { ...who, step: when - 1 };
      step({ space: region.value, gravity: gravityMS2, water: waterHere, eyes: eyesM }, next, wish);
      warmAhead(ground, next, wish);
      return succeeded(next);
    };

    if (sample && !contactGround.dry) return succeeded<WalkingContact>({
      async step(who, wish, gravityMS2, eyesM) {
        const water = await sample(place, who);
        return water.ok ? motion(who, wish, gravityMS2, eyesM, water.value) : water;
      },
    });
    return succeeded<Contact>({ near, sweepBody, step: motion,
      sweep: (atM, wayM, r) => sweepBody(atM, wayM, { r, tall: 0, up: unit(atM) }),
      waterAt: spot => water.value?.at(spot) ?? failed({ kind: 'nothing-there', address: place.address, what: 'surface liquid' }),
    });
  } };
}

import type { BareSteer } from '../../app/flight/steer';
import { scale } from '../../core/math/vec';
import { cameraRotationMatrix } from '../../engine/render/camera/flight/state';
import { numberOf, readNumber, isNumber } from '../../names/number';
import { keyOf } from '../../universe/catalogue/index';
import { addressOf } from '../../session/galaxy/scene';
import { placeKey } from '../../universe/address/place-key';
import type { BareSession } from '../../session/index';
import type { BareTravel } from '../../session/flight/travel';
import type { Plug } from '../../session/plug/contract';
import { sayFault } from '../../session/plug/register';
import { usage } from '../verbs.mjs';
import { Approach, legsTo, smallNamed } from './small.dev';
import { settled, settledOrFail, settledSoFar, turnOf, type Waits } from '../agent/settled.dev';

export function poseOf(s: BareSession) {
  const { camera } = s, r = cameraRotationMatrix(camera);
  return { mode: camera.mode ?? 'orbit', azimuthDeg: camera.azDeg, inclinationDeg: camera.inclDeg, zoom: camera.zoom, orbitDistance: camera.orbitDistance,
    flyPos: camera.flyPos && [...camera.flyPos], lookDirection: [-r[6]!, -r[7]!, -r[8]!], upDirection: [-r[3]!, -r[4]!, -r[5]!], fovYDeg: camera.fovYDeg };
}

export async function until(s: BareSession, waits: Waits, holds: () => boolean, mostMs: number) {
  const end = performance.now() + mostMs;
  do {
    s.markDirty();
    const now = await settled(s, waits, Math.min(200, Math.max(0, end - performance.now())));
    if (holds()) return true;
    if (now.ok) await turnOf(waits);
  } while (performance.now() < end);
  return holds();
}

export function starAt(s: BareSession) {
  const star = s.travel?.stars.star;
  if (!star) return undefined;
  const number = star.in ? numberOf({ galaxy: addressOf(s.address), star, body: s.travel!.target || undefined }) : null;
  return { seed: star.seed, ...number && { number } };
}
const whereOf = (s: BareSession, steer: BareSteer) => ({ address: s.address, star: starAt(s), body: s.travel?.target || undefined, walking: steer.walking, ...poseOf(s) });

function starOnPicture(s: BareSession, travel: BareTravel) {
  const { width, height } = s.camera, spots: [number, number, number][] = [];
  // source: OURS, BareTravel.find takes a star within 12 px of the point, so points 12 px apart miss none
  for (let y = 6; y < height; y += 12) for (let x = 6; x < width; x += 12) spots.push([Math.hypot(x - width / 2, y - height / 2), x, y]);
  spots.sort((a, b) => a[0] - b[0]);
  return spots.find(([, x, y]) => travel.find(x, y));
}

const flight: Plug = { id: 'numbered-flight', name: 'Fly by star number', ticket: 'flight', reads: ['ages'] };

async function starByNumber(s: BareSession, steer: BareSteer, text: string) {
  const read = readNumber(text);
  if ('wrong' in read) usage(read.wrong);
  if (keyOf(read.galaxy) !== s.address) usage('Another galaxy: going there by number is not in yet on the bare engine. Open a visit at its address');
  if (!read.star) usage('That number names a galaxy. Give a star number (UnS)');
  const { take } = await s.faces();
  const ages = await take(flight)('ages');
  if (!ages.ok) return usage(sayFault(ages.error));
  const address = placeKey({ galaxy: s.address, star: read.star });
  const found = await ages.value.of({ address, moment: s.clock.now });
  if (!found.ok) return usage(sayFault(found.error));
  const { catalogue, system } = found.value;
  if (!catalogue || !system) return usage('There is no star at ' + address + ' at this date');
  const at = scale(catalogue.atPc, 1 / s.flightFrames().scene.unitPc);
  const opened = await steer.open({ ...system.system.spec, at, in: catalogue.place, star: true });
  if (!opened) return usage(steer.message);
  return read.body;
}

function stuck(s: BareSession, steer: BareSteer) {
  const travel = s.travel, id = travel?.target ?? '';
  return `${steer.message || 'on the way'}; ${steer.flying ? 'still flying' : 'not flying'}, body ${id || 'none'}, ` +
    `its ground ${travel?.land ? 'known' : 'unknown'}, its frame ${travel?.ground(id) ? 'held' : 'not held'}, height of its pages ${travel?.ground(id) && travel.heightM(id, [0, 0, 1]) !== undefined ? 'here' : 'not here'}`;
}

const FORMS = 'Use go star [X Y] | go UnS-NUMBER | go BODY [LAT LON] | go LAT LON | go ground | go land | go galaxy [X Y] | go SMALL NAME or ADDRESS';
const GOES: ReadonlySet<string> = new Set(['star', 'galaxy', 'ground', 'land']);

async function goSmall(s: BareSession, steer: BareSteer, waits: Waits, words: string, mostMs: number) {
  if (words.split(' ').every(word => Number.isFinite(Number(word)))) return false;
  const found = await smallNamed(s, words);
  if (!found) return false;
  if (!found.ok) {
    const fault = found.error;
    return fault.kind === 'usage' && fault.say.startsWith('Nothing small') || fault.kind === 'nothing-there' ? false : usage(fault.kind === 'usage' ? fault.say : sayFault(fault));
  }
  const thing = found.value, travel = s.travel!;
  if (thing.kind === 'comet') {
    if (!steer.go(thing.id)) usage(steer.message);
    if (!await until(s, waits, () => !steer.flying, mostMs)) usage('Still on the way. Give a longer --within');
  } else {
    steer.halt();
    steer.about = undefined;
    const approach = new Approach(s, travel, legsTo(travel, thing));
    let last = performance.now(), there = false;
    const advance = () => { const now = performance.now(), dt = (now - last) / 1000; last = now; return there ||= approach.advance(dt); };
    if (!await until(s, waits, advance, mostMs)) usage('Still on the way. Give a longer --within');
  }
  return { address: thing.address, name: thing.name, kind: thing.kind };
}

export async function goToPlace(s: BareSession, steer: BareSteer, waits: Waits, args: string[], within: number, settles = true) {
  const before = whereOf(s, steer), mostMs = within * 1000;
  const [first = usage(FORMS), ...rest] = args, low = first.toLowerCase();
  const bodyNamed = (name: string) => s.travel?.targets.find(b => b.id.toLowerCase() === name || b.name.toLowerCase() === name);
  const arrived = async () => {
    if (!await until(s, waits, () => !steer.flying, mostMs)) usage('Still on the way after ' + within + ' s. Give a longer --within, or ask where');
  };
  const whole = args.join(' ');
  const small = !GOES.has(low) && !bodyNamed(whole.toLowerCase()) && !isNumber(whole) ? await goSmall(s, steer, waits, whole, mostMs) : false;
  if (small) {
    if (settles) await settledOrFail(s, waits, mostMs);
    return { before, after: whereOf(s, steer), small, bodies: s.travel?.targets.map(b => b.id), late: s.flat?.numbers.late ?? 0 };
  }
  if (low === 'star' || low === 'galaxy' && rest.length) {
    if (s.travel) usage('Already at a star. Use go galaxy to leave it, or near to list its bodies');
    let at = rest.length ? rest.map(Number) as [number, number] : undefined;
    if (at && (at.length !== 2 || !at.every(Number.isFinite))) usage('Give X Y in pixels');
    if (!at) {
      if (!await until(s, waits, () => !!s.structure, mostMs)) usage('The stars are not made yet. Give a longer --within');
      const spot = starOnPicture(s, await s.survey());
      if (!spot) usage('No star in this picture. Turn or zoom, then go star again');
      at = [spot[1], spot[2]];
    }
    if (!await steer.pick(at[0], at[1], low, waits.turn)) usage(steer.message || 'A flight is under way');
    await arrived();
  } else if (isNumber(args.join(' '))) {
    if (s.travel) usage('Leave this star first with go galaxy');
    const body = await starByNumber(s, steer, args.join(' '));
    await arrived();
    if (body) { if (!steer.go(body)) usage(steer.message); await arrived(); }
  } else if (low === 'galaxy') {
    if (s.travel) steer.leave();
    else if (!await steer.pick(undefined, undefined, 'galaxy', waits.turn)) usage(steer.message || 'A flight is under way');
    await arrived();
    if (!await until(s, waits, () => !s.travel, mostMs)) usage('Still at the star');
  } else if (low === 'ground') {
    if (!await steer.nearestGround()) usage(steer.message || 'No world with ground found near');
    await arrived();
  } else if (low === 'land') {
    if (!steer.land()) usage(steer.message || 'Visit a star first with go star');
    if (!await until(s, waits, () => steer.walking, mostMs)) usage('Not on the ground after ' + within + ' s: ' + stuck(s, steer) + '. Give a longer --within');
  } else {
    const travel = s.travel?.stars.system ? s.travel : usage('Visit a star first with go star');
    const bare = Number.isFinite(Number(first)), body = bare ? travel.target || usage(FORMS) : bodyNamed(low)?.id;
    if (!body) usage('Unknown body. Run near for the names. ' + FORMS);
    const point = bare ? [first, ...rest].map(Number) : rest.map(Number);
    if (point.length) {
      if (point.length !== 2 || !point.every(Number.isFinite)) usage(FORMS);
      const choice = travel.choose(body);
      if (!choice.ok) usage(choice.error.message);
      if (!await until(s, waits, () => !!travel.ground(body), mostMs)) usage('No ground here, or it is not made yet');
      steer.over(body, point[0]!, point[1]!);
      if (!await until(s, waits, () => steer.walking, mostMs)) usage('Not on the ground after ' + within + ' s: ' + stuck(s, steer) + '. Give a longer --within');
    } else {
      if (!steer.go(body)) usage(steer.message);
      await arrived();
    }
  }
  if (settles) await settledOrFail(s, waits, mostMs);
  const after = whereOf(s, steer);
  if (JSON.stringify(before) === JSON.stringify(after)) usage('Nothing changed: already there');
  return { before, after, bodies: s.travel?.targets.map(b => b.id), late: s.flat?.numbers.late ?? 0 };
}

const changedOr = (before: ReturnType<typeof poseOf>, s: BareSession, why: string) => {
  const after = poseOf(s);
  if (JSON.stringify(before) === JSON.stringify(after)) usage('Nothing changed. ' + why);
  return { before, after };
};

export async function turn(s: BareSession, steer: BareSteer, waits: Waits, dx: number, dy: number, lateMs?: number) {
  const before = poseOf(s), key = JSON.stringify(before);
  if (!dx && !dy) usage('Nothing to turn by');
  steer.halt();
  steer.look(dx, dy);
  await until(s, waits, () => JSON.stringify(poseOf(s)) !== key, 3000);
  const late = await settledSoFar(s, waits, lateMs);
  return { ...changedOr(before, s, 'The eye could not turn that way'), ...late };
}

export async function lens(s: BareSession, steer: BareSteer, waits: Waits, factor: number, lateMs?: number) {
  if (!(factor > 0) || factor === 1) usage('Give a positive ratio other than 1');
  const before = poseOf(s);
  steer.halt();
  if (steer.mode === 'orbit') {
    steer.approach(Math.log(factor));
    await until(s, waits, () => !steer.moving, 3000);
  } else {
    s.camera.fovYDeg = 360 / Math.PI * Math.atan(Math.tan((s.camera.fovYDeg ?? 55) * Math.PI / 360) / factor);
    s.markDirty();
  }
  const late = await settledSoFar(s, waits, lateMs);
  return { ...changedOr(before, s, 'The picture is as near as it goes'), by: steer.mode === 'orbit' ? 'distance' : 'field of view', ...late };
}

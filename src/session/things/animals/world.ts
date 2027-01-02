import { AS_MADE } from '../../../names/change/gives';
import { add, dot, len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { mat3ToQuat } from '../../../core/physics/frames/rotation';
import { convert, PC_PER_KM, type Frame, type Vec3 } from '../../../core/physics/frames/coordinates';
import { attemptAsync, succeeded, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import type { Cell, Extent, WorldLevel } from '../../../engine/render/level/world';
import { FramesNow } from '../../../engine/render/camera/flight/frames-now';
import type { EyeThen } from '../../../engine/render/frame/choice';
import { work } from '../../../engine/run/jobs';
import type { Errand } from '../../../engine/run/jobs/priority';
import { ItemIndex } from '../../../engine/run/things/items';
import type { Cell as Site } from '../../../engine/run/things/kind';
import { cellMiddle } from '../../../engine/run/things/place';
import { animalAt, type Animal, type Part } from '../../../engine/simulate/life/fauna/kind';
import { censusLevel, censusTileAt } from '../../../engine/simulate/minds/inventory';
import { herdPlan, type Herd, type HerdAsked, type HerdMember } from '../../../engine/simulate/motion/herd/asked';
import { turnedFrame } from '../../../engine/simulate/worlds/scene';
import { jointsKept, placeKept, type KeptSteps } from '../../../engine/simulate/motion/herd/kept';
import { animal } from '../../../kinds/life/animal/world';
import type { Item } from '../../../makers/shared/records/things';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import { placeKey, placeParts, type TileAt } from '../../../universe/address/place-key';
import { seconds, SECOND, type Moment } from '../../../universe/time/clock';
import { sayFault } from '../../plug/register';
import { designNamed } from '../../worlds/design';
import { AnimalSteps } from './steps';

interface Page extends Cell { readonly frame?: Frame }
interface HerdCell extends Cell {
  readonly tile: TileAt;
  readonly frame: Frame;
  readonly direction: Vector3;
  readonly radiusM: number;
  readonly metres: number;
  readonly extent: Extent;
}
interface Alive { readonly member: HerdMember; readonly item: Item<Animal, Part>; steps?: KeptSteps }

const BLOCK = 32n * SECOND;
// source: ESTIMATE, a horse is some three pixels tall at this distance in a common lens, and so many bodies are moved in a frame
const SEEN_M = 900, MOST = 32, EYE_CELL_M = 200;
// source: ESTIMATE, the nearest few stand while the rest are still being made
const FIRST = 6;
// source: ESTIMATE, a herd is asked for twice as long before its tile comes into sight as the last ones took, and nobody's way is foreseen for longer than half a minute
const LEAD = 2, LEAST_LEAD_S = 2, MOST_LEAD_S = 30;
const LEVEL = 'body-motion/herds';
const DAY = 86400n * SECOND;
const blockOf = (moment: Moment) => (moment - ((moment % BLOCK) + BLOCK) % BLOCK) / BLOCK;

function alive(member: HerdMember, frameId: string): Result<Alive, Extract<ReturnType<typeof animalAt>, { ok: false }>['error']> {
  const { shape, size, individual, restM, frame: { axes: [east, north, up] } } = member;
  const turn = mat3ToQuat([east[0], north[0], up[0], east[1], north[1], up[1], east[2], north[2], up[2]]);
  const pose = (moment: Moment, out: Float32Array) => { if (one.steps) jointsKept(one.steps, restM, moment, out); };
  const made = animalAt(individual, { frame: frameId, offset: [0, 0, 0], turn }, { design: shape.id, pose: '', grown: shape }, { size, moves: { joints: restM.length / 3, pose } });
  if (!made.ok) return made;
  const one: Alive = { member, item: made.value };
  return succeeded(one);
}

const onWorld = ({ frame: { originM, axes: [east, north, up] } }: HerdMember, [x, y, z]: readonly [number, number, number]): Vector3 =>
  add(add(add(originM, east, x), north, y), up, z);

function placeOf({ member, steps }: Alive, moment: Moment): Vector3 {
  if (steps) return onWorld(member, placeKept(steps, moment));
  const { way: { originMoment, stepS, xM, yM }, heightM } = member, at = Math.min(xM.length - 1, Math.max(0, Math.round(seconds(moment - originMoment) / stepS)));
  return onWorld(member, [xM[at]!, yM[at]!, heightM]);
}

export function animalWorld(host: WorldHost): OpenWorld {
  const blocks = new Map<string, { result?: Answer<readonly Alive[]>; used: boolean }>(), shown = new Map<string, { readonly block: bigint; readonly animals: readonly Alive[] }>(), faults = new Set<string>(), bodiless = new Set<string>(), seen = new Set<string>(), told = new Map<string, HerdMember>(), stepped = new AnimalSteps(() => host.wake());
  const { seed, how } = host, opened = new Map<string, bigint>();
  let changes = AS_MADE;
  // source: OURS, a world that nobody changed is asked for at once, and one with changes again as soon as they are read
  async function readChanges(watched: boolean): Promise<void> {
    const face = await host.take('changes');
    if (!face.ok) return;
    if (!watched) face.value.moved?.(() => { heard(readChanges(true), 'The changes that animals live with'); });
    const now = await face.value.of({ address: '', moment: 0n });
    if (!now.ok || now.value.state === changes) return;
    changes = now.value.state;
    opened.clear();
    host.wake();
  }
  heard(readChanges(false), 'The changes that animals live with');
  // source: ESTIMATE, one animal asked for from afar opens the life, weather and happenings of its world once a day on the hand that keeps them
  function open(world: string, tile: string, direction: Vector3, moment: Moment) {
    const day = moment / DAY;
    if (opened.get(world) === day) return;
    opened.set(world, day);
    const asked: HerdAsked = { universe: { seed, how }, changes, tile, block: String(blockOf(moment)), spot: { direction, cellM: EYE_CELL_M }, radiusM: SEEN_M, most: 1 };
    heard(work().request<Answer<Herd>>(herdPlan, 'herd', asked, 'nearby'), 'Life of ' + world);
  }
  let nowS: number | undefined, tookS = LEAST_LEAD_S;
  const ways = new Map<string, { readonly nowS: number; readonly eyeM: Vector3; readonly speedMS: Vector3 }>();
  function speedOf(frameId: string, eyeM: Vector3): Vector3 {
    const before = ways.get(frameId);
    if (nowS === undefined || before?.nowS === nowS) return before?.speedMS ?? [0, 0, 0];
    const passedS = before ? nowS - before.nowS : 0, speedMS = before && passedS > 0 && passedS < 1 ? scale(sub(eyeM, before.eyeM), 1 / passedS) : [0, 0, 0] as Vector3;
    ways.set(frameId, { nowS, eyeM, speedMS });
    return speedMS;
  }
  function herd(asked: HerdAsked, frameId: string, errand: Errand) {
    const key = JSON.stringify([asked.changes, asked.tile, asked.block, asked.most, asked.spot.direction]), known = blocks.get(key);
    if (known) { known.used = true; return known.result; }
    const entry: { result?: Answer<readonly Alive[]>; used: boolean } = { used: true };
    blocks.set(key, entry);
    const askedS = nowS;
    heard(attemptAsync(() => work().request<Answer<Herd>>(herdPlan, 'herd', asked, errand), (why): AnswerFault => ({ kind: 'not-loaded', face: 'motion', why: String(why) })).then(reply => {
      const answer = reply.ok ? reply.value : reply;
      if (askedS !== undefined && nowS !== undefined) tookS = Math.max(LEAST_LEAD_S, 0.5 * tookS, nowS - askedS);
      if (answer.ok) for (const species of answer.value.notInYet) bodiless.add(species);
      entry.result = answer.ok ? succeeded(answer.value.members.flatMap(member => {
        const one = alive(member, frameId);
        if (one.ok) return one.value;
        faults.add(member.address + ' ' + one.error.kind);
        return [];
      })) : answer;
      host.wake();
    }), 'Herds of ' + asked.tile);
    return undefined;
  }
  function near(tile: string, frameId: string, eyeM: Vector3) {
    const cell = eyeM.map(x => Math.round(x / EYE_CELL_M) * EYE_CELL_M) as Vector3, direction = scale(cell, 1 / len(cell));
    return (block: bigint, most: number, errand: Errand) => herd({ universe: { seed, how }, changes, tile, block: String(block), spot: { direction, cellM: EYE_CELL_M }, radiusM: SEEN_M + EYE_CELL_M, most }, frameId, errand);
  }
  // source: OURS, the herds of a place to come are known by its seed and the date of the arrival, so they are asked for on the way there, in the words of the picture that will want them
  function foreseen({ camera, frames, bodies }: EyeThen): (() => void)[] {
    const address = bodies && (bodies.of && bodies.frame.parent ? placeKey({ galaxy: bodies.frame.parent.id, star: bodies.of }) : bodies.frame.id), parts = address ? placeParts(address) : undefined;
    if (!bodies || !parts?.ok || !parts.value.star || designNamed(parts.value.galaxy)) return [];
    const { galaxy, star } = parts.value;
    return bodies.spheres.flatMap(sphere => {
      const { id, radiusM, land } = sphere;
      if (!land?.planet || land.planet.giant) return [];
      const frame = turnedFrame(bodies, sphere), seen = new FramesNow(camera, { ...frames, known: [...frames.known, frame] }, bodies.time).in(frame.id);
      if (!seen) return [];
      const eyeM = seen.eye.map(x => x * seen.metres) as Vector3, highM = len(eyeM);
      if (highM - radiusM > 20 * SEEN_M) return [];
      const ask = near(placeKey({ galaxy, star, body: id, ground: censusTileAt(scale(eyeM, 1 / highM), radiusM) }), frame.id, eyeM);
      return [() => { ask(blockOf(bodies.time), FIRST, 'nearby'); }];
    });
  }
  let ahead: readonly EyeThen[] | undefined, toCome: (() => void)[] = [];
  const level: WorldLevel<HerdCell, Page> = {
    *here(parent, eye) {
      const page = parent.picturePage?.();
      if (!page || !parent.frame || !parent.pictureKey) return;
      const parts = placeParts(parent.pictureKey), { radiusM } = page;
      if (!parts.ok || !parts.value.ground || !parts.value.body || designNamed(parts.value.galaxy)) return;
      const { galaxy, star, body, ground } = parts.value, wide = censusLevel(radiusM), across = 2 ** (ground.level - wide);
      if (across < 1) return;
      const tile: TileAt = { face: ground.face, level: wide, i: Math.floor(ground.i / across), j: Math.floor(ground.j / across) }, address = placeKey({ galaxy, star, body, ground: tile });
      if (seen.has(address)) return;
      seen.add(address);
      const { frame } = parent, metres = frame.unitPc * 1000 / PC_PER_KM, { dir, reachM } = cellMiddle({ frame: frame.id, level: wide, at: [tile.face, tile.i, tile.j] }, radiusM);
      open(placeKey({ galaxy, star, body }), address, [...dir], eye.time);
      const eyeM = scale(convert(eye.at, frame).offset as Vector3, metres), distanceM = Math.max(0, len(sub(eyeM, scale(dir, len(eyeM)))) - reachM);
      if (len(eyeM) - radiusM > 20 * SEEN_M) return;
      if (distanceM > SEEN_M) {
        const speedMS = speedOf(frame.id, eyeM), away = sub(scale(dir, len(eyeM)), eyeM), towardsMS = dot(speedMS, away) / len(away), inS = towardsMS > 0 ? (distanceM - SEEN_M) / towardsMS : Infinity;
        if (inS <= Math.min(MOST_LEAD_S, LEAD * tookS)) near(address, frame.id, add(eyeM, speedMS, inS))(blockOf(eye.time + BigInt(Math.round(inS)) * SECOND), FIRST, 'nearby');
        return;
      }
      speedOf(frame.id, eyeM);
      yield { address, tile, frame, direction: [...dir], radiusM, metres, extent: { distanceM, radiusM: reachM, errorM: 0 } };
    },
    size: ({ extent }) => extent,
    children: () => [],
    flat({ address, tile, frame, metres }, eye, out) {
      const eyeM = scale(convert(eye.at, frame).offset as Vector3, metres), ask = near(address, frame.id, eyeM);
      const block = blockOf(eye.time);
      const last = shown.get(address), held = last && (last.block === block || last.block === block - 1n) ? last.animals : undefined;
      const early = held ? undefined : ask(block, FIRST, 'screen'), now = ask(block, MOST, 'sheet'), made = now?.ok ? now.value : early?.ok ? early.value : undefined;
      if (made) shown.set(address, { block, animals: made });
      if (now?.ok) ask(block + 1n, MOST, 'nearby');
      if (now && !now.ok && now.error.kind !== 'nothing-there') faults.add(address + ' ' + sayFault(now.error));
      if (early && !early.ok && early.error.kind !== 'nothing-there') faults.add(address + ' ' + sayFault(early.error));
      const items = (made ?? held ?? []).flatMap(one => {
        const { member, item } = one, awayM = len(sub(placeOf(one, eye.time), eyeM));
        one.steps = stepped.at(member, { universe: { seed, how }, changes, tile: address }, eye.time, awayM, eye.focalPx) ?? one.steps;
        if (!one.steps) return [];
        told.set(member.address, member);
        return { ...item, place: { ...item.place, offset: scale(placeOf(one, eye.time), 1 / metres) as Vec3 } };
      });
      const index = new ItemIndex(), site: Site = { frame: frame.id, level: tile.level, at: [tile.face, tile.i, tile.j], layer: 0 };
      index.put(site, animal, items);
      out.standing.push(...index.all());
      return now ? undefined : [address];
    },
  };
  return {
    roots: [LEVEL],
    begin(request) {
      nowS = request.nowS;
      seen.clear(); faults.clear(); told.clear(); stepped.begin();
      for (const [key, entry] of blocks) { if (!entry.used) blocks.delete(key); entry.used = false; }
      if (!request.pictureBands) return;
      if (request.ahead !== ahead) { ahead = request.ahead; toCome = ahead?.flatMap(foreseen) ?? []; }
      for (const ask of toCome) ask();
    },
    levels: ({ request }): Readonly<Record<string, WorldLevel<Cell>>> => request.pictureBands ? { [LEVEL]: level } : {},
    about(address) {
      const member = told.get(address);
      return member && { address, doing: member.doing, why: member.why, species: member.shape.id };
    },
    get faults() { return [...faults, ...stepped.faults, ...bodiless.size ? [`Not in yet: a body for ${bodiless.size} kinds of animals here`] : []]; },
  };
}

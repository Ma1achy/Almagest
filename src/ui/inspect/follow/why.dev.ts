import { succeeded } from '../../../core/result';
import { cameraFocalPx } from '../../../engine/render/camera/flight/state';
import { existingWork } from '../../../engine/run/jobs/index';
import { sayLate } from '../../../session/inquiry/survey/kinds';
import { unusable, type Answer } from '../../../session/agent-tools/answer';
import { expectedThings, sentenceOf, stepsOf } from '../../../session/inquiry/follow/judge.dev';
import { knownIn } from '../../../session/inquiry/known';
import { partsSeen, type Where } from '../../../session/inquiry/follow/seen.dev';
import type { Followed, FollowReply, HeldReply, PageState } from '../../../session/inquiry/follow/told';
import type { BareSession } from '../../../session/index';
import { colourOf, replayFrame } from '../../picture/replay.gpu';
import { thingMet, thingsCrossing } from './things.dev';

async function screenRgb8(session: BareSession, [x, y]: readonly [number, number]) {
  const look = replayFrame(session);
  if (!look.ok) return;
  const read = await colourOf(look.value);
  look.value.drop();
  if (!read.ok) return;
  const { data, width } = read.value.picture, from = 4 * (y * width + x);
  return [...data.subarray(from, from + 3)];
}

async function pageState(session: BareSession, at: readonly [number, number] | undefined): Promise<PageState> {
  const flat = session.flat!, { host } = flat, lit = !!host.lightMode, draws = session.gpu.adapter?.info.vendor !== 'twin';
  const read = at && draws ? await host.lightAt(...at) : undefined, light = read?.ok ? read.value : undefined;
  const hosts = host.picture.states(), crossing = at && draws ? thingsCrossing(session, flat.scene.solids, at, hosts.solid?.forms) : [];
  const screen = at && draws ? await screenRgb8(session, at) : undefined;
  return { lit, hosts, refusals: existingWork()?.refusals.list ?? [], faults: flat.numbers.error ? flat.numbers.error.split('\n') : [],
    settled: !host.lightWaiting, crossing, ...light && { light }, ...light?.solid && { met: { thing: thingMet(flat.scene.solids, light.solid.emitter), share: 1 - Math.min(...light.solid.through) } },
    ...screen && { screenRgb8: screen } };
}

export async function followVisit(session: BareSession, where: Where): Answer {
  const { flat, camera } = session, { width, height } = camera, at = 'at' in where ? where.at : undefined;
  if (!flat?.answer) return unusable('Wait for the first picture');
  if (at && (at[0] >= width || at[1] >= height)) return unusable(`Give a pixel from 0 0 to ${width - 1} ${height - 1}`);
  const { reading } = flat.answer, name = 'name' in where ? where.name : undefined;
  const seen = partsSeen(flat.scene, reading, { camera, frames: session.flightFrames() }, at ? { at: [at[0] + .5, at[1] + .5] } : where);
  const asked = await flat.askAside({ of: 'held', parts: seen.map(({ tile, place, bodyId }) => ({ tile, place, body: bodyId })), ...!seen.length && name !== undefined && { name: name.toLowerCase() } });
  const held = asked.ok ? asked.value as HeldReply : undefined, silent = asked.ok ? undefined : asked.error.say;
  // source: pinhole projection, ray length divided by its depth along the optical axis
  const longer = at ? Math.hypot(1, Math.hypot(at[0] + .5 - width / 2, at[1] + .5 - height / 2) / cameraFocalPx(camera)) : 1;
  const parts = seen.map(({ tile, bodyId, ...part }, i): Followed => ({ ...part, ...part.depthM !== undefined && { depthM: part.depthM * longer }, ...silent && { silent }, work: held?.parts[i]?.work ?? [], setbacks: held?.parts[i]?.setbacks ?? [] }));
  const reply: FollowReply = { parts, without: session.debug.without ?? [], over: reading.over, leftOut: reading.leftOut ?? 0, late: reading.late.length, lateSays: sayLate(reading.late),
    ...!parts.length && name !== undefined && { unopened: { address: name, says: held?.unopened ?? `Nothing called so is in this picture. ${silent ?? ''}`.trim() } } };
  const page = await pageState(session, at), steps = stepsOf(reply, page), [part] = reply.parts;
  const who = part ? `${part.level} ${part.address}` : at ? `Pixel ${at.join(' ')}` : name!;
  const expected = expectedThings(page.crossing ?? [], page.hosts.solid, page), says = [sentenceOf(who, steps), ...expected.flatMap(({ is, says }) => is === 'fails' || is === 'waits' ? [says] : [])];
  const stop = steps.find(({ is }) => is === 'fails' || is === 'waits');
  const known = says.length > 1 || stop ? knownIn(says.join(' ')) : [];
  return succeeded({ says: says[0], ...known.length && { known }, ...stop && { stopsAt: stop.step, next: stop.next }, steps, ...expected.length && { expected: expected.map(({ crossing: { key, program, distanceM, levels }, ...how }) => ({ thing: key, program, distanceM, levels, ...how })) },
    ...reply.parts.length > 1 && { beneath: reply.parts.slice(1).map(({ level, address, depthM, made }) => ({ level, address, depthM, made })) },
    ...silent && { worker: silent }, ...page.light && { light: page.light }, refusals: page.refusals, faults: page.faults, without: reply.without,
    lines: [...says, ...silent ? [silent] : [], ...steps.map(({ step, is, says }) => `${step.padEnd(16)} ${is.padEnd(9)} ${says}`), ...expected.map(({ step, is, says }) => `expected here    ${is.padEnd(9)} ${step}: ${says}`)] });
}

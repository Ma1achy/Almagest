import { random } from '../../../../src/core/random/scene';
import { NONE } from '../../../../src/universe/common';
import { openPictures } from '../../../../src/engine/render/frame/guests';
import { Hosts, type FlatFrame, type Guest, type Host } from '../../../../src/engine/render/frame/hosts';
import type { Lease } from '../../../../src/engine/render/gpu/context.gpu';
import type { BodyShaderPart, Clouded, VolumeShaderPart } from '../../../../src/engine/render/picture/contract';
import { composeCode } from '../../../../src/engine/render/picture/shader-code';
import { plugs } from '../../../../src/session/plug/cards';
import { picturesOf } from '../../../../src/session/plug/pictures';
import type { BodyScene } from '../../../../src/engine/simulate/worlds/scene';
import { bodiesHeld } from '../../../../src/engine/render/picture/bodies';
import { designNamed, designNames } from '../../../../src/session/worlds/design';
import { placed, systemFrame } from '../../../../src/session/star-systems/scene';
import { PLACES } from '../../../../src/ui/place/index';
import { makeSystem } from '../../../../src/universe/systems/make';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';

const SKIES = ['clouded', 'steamy', 'cloudless'] as const;
// A device that says yes to everything: the hosts are opened for the parts they give, not to draw.
const yes: unknown = new Proxy(function () {}, { get: (_, key) => key === 'then' ? undefined : key === Symbol.toPrimitive ? () => 0 : yes, apply: () => yes, construct: () => yes as object });
const USAGES = { GPUBufferUsage: yes, GPUTextureUsage: yes, GPUShaderStage: yes };

/** The parts of the light around bodies that the hosts of the page give, in the order in which the page keeps them. */
export const bodyParts = async (sky: Clouded) => (await hostsOf(sky)).volumeShaderParts.call(await hostsOf(sky)) as readonly BodyShaderPart[];
const hostsOf = (sky: Clouded) => kept.get(sky) ?? kept.set(sky, opened(sky)).get(sky)!;
const kept = new Map<Clouded, Promise<Hosts<FlatFrame>>>();
async function opened(sky: Clouded): Promise<Hosts<FlatFrame>> {
  let guests: readonly Guest<FlatFrame>[] = [];
  const asked = { async open(list: readonly Guest<FlatFrame>[]) { guests = list; return { ok: true, value: undefined } as const; } };
  for (const [name, usage] of Object.entries(USAGES)) if (!(name in globalThis)) Object.assign(globalThis, { [name]: usage });
  const told = await openPictures(asked as unknown as Hosts<FlatFrame>, { active: true, device: yes } as unknown as Lease, async () => picturesOf(plugs, { seed: 1, how: NONE }));
  if (!told.ok) throw Error(told.error.message);
  const active: { host: Partial<Host<FlatFrame>> }[] = [{ host: { clouded: () => sky } }];
  for (const guest of guests) if (guest.name === 'volume' || guest.name === 'water') {
    const first = await guest.load();
    if (!first.ok) throw Error(first.error.message, { cause: first.error });
    const later = first.value.comes?.({ scene: { water: { count: 1 } } } as unknown as FlatFrame, true, true);
    const host = later ? await later() : first.value;
    active.push({ host: { volumeShaderParts: () => host.volumeShaderParts?.() ?? [], expects: body => !!host.expects?.(body) } });
  }
  return Object.assign(Object.create(Hosts.prototype), { active }) as Hosts<FlatFrame>;
}

function* scenes(): Generator<BodyScene> {
  for (const { system: { at, bent: _, ...spec } } of PLACES) { const system = makeSystem(spec); yield placed(system, systemFrame(system, sceneFrame(1), at), 0n, null); }
  for (const name of designNames) { const design = designNamed(name); if (design) yield design.scene; }
}

/** What one body of a place or a design asks of its light, put together as the page does it: what the hosts expect of the body, the engines that burn on it, and a sea wherever it has ground of a planet, for only its own weather tells whether one stands there. */
export async function placeSelections(sky: Clouded): Promise<readonly (readonly BodyShaderPart[])[]> {
  const hosts = await hostsOf(sky), parts = await bodyParts(sky), partsNamed = (name: string) => parts.filter(part => nameOf([part]) === name), all = new Map<string, readonly BodyShaderPart[]>();
  for (const { spheres, fires = [] } of scenes()) for (const [i, expected] of hosts.expectedBodies(spheres).entries()) {
    const { id, planet } = spheres[i]!, ids = new Set([...expected, ...planet && !planet.giant ? partsNamed('water') : [], ...fires.some(({ on }) => on === id) ? partsNamed('plume') : []].map(({ hookId }) => hookId));
    const [held] = bodiesHeld(parts, [...ids].map(hookId => ({ hookId, frame: 1 })));
    if (held) all.set(nameOf(held.parts), held.parts);
  }
  return [...all.values()];
}

const called: Record<Clouded, string> = { clouded: 'compose', steamy: 'steamy', cloudless: 'cloudless' };
const nameOf = (parts: readonly VolumeShaderPart[]) => parts.map(({ id }) => id.split(' ')[0]!.replace('waters', 'water')).join('-');

/** The programs of that light: every part alone, a world with its sea, all parts at once, and a few selections between, under each sky. What the page makes besides them leaves out some parts of the fullest. */
export const lightPrograms = () => listed ??= list();
let listed: Promise<Record<string, string>> | undefined;
async function list(): Promise<Record<string, string>> {
  const out: Record<string, string> = {}, seen = new Set<string>();
  for (const sky of SKIES) {
    const parts = await bodyParts(sky), world = parts.filter(part => /^(?:air|water)$/.test(nameOf([part])));
    for (const [name, some] of [...parts.map(part => [nameOf([part]), [part]] as const), [nameOf(world), world] as const, ['full', parts] as const]) {
      const code = composeCode(some, 'body');
      if (!seen.has(code)) { seen.add(code); out['light-' + called[sky] + '-' + name] = code; }
    }
  }
  // The fullest that a place asks for stands beside the fullest of all.
  for (const sky of SKIES) {
    const texts = (await placeSelections(sky)).map(parts => ({ parts, code: composeCode(parts, 'body') })).sort((a, b) => b.code.length - a.code.length), [most] = texts;
    if (most && !seen.has(most.code)) { seen.add(most.code); out['light-' + called[sky] + '-place-' + nameOf(most.parts)] = most.code; }
  }
  // A smaller text may still build slowly or fail on a chip, so a few selections from the middle stand beside the fullest. Each part has coins of its own, so a new part moves no other, and a selection is named by what it holds.
  for (let i = 0; i < 6; i++) {
    const sky = SKIES[i % SKIES.length]!, parts = await bodyParts(sky), some = parts.filter(({ hookId }) => random(20270101 + 64 * i + hookId)() < 0.5);
    if (some.length) out['light-' + called[sky] + '-' + nameOf(some)] = composeCode(some, 'body');
  }
  return out;
}

/** The one of those programs that answers for the light of these parts: the very one, or the fullest when it holds them all in the same order. */
export async function lightProgramOf(asked: readonly VolumeShaderPart[]): Promise<string | undefined> {
  const code = composeCode(asked, 'body');
  for (const [name, text] of Object.entries(await lightPrograms())) if (text === code) return name;
  for (const sky of SKIES) {
    const left = [...asked];
    for (const { id } of await bodyParts(sky)) if (id === left[0]?.id) left.shift();
    if (!left.length) return 'light-' + called[sky] + '-full';
  }
  return undefined;
}

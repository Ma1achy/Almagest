import { random } from '../../../../src/core/random/scene';
import { NONE } from '../../../../src/universe/common';
import { openPictures } from '../../../../src/engine/render/frame/guests';
import { Hosts, type FlatFrame, type Guest, type Host } from '../../../../src/engine/render/frame/hosts';
import type { Lease } from '../../../../src/engine/render/gpu/context.gpu';
import type { BodyShaderPart, Clouded, VolumeShaderPart } from '../../../../src/engine/render/picture/contract';
import { composeCode } from '../../../../src/engine/render/picture/shader-code';
import { plugs } from '../../../../src/session/plug/cards';
import { picturesOf } from '../../../../src/session/plug/pictures';

const SKIES = ['clouded', 'steamy', 'cloudless'] as const;
// A device that says yes to everything: the hosts are opened for the parts they give, not to draw.
const yes: unknown = new Proxy(function () {}, { get: (_, key) => key === 'then' ? undefined : key === Symbol.toPrimitive ? () => 0 : yes, apply: () => yes, construct: () => yes as object });
const USAGES = { GPUBufferUsage: yes, GPUTextureUsage: yes, GPUShaderStage: yes };

/** The parts of the light around bodies that the hosts of the page give, in the order in which the page keeps them. */
export const bodyParts = (sky: Clouded) => kept.get(sky) ?? kept.set(sky, partsOf(sky)).get(sky)!;
const kept = new Map<Clouded, Promise<readonly BodyShaderPart[]>>();
async function partsOf(sky: Clouded): Promise<readonly BodyShaderPart[]> {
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
    active.push({ host: { volumeShaderParts: () => host.volumeShaderParts?.() ?? [] } });
  }
  return Hosts.prototype.volumeShaderParts.call({ active } as unknown as Hosts<FlatFrame>);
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
  // A smaller text may still build slowly or fail on a chip, so a few selections from the middle stand beside the fullest, always the same ones.
  const coin = random(20270101);
  for (let i = 0; i < 6; i++) {
    const sky = SKIES[i % SKIES.length]!, parts = await bodyParts(sky), some = parts.filter(() => coin() < 0.5);
    out['light-' + called[sky] + '-some-' + (1 + Math.floor(i / SKIES.length))] = composeCode(some, 'body');
    chosen.push(nameOf(some));
  }
  return out;
}
/** What the selections from the middle hold, for a person who reads the list. */
export const chosen: string[] = [];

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

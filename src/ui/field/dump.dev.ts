import { seedOf } from '../../core/random/universe';
import { succeeded } from '../../core/result';
import { spawn } from '../../core/workers/spawn';
import { addressed } from '../../names';
import { placeParts } from '../../universe/address/place-key';
import { unusable, type Answer } from '../../session/agent-tools/answer';
import { catalogueAddress } from '../../universe/catalogue/address';
import { commonIn } from '../../universe/common';
import type { BareSession } from '../../session/index';
import { addressOfVisit } from '../../session/inquiry/visit-address';
import { gridOf, type GridAsk } from './grid/asked.dev';

async function gridAway(ask: GridAsk, take: Awaited<ReturnType<BareSession['faces']>>['take']): Promise<Awaited<ReturnType<typeof gridOf>>> {
  if (import.meta.env.DEV && typeof Worker !== 'undefined') {
    return new Promise(answer => {
      const worker = spawn('a grid of a field', () => new Worker(new URL('./grid/field.worker.ts', import.meta.url), { type: 'module' }),
        why => { worker.terminate(); answer(unusable('The field could not be read: ' + why)); });
      worker.onmessage = ({ data }: MessageEvent<Awaited<ReturnType<typeof gridOf>>>) => { worker.terminate(); answer(data); };
      worker.postMessage(ask);
    });
  }
  return gridOf(ask, take);
}

export async function dumpAsked(session: BareSession, args: readonly string[], flags: Readonly<Record<string, string>>): Answer {
  const [kind, ...rest] = args, address = rest.join(' ');
  if (kind !== 'galaxy' && kind !== 'web' && kind !== 'world') {
    if (address || flags.grid || flags.region || flags.level) return unusable('Use dump galaxy, web or world for a grid');
    return succeeded((await import('../agent/frames/data.gpu')).dump(session, kind!, flags.fields));
  }
  if (flags.level && kind !== 'world') return unusable('Use --level with dump world');
  const { take } = await session.faces();
  const edits = session.changes.visible();
  const obs = session.travel?.obs ?? session.obs;
  const asked = { kind, seed: seedOf(obs), how: commonIn(obs), ticks: String(session.clock.now), named: !!address, flags, edits } as const;
  if (kind === 'web') return address ? unusable('Give web coordinates in Mpc with --region plane:x,y,z,radius') : gridAway(asked, take);
  const current = !address || address === 'here';
  const named = addressed(current ? addressOfVisit(session) ?? session.address : address);
  if (!named.ok) return named;
  const parsed = placeParts(named.value);
  if (!parsed.ok) return unusable('Give a catalogue number or place address');
  const { galaxy, star, body } = parsed.value, at = catalogueAddress(galaxy);
  if (!at.ok) return unusable('Give a catalogue number or galaxy address');
  return gridAway({ ...asked, place: { galaxy: at.value, star, body } }, take);
}

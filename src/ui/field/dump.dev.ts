import { seedOf } from '../../core/random/universe';
import { succeeded } from '../../core/result';
import { spawn } from '../../core/workers/spawn';
import { isNumber, readNumber } from '../../names/number';
import { unusable, type Answer } from '../../session/agent-tools/answer';
import { catalogueAddress } from '../../session/galaxy/scene';
import { commonIn } from '../../universe/common';
import type { PageAsk } from '../page/verbs.dev';
import { gridOf, type GridAsk } from './grid/asked.dev';

function gridAway(ask: GridAsk): Promise<ReturnType<typeof gridOf>> {
  if (typeof Worker === 'undefined') return Promise.resolve(gridOf(ask));
  return new Promise(answer => {
    const worker = spawn('a grid of a field', () => new Worker(new URL('./grid/field.worker.ts', import.meta.url), { type: 'module' }),
      why => { worker.terminate(); answer(unusable('The field could not be read: ' + why)); });
    worker.onmessage = ({ data }: MessageEvent<ReturnType<typeof gridOf>>) => { worker.terminate(); answer(data); };
    worker.postMessage(ask);
  });
}

export async function dumpAsked({ session, request: { args, flags } }: PageAsk): Answer {
  const [kind, ...rest] = args, address = rest.join(' ');
  if (kind !== 'galaxy' && kind !== 'web' && kind !== 'world') {
    if (address || flags.grid || flags.region || flags.level) return unusable('Use dump galaxy, web or world for a grid');
    return succeeded((await import('../agent/frames/data.gpu')).dump(session, kind!, flags.fields));
  }
  if (flags.level && kind !== 'world') return unusable('Use --level with dump world');
  const obs = session.travel?.obs ?? session.obs;
  const asked = { kind, seed: seedOf(obs), how: commonIn(obs), ticks: String(session.clock.now), named: !!address, flags } as const;
  if (kind === 'web') return address ? unusable('Give web coordinates in Mpc with --region plane:x,y,z,radius') : gridAway(asked);
  const at = catalogueAddress(!address || address === 'here' ? session.address : address);
  const place = isNumber(address) ? readNumber(address) : at.ok ? { galaxy: at.value,
    star: session.travel?.stars.star?.in, body: session.travel?.target } : { wrong: 'Give a catalogue number or galaxy address' };
  return 'wrong' in place ? unusable(place.wrong) : gridAway({ ...asked, place });
}

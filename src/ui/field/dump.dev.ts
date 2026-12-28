import { seedOf } from '../../core/random/universe';
import { succeeded } from '../../core/result';
import { isNumber, readNumber, numberOf } from '../../names/number';
import { FieldSource } from '../../search/field/site';
import { unusable, type Answer } from '../../session/agent-tools/answer';
import { catalogueAddress } from '../../session/galaxy/scene';
import { commonIn } from '../../universe/common';
import type { PageAsk } from '../page/verbs.dev';
import { fieldGrid } from './grid.dev';

export async function dumpAsked({ session, request: { args, flags } }: PageAsk): Answer {
  const [kind, ...rest] = args, address = rest.join(' ');
  if (kind !== 'galaxy' && kind !== 'web' && kind !== 'world') {
    if (address || flags.grid || flags.region || flags.level) return unusable('Use dump galaxy, web or world for a grid');
    return succeeded((await import('../agent/frames/data.gpu')).dump(session, kind!, flags.fields));
  }
  if (flags.level && kind !== 'world') return unusable('Use --level with dump world');
  const obs = session.travel?.obs ?? session.obs;
  const source = new FieldSource(seedOf(obs), commonIn(obs));
  const ticks = String(session.clock.now);
  if (kind === 'web') {
    if (address) return unusable('Give web coordinates in Mpc with --region plane:x,y,z,radius');
    return fieldGrid(source.host({ ticks }), kind, flags);
  }
  const at = catalogueAddress(!address || address === 'here' ? session.address : address);
  const place = isNumber(address) ? readNumber(address) : at.ok ? { galaxy: at.value,
    star: session.travel?.stars.star?.in, body: session.travel?.target } : { wrong: 'Give a catalogue number or galaxy address' };
  if ('wrong' in place) return unusable(place.wrong);
  const { galaxy } = place;
  const host = source.host({ ticks, galaxy });
  const record = host.source.sky.recordNow(galaxy, host.source.etaMpc);
  if (!record.ok) return unusable(record.error.message);
  if (kind === 'galaxy') return fieldGrid(host, kind, flags);
  if (place.star && place.body) return fieldGrid(source.host({ ticks, galaxy, star: place.star, body: place.body }), kind, flags);
  if (address) return unusable('Give a world number or use here on the ground');
  const stars = host.source.far.ring(galaxy, [0, 0, 0], 0);
  if (!stars) return unusable('Stars not in yet at this address');
  for (const star of stars) {
    if (!star.in) continue;
    const at = { ticks, galaxy, star: star.in };
    const system = source.host(at).system();
    const body = system?.bodies.find(b => b.kind === 'planet' && b.make !== 'neptune' && b.make !== 'giant');
    if (body && numberOf({ galaxy, star, body: body.id })) return fieldGrid(source.host({ ...at, body: body.id }), kind, flags);
  }
  return unusable('No ground in the central star cells. Give a world number');
}

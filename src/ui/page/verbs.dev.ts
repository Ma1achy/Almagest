import { succeeded, type Result } from '../../core/result';
import type { BareSteer } from '../../app/flight/steer';
import { saysOfSave } from '../../names/saving/fault';
import type { BareSession } from '../../session/index';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { values } from '../../universe/systems/edit';
import type { Waits } from '../agent/settled.dev';
import { changeVerb } from '../saving/changes-verbs.dev';
import { savesOf } from '../saving/door';
import { universesVerb } from '../universe/verb.dev';
import { usage, type Request } from '../verbs.mjs';
import { pageVerbs, type PageHost } from './actions-verbs.dev';

type Answer = Promise<Result<unknown, VerbFault>>;
export interface PageAsk {
  readonly session: BareSession;
  readonly request: VerbAsk;
  readonly ask: Request;
  readonly waits: Waits;
  readonly host: PageHost;
  steer(): Promise<BareSteer>;
  settle(): Promise<void>;
}

async function keptOf(session: BareSession) {
  const kept = await session.keeping();
  await kept.shelf.read(kept.store);
  return kept;
}

async function written(session: BareSession) {
  const kept = await keptOf(session), done = await kept.shelf.settled(kept.store);
  return done.ok ? {} : { notSaved: saysOfSave(done.error) };
}

async function history(name: string, ask: PageAsk): Answer {
  const { session, settle } = ask, kept = await keptOf(session);
  const said = await changeVerb({ changes: kept.store, moved: () => session.changesMoved(), undo: () => kept.undo(), redo: () => kept.redo(), fly: key => kept.flyTo(key) }, name, [...ask.ask.args]);
  const saved = await written(session);
  await settle();
  return succeeded({ ...said, ...saved });
}

async function change(ask: PageAsk): Answer {
  const { session, settle } = ask, [path = '', ...words] = ask.ask.args;
  const system = session.travel?.stars.system, [, id = ''] = /^([A-Za-z0-9~#-]+)\./.exec(path) ?? [];
  if (!system) usage('Visit a star first with go star, then change its bodies, as change A.name Home');
  const value = values(system, id).find(v => v.path === path);
  if (!value) usage(id && values(system, id).length ? `Change one of ${values(system, id).map(v => v.path).join(', ')}` : 'Name a body of this system, as A.name. Run near for them');
  const raw = words.join(' ');
  if (value.range && !(Number(raw) >= value.range[0] && Number(raw) <= value.range[1])) usage(`Use ${value.range[0]} to ${value.range[1]} ${value.unit}`);
  await keptOf(session);
  session.travel!.stars.edit({ [path]: value.range ? Number(raw) * value.scale : raw });
  session.markDirty();
  const saved = await written(session);
  await settle();
  return succeeded({ path, value: values(session.travel!.stars.system!, id).find(v => v.path === path)?.value, ...saved });
}

async function universes(ask: PageAsk): Answer {
  const { session, settle } = ask, world = savesOf.get(session) ?? usage('The title screen is not loaded yet. Ask again');
  const said = await universesVerb(world, [...ask.ask.args]);
  session.changesMoved();
  if (ask.ask.args[0] !== 'open') await settle();
  return succeeded(said);
}

export async function pageVerb(name: string, ask: PageAsk): Answer {
  const actions = pageVerbs(ask.host), action = actions[name];
  if (action) return succeeded(await action(ask.session, ask.ask, ask.waits, ask.steer));
  if (name === 'proof') return import('../../app/measure/bench/proof/index.dev').then(m => m.proof(ask));
  if (name === 'watch') return import('../../app/measure/frame/watch.dev').then(m => m.watch(ask));
  if (name === 'bench') return import('../../app/measure/routes/file.dev').then(m => m.benchFile(ask));
  if (name === 'pixel') return import('../inspect/pixel.dev').then(m => m.inspectPixel(ask));
  if (name === 'record') return import('../../app/measure/record.dev').then(m => m.recordScreen(ask));
  if (name === 'dump') return import('../field/dump.dev').then(m => m.dumpAsked(ask));
  return name === 'change' ? change(ask) : name === 'universes' ? universes(ask) : history(name, ask);
}

import { succeeded, type Result } from '../../core/result';
import { selectedView } from '../../engine/render/views/view-choice.dev';
import type { BareSteer } from '../../app/flight/steer';
import { saysOfSave } from '../../names/saving/fault';
import type { BareSession } from '../../session/index';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { values } from '../../universe/systems/edit';
import type { Waits } from '../agent/settled';
import { settledView } from '../agent/settled.dev';
import { changeVerb } from '../saving/changes-verbs.dev';
import { savesOf } from '../saving/door';
import { universesVerb } from '../universe/verb.dev';
import { unusable } from '../../session/agent-tools/answer';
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
  settle(): Promise<{ stillLate?: string[] }>;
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
  const said = await changeVerb({ changes: kept.store, visit: kept, moved: () => session.changesMoved(), undo: () => kept.undo(), redo: () => kept.redo(), fly: key => kept.flyTo(key) }, name, [...ask.ask.args]);
  const saved = await written(session), only = name === 'changes' && ['list', 'why', 'overlay', 'link', 'file', undefined].includes(ask.ask.args[0]);
  return succeeded({ ...said, ...saved, ...!only && await settle() });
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
  return succeeded({ path, value: values(session.travel!.stars.system!, id).find(v => v.path === path)?.value, ...saved, ...await settle() });
}

async function groundChange({ session, request, ask, settle }: PageAsk): Answer {
  const kept = await keptOf(session);
  const { changeHere } = await import('../../session/saving/edit');
  const told = await changeHere({ ...request, args: ask.args, flags: ask.flags, saving: { changes: kept.store, moved: () => session.changesMoved(), undo: () => kept.undo(), redo: () => kept.redo() } });
  if (!told.ok) return told;
  return succeeded({ ...told.value as object, ...await written(session), ...await settle() });
}

async function universes(ask: PageAsk): Answer {
  const { session, settle } = ask, world = savesOf.get(session) ?? usage('The title screen is not loaded yet. Ask again');
  const said = await universesVerb(world, [...ask.ask.args]);
  session.changesMoved();
  return succeeded({ ...said as object, ...ask.ask.args[0] !== 'open' && await settle() });
}

export async function pageVerb(name: string, ask: PageAsk): Answer {
  const { session, request, host, waits, steer } = ask;
  const tools = request.visit?.tools, { args, flags } = ask.ask;
  const [first, ...rest] = args, within = host.withinS(ask.ask);
  if (tools) switch (name) {
    case 'stop': return tools.hold(Number(flags.within ?? 0));
    case 'step': return tools.step(first, rest.join(' ') || undefined);
    case 'run': return tools.resume();
    case 'passes': return tools.passes();
    case 'buffer': return tools.buffer(first ?? 'list', rest.join(' '), flags);
    case 'texture': return tools.texture(first ?? 'list', rest.join(' ') || undefined, flags);
    case 'view': return first ? tools.view(args.join(' '), flags.within ? within : undefined) : succeeded({ view: selectedView(session) });
    case 'doctor': return tools.doctor(args.join(' ') || undefined, !!flags.quick);
    case 'lod': return tools.levels(first);
    case 'without': return tools.without(args);
    case 'debug': return tools.debug(first);
    case 'go': return tools.travel(args, within, !flags.arrive, flags);
    case 'goto': return tools.travel(args, within);
    case 'look': {
      if (session.held && (first || flags.view)) return unusable('A frame is held. Use look alone for its picture, or run first');
      if (first) {
        const went = await tools.travel(args, within, !flags.arrive, flags);
        if (!went.ok) return went;
      }
      if (flags.view) {
        const shown = await tools.view(flags.view, flags.within ? within : undefined);
        if (!shown.ok) return shown;
      }
      return tools.picture(within);
    }
  }
  if (name === 'overlay' || name === 'overlays') {
    const { listedOverlays, showOverlay } = await import('../../session/views/overlays.dev');
    if (name === 'overlays') return succeeded({ overlays: listedOverlays(session) });
    const shown = showOverlay(session, args.join(' '), flags.strength === undefined ? 1 : Number(flags.strength), !!flags.through);
    if (!shown.ok) return unusable(shown.error.message);
    if (session.held) {
      const done = await settledView(session, waits, host.lateMs(ask.ask));
      return succeeded({ overlays: shown.value, ...!done.ok && { stillLate: done.error.late } });
    }
    return succeeded({ overlays: shown.value, ...await ask.settle() });
  }
  if (name === 'flight') return (await import('../agent/tape.dev')).tapeAsked(session, request.args, request.seed, { steer, waits });
  const action = pageVerbs(host)[name];
  if (action) return succeeded(await action(session, ask.ask, waits, steer));
  if (name === 'change' && first === 'ground') return groundChange(ask);
  return name === 'change' ? change(ask) : name === 'universes' ? universes(ask) : history(name, ask);
}

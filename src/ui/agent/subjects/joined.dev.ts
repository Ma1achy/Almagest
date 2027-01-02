import { failed, succeeded, type Result } from '../../../core/result';
import { inquired, liveIn } from '../../../session/agent-tools/answer';
import { asksHere, type Asks } from '../../../engine/run/fields/asks';
import type { Plug, VerbFault } from '../../../session/plug/contract';
import { listPlugs } from '../../../session/plug/register';
import type { Common } from '../../../universe/common';
import type { InspectionAsk } from '../../inspect/inspection.dev';

export function connections(cards: readonly Plug[], how: Common, match = '', full = false) {
  const systems = listPlugs(how, cards), system = new Map(systems.map(row => [row.id, row]));
  const faces = new Map<string, { name: string; giver?: string; readers: string[]; from: readonly string[] }>();
  const face = (name: string) => {
    if (!faces.has(name)) faces.set(name, { name, readers: [], from: [] });
    return faces.get(name)!;
  };
  for (const card of cards) {
    for (const name of card.reads ?? []) face(name).readers.push(card.id);
    for (const [name, taking] of Object.entries(card.gives ?? {})) Object.assign(face(name), { giver: card.id, from: taking.from ?? [] });
  }
  const known = [...faces.values()].filter(row => [row.name, row.giver, ...row.readers].some(name => name?.includes(match)));
  const rows = known.map(row => ({ ...row,
    state: !row.giver ? 'not in yet' : !row.readers.length ? 'unread' : system.get(row.giver)?.on ? 'registered' : 'off',
    next: `plugs ${row.giver ?? row.readers[0]}`,
  })).sort((a, b) => a.name.localeCompare(b.name));
  const selected = systems.filter(row => row.id.includes(match) || row.name.toLowerCase().includes(match.toLowerCase()));
  const findings = rows.filter(row => row.state === 'unread' || row.state === 'not in yet');
  return {
    summary: { systems: selected.length, active: selected.filter(row => row.on).length, faces: rows.length, unread: findings.filter(row => row.state === 'unread').length,
      notInYet: findings.filter(row => row.state === 'not in yet').length },
    units: { systems: 'count', active: 'count', faces: 'count', unread: 'count', notInYet: 'count' },
    faces: full || match ? rows : findings.slice(0, 8), ...((full || match) && { systems: selected }),
    next: match ? `joined ${JSON.stringify(match)} --full` : 'joined --full',
    sourceAudit: 'Run npm run dead -- --joined --full for Rust, WebAssembly, source and shader references.',
  };
}

export function askedOnPage(cards: readonly Plug[], here: readonly Asks[], frame: readonly Asks[], match = '') {
  const giver = (face: string) => cards.find(card => face in (card.gives ?? {}))?.id;
  const rows = [...here.map(row => ({ ...row, on: 'page' })), ...frame.map(row => ({ ...row, on: 'picture' }))]
    .map(row => ({ ...row, giver: giver(row.face) }))
    .filter(row => [row.face, row.asker, row.giver].some(name => name?.includes(match)));
  const given = cards.flatMap(card => Object.keys(card.gives ?? {}));
  const answered = new Set(rows.filter(row => row.on === 'picture' && row.answered > 0).map(row => row.face));
  return {
    summary: { asks: rows.length, facesAnswered: answered.size, facesSilent: given.filter(face => !answered.has(face)).length },
    units: { asks: 'pairs of asker and face', facesAnswered: 'count', facesSilent: 'count', asked: 'questions', answered: 'questions' },
    asks: rows, silent: given.filter(face => !answered.has(face) && face.includes(match)),
    next: 'joined --full',
  };
}

export async function joined(ask: InspectionAsk): Promise<Result<unknown, VerbFault>> {
  if (!ask.inspection) return failed({ kind: 'usage', say: 'Open a visit and ask joined again.' });
  if (ask.flags.live) {
    const live = liveIn(ask);
    if (!live.ok) return live;
    const here = asksHere(), frame = await inquired<Asks[]>(live.value, { of: 'asks' });
    return frame.ok ? succeeded(askedOnPage(ask.inspection.cards, here, frame.value, ask.args[0])) : frame;
  }
  if (ask.args.length > 1) return failed({ kind: 'usage', say: 'Use joined [MATCH] [--full] or joined [MATCH] --live.' });
  return succeeded(connections(ask.inspection.cards, ask.how, ask.args[0], Boolean(ask.flags.full)));
}

import { failed, succeeded, type Result } from '../../../core/result';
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

export function joined(ask: InspectionAsk): Result<ReturnType<typeof connections>, VerbFault> {
  if (!ask.inspection) return failed({ kind: 'usage', say: 'Open a visit and ask joined again.' });
  if (ask.args.length > 1) return failed({ kind: 'usage', say: 'Use joined [MATCH] [--full].' });
  return succeeded(connections(ask.inspection.cards, ask.how, ask.args[0], Boolean(ask.flags.full)));
}

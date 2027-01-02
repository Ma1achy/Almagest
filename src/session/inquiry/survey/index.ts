import type { FrameReading } from '../../../engine/render/level/world';
import { profileMs } from '../../../core/tape/profile';
import { existingWork } from '../../../engine/run/jobs/index';
import type { Patch } from '../../../kinds/land/planet/land/ground/patch';
import type { BareSelection } from '../../selection';
import { workOf, tileOf } from '../follow/held';
import { lateKindOf } from './kinds';
import { standingAt, type Standing } from './caps';
import { wetShare } from './wet';

interface LateKind { readonly kind: string; readonly names: string[]; readonly blockedBy: Record<string, number>; longestMs: number }
interface Coarse { readonly level: string; count: number; address: string; errorPx: number }
export type Cap = Standing & { readonly of: string; readonly field: string; readonly unit: string };

const PATCH_FIELDS = [['slope', 'm/m'], ['warmthK', 'K'], ['windMS', 'm/s'], ['rainMYear', 'm/year'], ['volcanicHeatWm2', 'W/m2'], ['riverFlowM3S', 'm3/s']] as const satisfies readonly (readonly [keyof Patch, string])[];

function late(reading: FrameReading, selection: BareSelection): LateKind[] {
  const kinds = new Map<string, LateKind>(), refused = new Map((selection.ground?.retries ?? []).map(({ key, why }) => [key, why]));
  for (const name of reading.late) {
    const kind = lateKindOf(name), row = kinds.get(kind) ?? { kind, names: [], blockedBy: {}, longestMs: 0 }, tile = tileOf(name);
    kinds.set(kind, row);
    row.names.push(name);
    const [job] = tile ? workOf(tile, undefined) : [], why = tile && refused.get(tile);
    const blocked = why ? `refused, ${why.split('\n', 1)[0]}` : job ? `${job.maker} ${job.state}` : tile ? 'no job works on it' : 'not known';
    row.blockedBy[blocked] = (row.blockedBy[blocked] ?? 0) + 1;
    row.longestMs = Math.max(row.longestMs, job?.waitedMs ?? 0);
  }
  return [...kinds.values()].sort((a, b) => b.names.length - a.names.length);
}

function coarse({ choices }: FrameReading, about: (address: string) => unknown): Coarse[] {
  const rows = new Map<string, Coarse>();
  for (const { level, address, errorPx, radiusPx } of choices) if (errorPx > 1 && radiusPx > 1 && !(about(address) as { finest?: boolean } | undefined)?.finest) {
    const row = rows.get(level);
    if (!row) rows.set(level, { level, count: 1, address, errorPx });
    else { row.count++; if (errorPx > row.errorPx) { row.address = address; row.errorPx = errorPx; } }
  }
  return [...rows.values()].sort((a, b) => b.errorPx - a.errorPx);
}

function caps({ ground }: BareSelection): Cap[] {
  return (ground?.grounds ?? []).flatMap(({ frame, globe, fields }) => {
    const out: Cap[] = [];
    const look = (field: string, unit: string, values: ArrayLike<number>) => { const found = standingAt(values); if (found) out.push({ of: frame, field, unit, ...found }); };
    if (globe) {
      look('wind of the climate', 'm/s', Float32Array.from(globe.east, (east, i) => Math.hypot(east, globe.north[i]!)));
      look('warmth of the climate', 'K', globe.warmth);
      look('rain of the climate', 'm/year', globe.rain);
    }
    for (const [name, unit] of PATCH_FIELDS) {
      const parts = fields.flatMap(field => field[name] ? [field[name]] : []);
      if (parts.length) look(name, unit, Float32Array.from(parts.flatMap(part => [...part])));
    }
    return out;
  });
}

export function surveyed(selection: BareSelection, reading: FrameReading) {
  const work = existingWork();
  return { late: late(reading, selection), coarse: coarse(reading, address => selection.about(address)), caps: caps(selection),
    stages: (selection.ground?.grounds ?? []).flatMap(({ frame, stages }) => stages.map(row => ({ of: frame, ...row }))),
    inside: (selection.ground?.grounds ?? []).flatMap(({ frame, eyeOverM }) => eyeOverM !== undefined && eyeOverM < 0 ? [{ of: frame, underM: -eyeOverM }] : []),
    refusals: work?.refusals.list ?? [], refusalsDropped: work?.refusals.dropped ?? 0, ground: selection.ground?.retries ?? [],
    over: reading.over, leftOut: reading.leftOut ?? 0, room: selection.worlds?.room, homes: selection.homes.moves, wet: (selection.ground?.grounds ?? []).flatMap(({ frame, fields }) => { const share = wetShare(fields); return share ? [{ of: frame, share }] : []; }), nowMs: profileMs(), chosen: reading.chosen };
}
export type Survey = ReturnType<typeof surveyed>;
